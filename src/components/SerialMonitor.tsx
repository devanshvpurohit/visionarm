import React, { useState } from 'react';
import { Terminal, Usb, Unplug, Send, CheckCircle2, Clock } from 'lucide-react';
import {
  SerialCommandRecord,
  SerialProtocolMode,
  isWebSerialSupported,
} from '../communication/serialManager';

interface SerialMonitorProps {
  connected: boolean;
  portLabel: string | null;
  protocolMode: SerialProtocolMode;
  logs: SerialCommandRecord[];
  onConnect: () => void;
  onDisconnect: () => void;
  onSendCommand: (cmd: string) => void;
  onChangeProtocol: (mode: SerialProtocolMode) => void;
  onClearLogs: () => void;
}

export const SerialMonitor: React.FC<SerialMonitorProps> = ({
  connected,
  portLabel,
  protocolMode,
  logs,
  onConnect,
  onDisconnect,
  onSendCommand,
  onChangeProtocol,
  onClearLogs,
}) => {
  const [cmdInput, setCmdInput] = useState('');
  const supported = isWebSerialSupported();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmdInput.trim()) return;
    onSendCommand(cmdInput.trim());
    setCmdInput('');
  };

  return (
    <div className="glass-panel flex flex-col gap-2.5 rounded-xl p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-cyan-400" />
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Arduino Mega Serial Monitor
          </span>
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
              connected
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            {connected ? portLabel ?? 'CONNECTED (115200)' : 'SIMULATION ONLY'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={protocolMode}
            onChange={(e) =>
              onChangeProtocol(e.target.value as SerialProtocolMode)
            }
            className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-[10px] text-cyan-300"
            title="Serial command syntax"
          >
            <option value="M_SPACE">M1 90 (Sketch)</option>
            <option value="J_COLON">J1:90 (ACK)</option>
          </select>
          {connected ? (
            <>
              {protocolMode === 'J_COLON' && (
                <button
                  onClick={() => onSendCommand('STATUS')}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-300 hover:border-cyan-500/50"
                >
                  STATUS
                </button>
              )}
              <button
                onClick={() => onSendCommand('HOME')}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-300 hover:border-cyan-500/50"
              >
                HOME
              </button>
              <button
                onClick={onDisconnect}
                className="flex items-center gap-1 rounded border border-red-500/50 bg-red-500/15 px-2.5 py-1 text-[11px] font-semibold text-red-300 hover:bg-red-500/25"
              >
                <Unplug className="h-3 w-3" />
                Disconnect
              </button>
            </>
          ) : (
            <button
              onClick={onConnect}
              disabled={!supported}
              className="flex items-center gap-1 rounded border border-cyan-500/50 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-40"
            >
              <Usb className="h-3 w-3" />
              Connect Arduino
            </button>
          )}
        </div>
      </div>

      {!supported && (
        <div className="rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
          Web Serial API unavailable. Use desktop Chrome or Edge over HTTPS to connect physical hardware. 3D simulation & AI vision remain fully operational.
        </div>
      )}

      <div className="h-36 overflow-y-auto rounded-lg border border-slate-800 bg-[#05070b] p-2 font-mono text-[11px]">
        {logs.length === 0 ? (
          <div className="text-slate-600">No serial traffic yet...</div>
        ) : (
          logs.slice(-60).map((entry) => (
            <div key={entry.id} className="flex items-center gap-2 py-0.5">
              <span className="text-[10px] text-slate-600">
                {new Date(entry.timestamp).toLocaleTimeString()}
              </span>
              <span
                className={`w-7 font-bold ${
                  entry.direction === 'TX'
                    ? 'text-cyan-400'
                    : entry.direction === 'RX'
                    ? 'text-emerald-400'
                    : entry.direction === 'ERR'
                    ? 'text-red-400'
                    : 'text-orange-400'
                }`}
              >
                {entry.direction}
              </span>
              <span className="flex-1 text-slate-300">{entry.raw}</span>
              {entry.status === 'confirmed' && (
                <CheckCircle2 className="h-3 w-3 text-emerald-400" />
              )}
              {entry.status === 'pending' && (
                <Clock className="h-3 w-3 text-amber-400" />
              )}
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <input
          type="text"
          value={cmdInput}
          onChange={(e) => setCmdInput(e.target.value)}
          disabled={!connected}
          placeholder={
            connected ? 'Send command (e.g. J1:90, HOME, STATUS)...' : 'Connect Arduino to send commands'
          }
          className="flex-1 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:border-cyan-500/60 focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!connected}
          className="flex items-center gap-1 rounded-lg border border-cyan-500/50 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
          Send
        </button>
        <button
          type="button"
          onClick={onClearLogs}
          className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-400 hover:text-slate-200"
        >
          Clear
        </button>
      </form>
    </div>
  );
};
