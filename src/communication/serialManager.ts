import { JointId } from '../config/robotConfig';

export type SerialProtocolMode = 'M_SPACE' | 'J_COLON';

export interface SerialCommandRecord {
  id: string;
  timestamp: number;
  direction: 'TX' | 'RX' | 'SYS' | 'ERR';
  raw: string;
  status?: 'pending' | 'confirmed' | 'failed';
}

export interface SerialAckEvent {
  joint: JointId;
  angle: number;
}

export interface SerialManagerCallbacks {
  onLog: (entry: SerialCommandRecord) => void;
  onAck: (ack: SerialAckEvent) => void;
  onStatusChange: (connected: boolean, portInfo?: string) => void;
  onError: (message: string) => void;
}

interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  getInfo?: () => { usbVendorId?: number; usbProductId?: number };
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export class SerialManager {
  private port: SerialPortLike | null = null;
  private reader: ReadableStreamDefaultReader<string> | null = null;
  private writer: WritableStreamDefaultWriter<string> | null = null;
  private readableClosed: Promise<void> | null = null;
  private writableClosed: Promise<void> | null = null;
  private connected = false;
  private reading = false;
  private rxBuffer = '';
  private callbacks: SerialManagerCallbacks;
  private pendingCommands = new Map<string, SerialCommandRecord>();
  private lastWriteByJoint = new Map<string, number>();
  private protocolMode: SerialProtocolMode = 'M_SPACE';
  private motorToJointMap: Record<number, JointId> = {
    1: 'J1',
    4: 'J2',
    5: 'J3',
    2: 'J4',
    3: 'J5',
  };

  constructor(callbacks: SerialManagerCallbacks) {
    this.callbacks = callbacks;
  }

  public setMotorMapping(joints: Record<JointId, { servoNumber: number }>): void {
    const next: Record<number, JointId> = { 1: 'J1', 2: 'J2', 3: 'J3', 4: 'J4', 5: 'J5' };
    (['J1', 'J2', 'J3', 'J4', 'J5'] as JointId[]).forEach((id) => {
      next[joints[id].servoNumber] = id;
    });
    this.motorToJointMap = next;
  }

  public setProtocolMode(mode: SerialProtocolMode): void {
    this.protocolMode = mode;
    this.emitLog(
      'SYS',
      `Serial protocol set to ${mode === 'M_SPACE' ? 'M1 90 (5-Servo Sketch)' : 'J1:90 (VisionArm ACK)'}`
    );
  }

  public getProtocolMode(): SerialProtocolMode {
    return this.protocolMode;
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public async connect(baudRate = 115200): Promise<boolean> {
    if (!isWebSerialSupported()) {
      const msg =
        'Web Serial API is not supported in this browser. Use desktop Chrome or Edge over HTTPS.';
      this.callbacks.onError(msg);
      this.emitLog('ERR', msg);
      return false;
    }

    try {
      const navSerial = (
        navigator as unknown as {
          serial: { requestPort: () => Promise<SerialPortLike> };
        }
      ).serial;
      const port = await navSerial.requestPort();
      await port.open({ baudRate });

      this.port = port;
      this.connected = true;

      if (port.writable) {
        const encoder = new TextEncoderStream();
        this.writableClosed = encoder.readable.pipeTo(
          port.writable as unknown as WritableStream<Uint8Array>
        );
        this.writer = encoder.writable.getWriter();
      }

      if (port.readable) {
        const decoder = new TextDecoderStream();
        this.readableClosed = port.readable.pipeTo(
          decoder.writable as unknown as WritableStream<Uint8Array>
        );
        this.reader = decoder.readable.getReader();
        this.reading = true;
        void this.readLoop();
      }

      const info = port.getInfo?.();
      const portLabel = info?.usbVendorId
        ? `USB VID:0x${info.usbVendorId.toString(16).toUpperCase()}`
        : 'Arduino Mega 2560';

      this.emitLog('SYS', `Connected at ${baudRate} baud (${portLabel})`);
      this.callbacks.onStatusChange(true, portLabel);
      if (this.protocolMode === 'J_COLON') {
        await this.sendRaw('STATUS');
      }
      return true;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to open serial port';
      this.emitLog('ERR', msg);
      this.callbacks.onError(msg);
      return false;
    }
  }

  public async disconnect(): Promise<void> {
    this.reading = false;
    try {
      if (this.reader) {
        await this.reader.cancel().catch(() => {});
        this.reader.releaseLock();
        this.reader = null;
      }
      if (this.readableClosed) {
        await this.readableClosed.catch(() => {});
        this.readableClosed = null;
      }
      if (this.writer) {
        await this.writer.close().catch(() => {});
        this.writer.releaseLock();
        this.writer = null;
      }
      if (this.writableClosed) {
        await this.writableClosed.catch(() => {});
        this.writableClosed = null;
      }
      if (this.port) {
        await this.port.close().catch(() => {});
        this.port = null;
      }
    } finally {
      this.connected = false;
      this.pendingCommands.clear();
      this.emitLog('SYS', 'Serial port disconnected');
      this.callbacks.onStatusChange(false);
    }
  }

  public async sendJointCommand(
    joint: JointId,
    angleDeg: number,
    servoNumber?: number,
    throttleMs = 28
  ): Promise<boolean> {
    const now = performance.now();
    const last = this.lastWriteByJoint.get(joint) ?? 0;
    if (now - last < throttleMs) {
      return false;
    }
    this.lastWriteByJoint.set(joint, now);
    const rounded = Math.round(angleDeg);
    const motorNum = servoNumber ?? Number(joint.slice(1));
    const cmd =
      this.protocolMode === 'M_SPACE'
        ? `M${motorNum} ${rounded}`
        : `J${motorNum}:${rounded}`;
    return this.sendRaw(cmd);
  }

  public async sendRaw(command: string): Promise<boolean> {
    if (!this.connected || !this.writer) {
      return false;
    }
    const clean = command.trim();
    if (!clean) return false;

    const isJointCmd = clean.startsWith('J') || /^M[1-5]\s+/.test(clean);
    const record: SerialCommandRecord = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      direction: 'TX',
      raw: clean,
      status: isJointCmd ? 'pending' : undefined,
    };

    if (isJointCmd) {
      this.pendingCommands.set(clean, record);
    }

    this.callbacks.onLog(record);

    try {
      await this.writer.write(`${clean}\n`);
      return true;
    } catch (err) {
      record.status = 'failed';
      const msg = err instanceof Error ? err.message : 'Serial write error';
      this.emitLog('ERR', `Write failed (${clean}): ${msg}`);
      this.callbacks.onError(msg);
      await this.disconnect();
      return false;
    }
  }

  public async sendHome(initialAngles?: Record<JointId, number>): Promise<boolean> {
    if (this.protocolMode === 'M_SPACE') {
      const ids: JointId[] = ['J1', 'J2', 'J3', 'J4', 'J5'];
      for (const id of ids) {
        const motorNum = Object.entries(this.motorToJointMap).find(
          ([, j]) => j === id
        )?.[0] ?? id.slice(1);
        const angle = initialAngles ? initialAngles[id] : id === 'J3' ? 180 : 0;
        await this.sendRaw(`M${motorNum} ${Math.round(angle)}`);
      }
      return true;
    }
    return this.sendRaw('HOME');
  }

  public async sendEmergencyStop(): Promise<boolean> {
    return this.sendRaw('STOP');
  }

  public async sendStatus(): Promise<boolean> {
    return this.sendRaw('STATUS');
  }

  private async readLoop(): Promise<void> {
    if (!this.reader) return;
    try {
      while (this.reading) {
        const { value, done } = await this.reader.read();
        if (done) break;
        if (value) {
          this.rxBuffer += value;
          const lines = this.rxBuffer.split(/\r?\n/);
          this.rxBuffer = lines.pop() ?? '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed) {
              this.handleIncomingLine(trimmed);
            }
          }
        }
      }
    } catch (err) {
      if (this.reading) {
        const msg = err instanceof Error ? err.message : 'Serial read error';
        this.emitLog('ERR', `Connection lost: ${msg}`);
        this.callbacks.onError(msg);
        await this.disconnect();
      }
    }
  }

  private handleIncomingLine(line: string) {
    this.emitLog('RX', line);

    // Parse ACK:J1:90
    const ackMatch = /^ACK:J([1-5]):(-?\d+(?:\.\d+)?)$/.exec(line);
    if (ackMatch) {
      const num = Number(ackMatch[1]);
      const joint = this.motorToJointMap[num] ?? (`J${num}` as JointId);
      const angle = Number(ackMatch[2]);
      const key = `J${num}:${Math.round(angle)}`;
      const pending = this.pendingCommands.get(key);
      if (pending) {
        pending.status = 'confirmed';
        this.pendingCommands.delete(key);
      }
      this.callbacks.onAck({ joint, angle });
      return;
    }

    // Parse user sketch response: "Motor 1 moved to 90"
    const motorMatch = /^Motor\s+([1-5])\s+moved\s+to\s+(-?\d+)$/i.exec(line);
    if (motorMatch) {
      const num = Number(motorMatch[1]);
      const angle = Number(motorMatch[2]);
      const joint = this.motorToJointMap[num] ?? (`J${num}` as JointId);
      const key = `M${num} ${Math.round(angle)}`;
      const pending = this.pendingCommands.get(key);
      if (pending) {
        pending.status = 'confirmed';
        this.pendingCommands.delete(key);
      }
      this.callbacks.onAck({ joint, angle });
      return;
    }

    if (line.startsWith('ERR:') || line.startsWith('Invalid')) {
      this.callbacks.onError(line);
    }
  }

  private emitLog(
    direction: SerialCommandRecord['direction'],
    raw: string
  ) {
    this.callbacks.onLog({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      direction,
      raw,
    });
  }
}
