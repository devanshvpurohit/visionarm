import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertOctagon,
  Box,
  Camera,
  Cpu,
  Hand,
  Layers,
  LayoutDashboard,
  ScrollText,
  Settings,
  Sliders,
  Target,
  Usb,
  ShieldAlert,
  Circle,
  Square,
  Play,
  Repeat,
  Download,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_ROBOT_CONFIG,
  JointAngles,
  JointId,
  RobotConfig,
} from '../config/robotConfig';
import {
  RecordedActionSequence,
  createEmptySequence,
  sampleSequenceAt,
} from '../robotics/actionRecorder';
import { computeForwardKinematics, Vec3Mm } from '../robotics/forwardKinematics';
import { solveInverseKinematics } from '../robotics/inverseKinematics';
import { JointController, JointSyncStatus } from '../robotics/jointController';
import {
  SerialCommandRecord,
  SerialManager,
  SerialProtocolMode,
} from '../communication/serialManager';
import { HandTracker, drawHandOverlay } from '../vision/handTracking';
import {
  DetectedGesture,
  GestureInterpreter,
} from '../vision/gestureRecognition';
import { MidasDepthEstimator } from '../vision/depthEstimation';
import {
  DEFAULT_DEPTH_CALIBRATION,
  DEFAULT_GESTURE_CALIBRATION,
  DEFAULT_MOTOR_MAPPING,
  DepthCalibration,
  GestureCalibration,
  MotorMappingConfig,
} from '../vision/calibration';
import { RobotScene } from './RobotScene';
import { JointControl } from './JointControl';
import { WebcamPanel } from './WebcamPanel';
import { DepthMap } from './DepthMap';
import { GesturePanel } from './GesturePanel';
import { SerialMonitor } from './SerialMonitor';

type NavTab =
  | 'dashboard'
  | 'manual'
  | 'gesture'
  | 'depth'
  | 'simulation'
  | 'ik'
  | 'hardware'
  | 'logs';

interface SystemLogEntry {
  id: string;
  timestamp: number;
  level: 'INFO' | 'WARN' | 'ERROR';
  message: string;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: 'manual', label: 'Manual Control', icon: <Sliders className="h-4 w-4" /> },
  { id: 'gesture', label: 'AI Gesture Control', icon: <Hand className="h-4 w-4" /> },
  { id: 'depth', label: 'Depth Vision', icon: <Layers className="h-4 w-4" /> },
  { id: 'simulation', label: '3D Simulation', icon: <Box className="h-4 w-4" /> },
  { id: 'ik', label: 'Inverse Kinematics', icon: <Target className="h-4 w-4" /> },
  { id: 'hardware', label: 'Hardware Config', icon: <Settings className="h-4 w-4" /> },
  { id: 'logs', label: 'System Logs', icon: <ScrollText className="h-4 w-4" /> },
];

export const Dashboard: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [config, setConfig] = useState<RobotConfig>(DEFAULT_ROBOT_CONFIG);

  // Robotics state
  const jointControllerRef = useRef(new JointController());
  const [jointSync, setJointSync] = useState<JointSyncStatus>(() =>
    jointControllerRef.current.getStatus()
  );
  const [emergencyStopped, setEmergencyStopped] = useState(false);
  const [safetyBanner, setSafetyBanner] = useState<string | null>(null);

  // IK state
  const [ikTarget, setIkTarget] = useState<Vec3Mm>({ x: 55, y: 150, z: 75 });
  const [ikPitchDeg, setIkPitchDeg] = useState(45);
  const [ikStatus, setIkStatus] = useState<{
    reachable: boolean;
    message: string;
  }>({ reachable: true, message: 'Target ready' });
  const [showIkTarget, setShowIkTarget] = useState(false);

  // Serial state
  const [serialConnected, setSerialConnected] = useState(false);
  const [portLabel, setPortLabel] = useState<string | null>(null);
  const [serialProtocol, setSerialProtocol] =
    useState<SerialProtocolMode>('M_SPACE');
  const [serialLogs, setSerialLogs] = useState<SerialCommandRecord[]>([]);
  const serialManagerRef = useRef<SerialManager | null>(null);

  // System logs
  const [systemLogs, setSystemLogs] = useState<SystemLogEntry[]>([
    {
      id: 'init',
      timestamp: Date.now(),
      level: 'INFO',
      message: 'VisionArm AI initialized. All 5 joints homed at 0° in simulation mode.',
    },
  ]);

  const addSystemLog = useCallback(
    (level: SystemLogEntry['level'], message: string) => {
      setSystemLogs((prev) => [
        ...prev.slice(-120),
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: Date.now(),
          level,
          message,
        },
      ]);
    },
    []
  );

  // Vision refs & state
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const depthCanvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const handTrackerRef = useRef(new HandTracker());
  const gestureInterpreterRef = useRef(new GestureInterpreter());
  const midasRef = useRef(new MidasDepthEstimator());

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [mediapipeReady, setMediapipeReady] = useState(false);
  const [midasReady, setMidasReady] = useState(false);
  const [midasLoading, setMidasLoading] = useState(false);
  const [midasError, setMidasError] = useState<string | null>(null);

  const [handDetected, setHandDetected] = useState(false);
  const [trackingLost, setTrackingLost] = useState(false);
  const lastHandSeenRef = useRef<number>(0);

  const [gestureEnabled, setGestureEnabled] = useState(false);
  const [detectedGesture, setDetectedGesture] = useState<DetectedGesture>('NONE');
  const [gestureConfidence, setGestureConfidence] = useState(0);
  const [pinchRatio, setPinchRatio] = useState(0);
  const [wristAngleDeg, setWristAngleDeg] = useState(0);
  const [gestureCalibration, setGestureCalibration] = useState<GestureCalibration>(
    DEFAULT_GESTURE_CALIBRATION
  );
  const [motorMapping, setMotorMapping] = useState<MotorMappingConfig>(
    DEFAULT_MOTOR_MAPPING
  );

  const [depthControlEnabled, setDepthControlEnabled] = useState(true);
  const [handRelativeProximity, setHandRelativeProximity] = useState<number | null>(null);
  const [depthQuality, setDepthQuality] = useState(0);
  const [depthInferenceMs, setDepthInferenceMs] = useState(0);
  const [depthCalibration, setDepthCalibration] = useState<DepthCalibration>(
    DEFAULT_DEPTH_CALIBRATION
  );

  const lastWristNormRef = useRef<{ x: number; y: number } | null>(null);

  // Action Recorder & Playback state
  const [isRecording, setIsRecording] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loopPlayback, setLoopPlayback] = useState(false);
  const [recordedSeq, setRecordedSeq] = useState<RecordedActionSequence>(() =>
    createEmptySequence('Action 1')
  );
  const recordStartRef = useRef<number>(0);
  const lastRecordSampleRef = useRef<number>(0);
  const playStartRef = useRef<number>(0);

  // Initialize SerialManager once
  useEffect(() => {
    const manager = new SerialManager({
      onLog: (entry) => {
        setSerialLogs((prev) => [...prev.slice(-150), entry]);
      },
      onAck: ({ joint, angle }) => {
        jointControllerRef.current.markHardwareAck(joint, angle);
      },
      onStatusChange: (connected, label) => {
        setSerialConnected(connected);
        setPortLabel(label ?? null);
        addSystemLog(
          connected ? 'INFO' : 'WARN',
          connected
            ? `Arduino Mega connected (${label ?? '115200 baud'})`
            : 'Arduino Mega disconnected — running in simulation mode'
        );
      },
      onError: (msg) => {
        addSystemLog('ERROR', `Serial: ${msg}`);
      },
    });
    serialManagerRef.current = manager;
    return () => {
      void manager.disconnect();
    };
  }, [addSystemLog]);

  // 60Hz Motion Interpolation & Hardware Sync Loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dtSec = (now - lastTime) / 1000;
      lastTime = now;

      if (!emergencyStopped) {
        if (isPlaying && recordedSeq.keyframes.length > 0) {
          let elapsed = now - playStartRef.current;
          const total = Math.max(1, recordedSeq.durationMs);
          if (elapsed >= total) {
            if (loopPlayback) {
              playStartRef.current = now;
              elapsed = 0;
            } else {
              setIsPlaying(false);
            }
          }
          const sampled = sampleSequenceAt(recordedSeq, elapsed);
          if (sampled) {
            jointControllerRef.current.setTarget(
              sampled,
              config,
              {
                emergencyStopped,
                aiControlArmed: true,
                trackingLost: false,
                serialConnected,
                lastStopReason: null,
              },
              'system'
            );
          }
        }

        const { simulated, changedForHardware } =
          jointControllerRef.current.step(dtSec, config);

        if (isRecording && now - lastRecordSampleRef.current >= 50) {
          lastRecordSampleRef.current = now;
          const tMs = Math.round(now - recordStartRef.current);
          setRecordedSeq((prev) => ({
            ...prev,
            durationMs: tMs,
            keyframes: [...prev.keyframes, { tMs, angles: { ...simulated } }],
          }));
        }

        if (serialConnected && serialManagerRef.current && changedForHardware.length > 0) {
          for (const item of changedForHardware) {
            void serialManagerRef.current.sendJointCommand(
              item.id,
              item.angle,
              config.joints[item.id].servoNumber
            );
          }
        }
      }

      setJointSync(jointControllerRef.current.getStatus());
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    config,
    emergencyStopped,
    serialConnected,
    isPlaying,
    isRecording,
    loopPlayback,
    recordedSeq,
  ]);

  // Forward Kinematics for live End-Effector telemetry
  const fkResult = useMemo(
    () => computeForwardKinematics(jointSync.simulated, config),
    [jointSync.simulated, config]
  );

  // Safety helper
  const currentSafetyState = useCallback(
    () => ({
      emergencyStopped,
      aiControlArmed: gestureEnabled,
      trackingLost,
      serialConnected,
      lastStopReason: safetyBanner,
    }),
    [emergencyStopped, gestureEnabled, trackingLost, serialConnected, safetyBanner]
  );

  // Emergency Stop
  const handleEmergencyStop = useCallback(() => {
    setEmergencyStopped(true);
    setGestureEnabled(false);
    setIsRecording(false);
    setIsPlaying(false);
    jointControllerRef.current.freezeAtCurrent();
    setSafetyBanner('EMERGENCY STOP ACTIVATED — All motion halted.');
    addSystemLog('ERROR', 'EMERGENCY STOP triggered by operator');
    if (serialConnected && serialManagerRef.current) {
      void serialManagerRef.current.sendEmergencyStop();
    }
  }, [serialConnected, addSystemLog]);

  const handleReleaseEmergencyStop = useCallback(() => {
    setEmergencyStopped(false);
    setSafetyBanner(null);
    addSystemLog('INFO', 'Emergency Stop released by operator');
    if (serialConnected && serialManagerRef.current) {
      void serialManagerRef.current.sendStatus();
    }
  }, [serialConnected, addSystemLog]);

  // Manual Joint Control
  const handleChangeJoint = useCallback(
    (id: JointId, angle: number) => {
      const currentTarget = jointControllerRef.current.getStatus().target;
      const requested: JointAngles = { ...currentTarget, [id]: angle };
      const res = jointControllerRef.current.setTarget(
        requested,
        config,
        currentSafetyState(),
        'manual'
      );
      if (!res.allowed && res.blockedReason) {
        setSafetyBanner(res.blockedReason);
      } else {
        setSafetyBanner(null);
      }
    },
    [config, currentSafetyState]
  );

  const handleResetJoint = useCallback(
    (id: JointId) => {
      handleChangeJoint(id, config.joints[id].initialAngle);
    },
    [config.joints, handleChangeJoint]
  );

  const handleResetAll = useCallback(() => {
    if (emergencyStopped) return;
    jointControllerRef.current.resetAll(config);
    setSafetyBanner(null);
    addSystemLog('INFO', 'All 5 joints commanded to 0°');
    if (serialConnected && serialManagerRef.current) {
      void serialManagerRef.current.sendHome({
        J1: config.joints.J1.initialAngle,
        J2: config.joints.J2.initialAngle,
        J3: config.joints.J3.initialAngle,
        J4: config.joints.J4.initialAngle,
        J5: config.joints.J5.initialAngle,
      });
    }
  }, [config, emergencyStopped, serialConnected, addSystemLog]);

  const handleUpdateJointLimits = useCallback(
    (id: JointId, minAngle: number, maxAngle: number) => {
      setConfig((prev) => ({
        ...prev,
        joints: {
          ...prev.joints,
          [id]: { ...prev.joints[id], minAngle, maxAngle },
        },
      }));
    },
    []
  );

  const handleRemapMotor = useCallback(
    (id: JointId, newServoNumber: number) => {
      setConfig((prev) => {
        const oldServoNumber = prev.joints[id].servoNumber;
        if (oldServoNumber === newServoNumber) return prev;

        const nextJoints = { ...prev.joints };
        // Swap with whichever arm part previously owned newServoNumber
        const otherId = prev.jointOrder.find(
          (jid) => jid !== id && prev.joints[jid].servoNumber === newServoNumber
        );
        if (otherId) {
          nextJoints[otherId] = {
            ...nextJoints[otherId],
            servoNumber: oldServoNumber,
            pin: `D${oldServoNumber + 1}`,
          };
        }
        nextJoints[id] = {
          ...nextJoints[id],
          servoNumber: newServoNumber,
          pin: `D${newServoNumber + 1}`,
        };

        serialManagerRef.current?.setMotorMapping(nextJoints);
        addSystemLog(
          'INFO',
          `Remapped ${nextJoints[id].name} (${id}) → M${newServoNumber} (D${newServoNumber + 1})` +
            (otherId
              ? ` · swapped ${nextJoints[otherId].name} (${otherId}) → M${oldServoNumber} (D${oldServoNumber + 1})`
              : '')
        );
        return { ...prev, joints: nextJoints };
      });
    },
    [addSystemLog]
  );

  // Inverse Kinematics Solver & Execution
  const handleSolveAndMoveIK = useCallback(
    (execute: boolean) => {
      setShowIkTarget(true);
      const current = jointControllerRef.current.getStatus().target;
      const result = solveInverseKinematics(ikTarget, current, config, ikPitchDeg);
      if (!result.reachable) {
        setIkStatus({
          reachable: false,
          message: result.reason ?? 'Target unreachable',
        });
        addSystemLog('WARN', `IK Unreachable: ${result.reason}`);
        return;
      }

      setIkStatus({
        reachable: true,
        message: `Reachable (pitch ${result.wristPitchUsedDeg}°, err ${result.residualErrorMm.toFixed(1)} mm)`,
      });

      if (execute) {
        const safetyRes = jointControllerRef.current.setTarget(
          result.angles,
          config,
          currentSafetyState(),
          'ik'
        );
        if (!safetyRes.allowed && safetyRes.blockedReason) {
          setSafetyBanner(safetyRes.blockedReason);
        } else {
          setSafetyBanner(null);
        }
      }
    },
    [ikTarget, ikPitchDeg, config, currentSafetyState, addSystemLog]
  );

  // Enumerate available cameras
  const refreshVideoDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter((d) => d.kind === 'videoinput');
      setVideoDevices(cams);
      setSelectedDeviceId((prev) => {
        if (prev && cams.some((c) => c.deviceId === prev)) return prev;
        return cams[0]?.deviceId ?? '';
      });
    } catch {
      // Ignore enumerate errors before permission
    }
  }, []);

  useEffect(() => {
    void refreshVideoDevices();
    navigator.mediaDevices?.addEventListener('devicechange', refreshVideoDevices);
    return () => {
      navigator.mediaDevices?.removeEventListener(
        'devicechange',
        refreshVideoDevices
      );
    };
  }, [refreshVideoDevices]);

  // Camera + MediaPipe + MiDaS Lifecycle
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setGestureEnabled(false);
    setHandDetected(false);
    addSystemLog('INFO', 'Webcam stopped');
  }, [addSystemLog]);

  const startCamera = useCallback(
    async (deviceIdOverride?: string) => {
      setCameraError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('getUserMedia not available (HTTPS required).');
        return;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      const targetId = deviceIdOverride ?? selectedDeviceId;
      try {
        const videoConstraints: MediaTrackConstraints = targetId
          ? {
              deviceId: { exact: targetId },
              width: { ideal: 640 },
              height: { ideal: 480 },
            }
          : { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' };

        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraActive(true);
        void refreshVideoDevices();
        addSystemLog('INFO', 'Webcam stream started');

      if (!handTrackerRef.current.isReady()) {
        try {
          await handTrackerRef.current.initialize();
          setMediapipeReady(true);
          addSystemLog('INFO', 'MediaPipe HandLandmarker ready');
        } catch (mpErr) {
          const msg =
            mpErr instanceof Error ? mpErr.message : 'MediaPipe init failed';
          setCameraError(`MediaPipe: ${msg}`);
          addSystemLog('ERROR', `MediaPipe: ${msg}`);
        }
      }

      if (!midasRef.current.isReady() && !midasRef.current.isLoading()) {
        setMidasLoading(true);
        setMidasError(null);
        midasRef.current
          .initialize('/models/midas.onnx')
          .then(() => {
            setMidasReady(true);
            setMidasLoading(false);
            addSystemLog('INFO', 'MiDaS ONNX depth model loaded');
          })
          .catch((err) => {
            setMidasLoading(false);
            const msg = err instanceof Error ? err.message : 'Failed to load MiDaS ONNX';
            setMidasError(msg);
            addSystemLog('ERROR', `MiDaS load error: ${msg}`);
          });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Camera permission denied';
      setCameraError(msg);
      addSystemLog('ERROR', `Camera: ${msg}`);
    }
  }, [addSystemLog, selectedDeviceId, refreshVideoDevices]);

  const handleSelectCameraDevice = useCallback(
    (deviceId: string) => {
      setSelectedDeviceId(deviceId);
      if (cameraActive) {
        void startCamera(deviceId);
      }
    },
    [cameraActive, startCamera]
  );

  // Hand Tracking + Gesture Loop
  useEffect(() => {
    if (!cameraActive) return;
    let rafId = 0;

    const processVision = () => {
      const video = videoRef.current;
      const overlay = overlayCanvasRef.current;

      if (video && overlay && handTrackerRef.current.isReady()) {
        const frame = handTrackerRef.current.detect(video);
        const ctx = overlay.getContext('2d');
        if (ctx) {
          drawHandOverlay(ctx, frame.landmarks, overlay.width, overlay.height, true);
        }

        const now = performance.now();
        if (frame.detected && frame.wrist) {
          lastHandSeenRef.current = now;
          setHandDetected(true);
          setTrackingLost(false);
          lastWristNormRef.current = { x: frame.wrist.x, y: frame.wrist.y };

          const interp = gestureInterpreterRef.current.interpret(
            frame.landmarks,
            frame.confidence,
            jointControllerRef.current.getStatus().target,
            config,
            gestureCalibration,
            motorMapping,
            handRelativeProximity,
            depthControlEnabled
          );

          setDetectedGesture(interp.gesture);
          setGestureConfidence(interp.confidence);
          setPinchRatio(interp.pinchRatio);
          setWristAngleDeg(interp.wristAngleDeg);

          if (gestureEnabled && !emergencyStopped) {
            jointControllerRef.current.setTarget(
              interp.mappedAngles,
              config,
              {
                emergencyStopped,
                aiControlArmed: gestureEnabled,
                trackingLost: false,
                serialConnected,
                lastStopReason: safetyBanner,
              },
              'gesture'
            );
          }
        } else {
          setHandDetected(false);
          if (
            gestureEnabled &&
            lastHandSeenRef.current > 0 &&
            now - lastHandSeenRef.current > config.safety.trackingLossTimeoutMs
          ) {
            setTrackingLost(true);
            jointControllerRef.current.freezeAtCurrent();
          }
        }
      }

      rafId = requestAnimationFrame(processVision);
    };

    rafId = requestAnimationFrame(processVision);
    return () => cancelAnimationFrame(rafId);
  }, [
    cameraActive,
    config,
    gestureCalibration,
    motorMapping,
    gestureEnabled,
    emergencyStopped,
    handRelativeProximity,
    depthControlEnabled,
    serialConnected,
    safetyBanner,
  ]);

  // Periodic MiDaS Depth Inference (~8 FPS)
  useEffect(() => {
    if (!cameraActive || !midasReady) return;
    let active = true;
    const timer = window.setInterval(async () => {
      if (!active || !videoRef.current) return;
      try {
        const res = await midasRef.current.estimate(
          videoRef.current,
          lastWristNormRef.current
        );
        if (!res || !active) return;
        setHandRelativeProximity(res.handRelativeProximity);
        setDepthQuality(res.qualityScore);
        setDepthInferenceMs(res.inferenceTimeMs);
        if (depthCanvasRef.current) {
          midasRef.current.renderToCanvas(
            res,
            depthCanvasRef.current,
            lastWristNormRef.current
          );
        }
      } catch {
        // Ignore transient frame errors
      }
    }, 125);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [cameraActive, midasReady]);

  const handleCalibrateNeutral = useCallback(() => {
    const wrist = lastWristNormRef.current;
    if (!wrist) return;
    setGestureCalibration((prev) => ({
      ...prev,
      centerX: 1 - wrist.x,
      centerY: wrist.y,
      neutralDepth: handRelativeProximity ?? prev.neutralDepth,
    }));
    addSystemLog('INFO', 'Gesture neutral center & depth calibrated');
  }, [handRelativeProximity, addSystemLog]);

  return (
    <div className="flex min-h-screen bg-transparent text-slate-100">
      {/* LEFT SIDEBAR */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-700/60 bg-[#0d1729]/90 backdrop-blur-md lg:flex">
        <div className="flex items-center gap-2.5 border-b border-slate-800/80 px-4 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-400">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-wide text-white">
              VISIONARM <span className="text-cyan-400">AI</span>
            </div>
            <div className="font-mono text-[10px] text-slate-500">
              5-AXIS ROBOTICS OS
            </div>
          </div>
        </div>

        <nav className="flex flex-1 flex-col gap-1 p-3">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition ${
                  active
                    ? 'border border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                    : 'border border-transparent text-slate-400 hover:bg-slate-900/80 hover:text-slate-200'
                }`}
              >
                <span className={active ? 'text-cyan-400' : 'text-slate-500'}>
                  {item.icon}
                </span>
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800/80 p-3 font-mono text-[10px] text-slate-500">
          <div>MCU: {config.microcontroller}</div>
          <div>BAUD: {config.baudRate} bps</div>
          <div>MODE: {serialConnected ? 'HARDWARE SYNC' : 'SIMULATION'}</div>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* TOP STATUS BAR */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700/60 bg-[#0e192d]/85 px-4 py-2.5 backdrop-blur-md">
          {/* Mobile Tab Selector */}
          <div className="flex items-center gap-2 lg:hidden">
            <Cpu className="h-5 w-5 text-cyan-400" />
            <select
              value={activeTab}
              onChange={(e) => setActiveTab(e.target.value as NavTab)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
            >
              {NAV_ITEMS.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <button
              onClick={() =>
                serialConnected
                  ? void serialManagerRef.current?.disconnect()
                  : void serialManagerRef.current?.connect(config.baudRate)
              }
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition ${
                serialConnected
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-500/50'
              }`}
            >
              <Usb className="h-3.5 w-3.5" />
              ARDUINO: {serialConnected ? 'CONNECTED' : 'OFFLINE'}
            </button>

            <button
              onClick={() => (cameraActive ? stopCamera() : void startCamera())}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition ${
                cameraActive
                  ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-500/50'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              CAM: {cameraActive ? 'LIVE' : 'OFF'}
            </button>

            <span
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
                mediapipeReady
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-slate-800 bg-slate-900/70 text-slate-500'
              }`}
            >
              <Hand className="h-3.5 w-3.5" />
              MEDIAPIPE: {mediapipeReady ? 'READY' : 'IDLE'}
            </span>

            <span
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
                midasReady
                  ? 'border-orange-500/40 bg-orange-500/10 text-orange-300'
                  : 'border-slate-800 bg-slate-900/70 text-slate-500'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              MiDaS: {midasReady ? 'READY' : midasLoading ? 'LOADING' : 'IDLE'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {emergencyStopped ? (
              <button
                onClick={handleReleaseEmergencyStop}
                className="flex items-center gap-1.5 rounded-lg border border-amber-400/60 bg-amber-500/20 px-3.5 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/30"
              >
                <ShieldAlert className="h-4 w-4" />
                RELEASE E-STOP
              </button>
            ) : (
              <button
                onClick={handleEmergencyStop}
                className="flex items-center gap-1.5 rounded-lg border border-red-500 bg-red-600/90 px-4 py-1.5 text-xs font-bold tracking-wider text-white shadow-[0_0_20px_rgba(239,68,68,0.45)] transition hover:bg-red-500"
              >
                <AlertOctagon className="h-4 w-4" />
                E-STOP
              </button>
            )}
          </div>
        </header>

        {/* SAFETY / TRACKING ALERT BANNER */}
        {(safetyBanner || trackingLost) && (
          <div className="flex items-center justify-between border-b border-red-500/40 bg-red-950/50 px-4 py-2 text-xs text-red-200">
            <span className="flex items-center gap-2 font-medium">
              <AlertOctagon className="h-4 w-4 text-red-400" />
              {safetyBanner ?? 'Hand tracking lost — AI motion commands frozen.'}
            </span>
            {safetyBanner && !emergencyStopped && (
              <button
                onClick={() => setSafetyBanner(null)}
                className="text-[11px] underline"
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        {/* MAIN WORKSPACE */}
        <main className="flex-1 overflow-y-auto p-4">
          {activeTab === 'dashboard' && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-col gap-4"
            >
              {/* Center 3D + Right Joint Panel */}
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                <div className="h-[460px] xl:col-span-8">
                  <RobotScene
                    angles={jointSync.simulated}
                    config={config}
                    endEffector={fkResult.endEffector}
                    ikTarget={showIkTarget ? ikTarget : null}
                    ikReachable={ikStatus.reachable}
                    onResetZero={handleResetAll}
                  />
                </div>

                <div className="flex flex-col gap-3 xl:col-span-4">
                  <JointControl
                    targetAngles={jointSync.target}
                    simulatedAngles={jointSync.simulated}
                    confirmedHardware={jointSync.confirmedHardware}
                    pendingJoints={jointSync.pendingJoints}
                    serialConnected={serialConnected}
                    emergencyStopped={emergencyStopped}
                    config={config}
                    onChangeJoint={handleChangeJoint}
                    onResetJoint={handleResetJoint}
                    onResetAll={handleResetAll}
                    onUpdateLimits={handleUpdateJointLimits}
                    onRemapMotor={handleRemapMotor}
                  />

                  <div className="glass-panel flex items-center justify-between rounded-xl px-4 py-2.5 font-mono text-xs">
                    <span className="flex items-center gap-2 text-slate-300">
                      <Activity className="h-3.5 w-3.5 text-cyan-400" />
                      STATE:{' '}
                      <span className="font-semibold text-cyan-300">
                        {emergencyStopped
                          ? 'E-STOP'
                          : isRecording
                          ? 'RECORDING'
                          : isPlaying
                          ? 'PLAYING'
                          : jointSync.isMoving
                          ? 'MOVING'
                          : 'IDLE'}
                      </span>
                    </span>
                    <span className="text-slate-300">
                      ({fkResult.endEffector.x.toFixed(0)},{' '}
                      {fkResult.endEffector.y.toFixed(0)},{' '}
                      {fkResult.endEffector.z.toFixed(0)}) mm
                    </span>
                  </div>

                  {/* Action Recorder & Playback */}
                  <div className="glass-panel flex flex-col gap-2 rounded-xl p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                        Action Recorder
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {recordedSeq.keyframes.length} frames ·{' '}
                        {(recordedSeq.durationMs / 1000).toFixed(1)}s
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!isRecording ? (
                        <button
                          onClick={() => {
                            setIsPlaying(false);
                            recordStartRef.current = performance.now();
                            lastRecordSampleRef.current = 0;
                            setRecordedSeq(createEmptySequence('Action 1'));
                            setIsRecording(true);
                            addSystemLog('INFO', 'Started recording action sequence');
                          }}
                          disabled={emergencyStopped}
                          className="flex items-center gap-1 rounded-lg border border-rose-500/50 bg-rose-500/20 px-2.5 py-1 text-xs font-semibold text-rose-200 hover:bg-rose-500/30 disabled:opacity-40"
                        >
                          <Circle className="h-3 w-3 fill-rose-400 text-rose-400" />
                          Record
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            setIsRecording(false);
                            addSystemLog(
                              'INFO',
                              `Recorded ${recordedSeq.keyframes.length} keyframes (${(
                                recordedSeq.durationMs / 1000
                              ).toFixed(1)}s)`
                            );
                          }}
                          className="flex items-center gap-1 rounded-lg border border-amber-400/60 bg-amber-500/25 px-2.5 py-1 text-xs font-semibold text-amber-100"
                        >
                          <Square className="h-3 w-3 fill-current" />
                          Stop Rec
                        </button>
                      )}

                      <button
                        onClick={() => {
                          if (isPlaying) {
                            setIsPlaying(false);
                          } else {
                            setIsRecording(false);
                            playStartRef.current = performance.now();
                            setIsPlaying(true);
                          }
                        }}
                        disabled={
                          emergencyStopped ||
                          isRecording ||
                          recordedSeq.keyframes.length === 0
                        }
                        className="flex items-center gap-1 rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-40"
                      >
                        {isPlaying ? (
                          <>
                            <Square className="h-3 w-3 fill-current" />
                            Stop
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3 fill-current" />
                            Play
                          </>
                        )}
                      </button>

                      <button
                        onClick={() => setLoopPlayback((l) => !l)}
                        className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium ${
                          loopPlayback
                            ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                            : 'border-slate-700 bg-slate-900/70 text-slate-400'
                        }`}
                        title="Toggle loop playback"
                      >
                        <Repeat className="h-3 w-3" />
                        Loop
                      </button>

                      <button
                        onClick={() => {
                          const blob = new Blob(
                            [JSON.stringify(recordedSeq, null, 2)],
                            { type: 'application/json' }
                          );
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `visionarm-action-${Date.now()}.json`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        disabled={recordedSeq.keyframes.length === 0}
                        className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/70 px-2 py-1 text-xs text-slate-300 hover:border-cyan-500/50 disabled:opacity-40"
                        title="Export recorded sequence as JSON"
                      >
                        <Download className="h-3 w-3" />
                      </button>

                      <button
                        onClick={() => {
                          setIsPlaying(false);
                          setRecordedSeq(createEmptySequence('Action 1'));
                        }}
                        disabled={
                          isRecording || recordedSeq.keyframes.length === 0
                        }
                        className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/70 px-2 py-1 text-xs text-slate-400 hover:text-rose-300 disabled:opacity-40"
                        title="Clear recorded sequence"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Gesture Arming Bar */}
              <GesturePanel
                gestureEnabled={gestureEnabled}
                emergencyStopped={emergencyStopped}
                cameraActive={cameraActive}
                handDetected={handDetected}
                gesture={detectedGesture}
                confidence={gestureConfidence}
                pinchRatio={pinchRatio}
                wristAngleDeg={wristAngleDeg}
                deadZone={config.safety.gestureDeadZone}
                smoothing={config.safety.gestureSmoothing}
                calibration={gestureCalibration}
                motorMapping={motorMapping}
                onToggleGestureControl={() => {
                  const next = !gestureEnabled;
                  setGestureEnabled(next);
                  setTrackingLost(false);
                  addSystemLog(
                    'INFO',
                    next
                      ? 'AI Gesture Control ARMED'
                      : 'AI Gesture Control DISARMED'
                  );
                }}
                onCalibrateNeutral={handleCalibrateNeutral}
                onChangeDeadZone={(v) =>
                  setConfig((p) => ({
                    ...p,
                    safety: { ...p.safety, gestureDeadZone: v },
                  }))
                }
                onChangeSmoothing={(v) =>
                  setConfig((p) => ({
                    ...p,
                    safety: { ...p.safety, gestureSmoothing: v },
                  }))
                }
                onChangeSensitivity={(v) =>
                  setGestureCalibration((p) => ({
                    ...p,
                    sensitivityX: v,
                    sensitivityY: v,
                  }))
                }
                onChangeMotorMapping={(joint, source, invert) =>
                  setMotorMapping((p) => ({
                    ...p,
                    [joint]: { source, invert },
                  }))
                }
              />

              {/* Bottom Trio: Webcam, Depth Map, Serial Monitor */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <WebcamPanel
                  videoRef={videoRef}
                  overlayCanvasRef={overlayCanvasRef}
                  cameraActive={cameraActive}
                  cameraError={cameraError}
                  handDetected={handDetected}
                  gesture={detectedGesture}
                  confidence={gestureConfidence}
                  mediapipeReady={mediapipeReady}
                  videoDevices={videoDevices}
                  selectedDeviceId={selectedDeviceId}
                  onSelectDevice={handleSelectCameraDevice}
                  onToggleCamera={() =>
                    cameraActive ? stopCamera() : void startCamera()
                  }
                />

                <DepthMap
                  depthCanvasRef={depthCanvasRef}
                  midasReady={midasReady}
                  midasLoading={midasLoading}
                  midasError={midasError}
                  handRelativeProximity={handRelativeProximity}
                  qualityScore={depthQuality}
                  inferenceTimeMs={depthInferenceMs}
                  depthControlEnabled={depthControlEnabled}
                  depthCalibration={depthCalibration}
                  onToggleDepthControl={() =>
                    setDepthControlEnabled((d) => !d)
                  }
                  onCalibrateNear={() => {
                    if (handRelativeProximity === null) return;
                    setDepthCalibration((p) => ({
                      ...p,
                      calibrated: true,
                      nearRefRelative: handRelativeProximity,
                    }));
                  }}
                  onCalibrateFar={() => {
                    if (handRelativeProximity === null) return;
                    setDepthCalibration((p) => ({
                      ...p,
                      calibrated: true,
                      farRefRelative: handRelativeProximity,
                    }));
                  }}
                  onResetCalibration={() =>
                    setDepthCalibration(DEFAULT_DEPTH_CALIBRATION)
                  }
                />

                <SerialMonitor
                  connected={serialConnected}
                  portLabel={portLabel}
                  protocolMode={serialProtocol}
                  logs={serialLogs}
                  onConnect={() =>
                    void serialManagerRef.current?.connect(config.baudRate)
                  }
                  onDisconnect={() =>
                    void serialManagerRef.current?.disconnect()
                  }
                  onSendCommand={(cmd) =>
                    void serialManagerRef.current?.sendRaw(cmd)
                  }
                  onChangeProtocol={(mode) => {
                    setSerialProtocol(mode);
                    serialManagerRef.current?.setProtocolMode(mode);
                  }}
                  onClearLogs={() => setSerialLogs([])}
                />
              </div>
            </motion.div>
          )}

          {activeTab === 'manual' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="h-[540px] lg:col-span-7">
                <RobotScene
                  angles={jointSync.simulated}
                  config={config}
                  endEffector={fkResult.endEffector}
                  onResetZero={handleResetAll}
                />
              </div>
              <div className="lg:col-span-5">
                <JointControl
                  targetAngles={jointSync.target}
                  simulatedAngles={jointSync.simulated}
                  confirmedHardware={jointSync.confirmedHardware}
                  pendingJoints={jointSync.pendingJoints}
                  serialConnected={serialConnected}
                  emergencyStopped={emergencyStopped}
                  config={config}
                  onChangeJoint={handleChangeJoint}
                  onResetJoint={handleResetJoint}
                  onResetAll={handleResetAll}
                  onUpdateLimits={handleUpdateJointLimits}
                  onRemapMotor={handleRemapMotor}
                />
              </div>
            </div>
          )}

          {activeTab === 'gesture' && (
            <div className="flex flex-col gap-4">
              <GesturePanel
                gestureEnabled={gestureEnabled}
                emergencyStopped={emergencyStopped}
                cameraActive={cameraActive}
                handDetected={handDetected}
                gesture={detectedGesture}
                confidence={gestureConfidence}
                pinchRatio={pinchRatio}
                wristAngleDeg={wristAngleDeg}
                deadZone={config.safety.gestureDeadZone}
                smoothing={config.safety.gestureSmoothing}
                calibration={gestureCalibration}
                motorMapping={motorMapping}
                onToggleGestureControl={() => setGestureEnabled((g) => !g)}
                onCalibrateNeutral={handleCalibrateNeutral}
                onChangeDeadZone={(v) =>
                  setConfig((p) => ({
                    ...p,
                    safety: { ...p.safety, gestureDeadZone: v },
                  }))
                }
                onChangeSmoothing={(v) =>
                  setConfig((p) => ({
                    ...p,
                    safety: { ...p.safety, gestureSmoothing: v },
                  }))
                }
                onChangeSensitivity={(v) =>
                  setGestureCalibration((p) => ({
                    ...p,
                    sensitivityX: v,
                    sensitivityY: v,
                  }))
                }
                onChangeMotorMapping={(joint, source, invert) =>
                  setMotorMapping((p) => ({
                    ...p,
                    [joint]: { source, invert },
                  }))
                }
              />
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <WebcamPanel
                  videoRef={videoRef}
                  overlayCanvasRef={overlayCanvasRef}
                  cameraActive={cameraActive}
                  cameraError={cameraError}
                  handDetected={handDetected}
                  gesture={detectedGesture}
                  confidence={gestureConfidence}
                  mediapipeReady={mediapipeReady}
                  videoDevices={videoDevices}
                  selectedDeviceId={selectedDeviceId}
                  onSelectDevice={handleSelectCameraDevice}
                  onToggleCamera={() =>
                    cameraActive ? stopCamera() : void startCamera()
                  }
                />
                <div className="h-[400px]">
                  <RobotScene
                    angles={jointSync.simulated}
                    config={config}
                    endEffector={fkResult.endEffector}
                    onResetZero={handleResetAll}
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'depth' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <WebcamPanel
                videoRef={videoRef}
                overlayCanvasRef={overlayCanvasRef}
                cameraActive={cameraActive}
                cameraError={cameraError}
                handDetected={handDetected}
                gesture={detectedGesture}
                confidence={gestureConfidence}
                mediapipeReady={mediapipeReady}
                videoDevices={videoDevices}
                selectedDeviceId={selectedDeviceId}
                onSelectDevice={handleSelectCameraDevice}
                onToggleCamera={() =>
                  cameraActive ? stopCamera() : void startCamera()
                }
              />
              <DepthMap
                depthCanvasRef={depthCanvasRef}
                midasReady={midasReady}
                midasLoading={midasLoading}
                midasError={midasError}
                handRelativeProximity={handRelativeProximity}
                qualityScore={depthQuality}
                inferenceTimeMs={depthInferenceMs}
                depthControlEnabled={depthControlEnabled}
                depthCalibration={depthCalibration}
                onToggleDepthControl={() => setDepthControlEnabled((d) => !d)}
                onCalibrateNear={() => {
                  if (handRelativeProximity === null) return;
                  setDepthCalibration((p) => ({
                    ...p,
                    calibrated: true,
                    nearRefRelative: handRelativeProximity,
                  }));
                }}
                onCalibrateFar={() => {
                  if (handRelativeProximity === null) return;
                  setDepthCalibration((p) => ({
                    ...p,
                    calibrated: true,
                    farRefRelative: handRelativeProximity,
                  }));
                }}
                onResetCalibration={() =>
                  setDepthCalibration(DEFAULT_DEPTH_CALIBRATION)
                }
              />
            </div>
          )}

          {activeTab === 'simulation' && (
            <div className="h-[calc(100vh-110px)]">
              <RobotScene
                angles={jointSync.simulated}
                config={config}
                endEffector={fkResult.endEffector}
                ikTarget={showIkTarget ? ikTarget : null}
                ikReachable={ikStatus.reachable}
                onResetZero={handleResetAll}
              />
            </div>
          )}

          {activeTab === 'ik' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="h-[520px] lg:col-span-7">
                <RobotScene
                  angles={jointSync.simulated}
                  config={config}
                  endEffector={fkResult.endEffector}
                  ikTarget={ikTarget}
                  ikReachable={ikStatus.reachable}
                  onResetZero={handleResetAll}
                />
              </div>

              <div className="glass-panel flex flex-col gap-4 rounded-xl p-4 lg:col-span-5">
                <div className="border-b border-slate-800 pb-2.5">
                  <h2 className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
                    3D Inverse Kinematics Solver
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Validates reachability, joint limits & floor collision
                  </p>
                </div>

                {(['x', 'y', 'z'] as const).map((axis) => {
                  const min = axis === 'y' ? 20 : 0;
                  const max = axis === 'y' ? 280 : 200;
                  return (
                    <label key={axis} className="flex flex-col gap-1 text-xs">
                      <span className="flex justify-between font-mono">
                        <span className="uppercase text-slate-300">
                          Target {axis} (mm)
                        </span>
                        <span className="text-cyan-300">{ikTarget[axis]} mm</span>
                      </span>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={5}
                        value={ikTarget[axis]}
                        onChange={(e) => {
                          setShowIkTarget(true);
                          setIkTarget((p) => ({
                            ...p,
                            [axis]: Number(e.target.value),
                          }));
                        }}
                        className="robot-slider"
                      />
                    </label>
                  );
                })}

                <label className="flex flex-col gap-1 text-xs">
                  <span className="flex justify-between font-mono">
                    <span className="text-slate-300">Preferred Wrist Pitch</span>
                    <span className="text-orange-300">{ikPitchDeg}°</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={90}
                    step={5}
                    value={ikPitchDeg}
                    onChange={(e) => setIkPitchDeg(Number(e.target.value))}
                    className="robot-slider"
                  />
                </label>

                <div
                  className={`rounded-lg border p-3 font-mono text-xs ${
                    ikStatus.reachable
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                      : 'border-red-500/50 bg-red-500/15 text-red-200'
                  }`}
                >
                  {ikStatus.message}
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => handleSolveAndMoveIK(false)}
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-900 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-500/50"
                  >
                    Validate Target
                  </button>
                  <button
                    onClick={() => handleSolveAndMoveIK(true)}
                    disabled={emergencyStopped}
                    className="flex-1 rounded-lg border border-cyan-500/50 bg-cyan-500/20 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40"
                  >
                    Solve & Move Arm
                  </button>
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 font-mono text-[11px] text-slate-400">
                  <div>
                    Current FK End-Effector: X={fkResult.endEffector.x.toFixed(1)}, Y=
                    {fkResult.endEffector.y.toFixed(1)}, Z={fkResult.endEffector.z.toFixed(1)} mm
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'hardware' && (
            <div className="glass-panel flex flex-col gap-4 rounded-xl p-5">
              <div className="border-b border-slate-800 pb-3">
                <h2 className="text-sm font-semibold uppercase tracking-widest text-cyan-400">
                  Arduino Mega 2560 Hardware & Kinematic Configuration
                </h2>
                <p className="text-xs text-slate-400">
                  Direct 5-servo PWM mapping (no PCA9685) · External regulated 5V–6V supply with common GND
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left font-mono text-xs">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-2 pr-4">Joint</th>
                      <th className="py-2 pr-4">Name</th>
                      <th className="py-2 pr-4">Pin</th>
                      <th className="py-2 pr-4">Min (°)</th>
                      <th className="py-2 pr-4">Max (°)</th>
                      <th className="py-2 pr-4">Offset (°)</th>
                      <th className="py-2">Max Speed (°/s)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {config.jointOrder.map((id) => {
                      const j = config.joints[id];
                      return (
                        <tr key={id}>
                          <td className="py-2.5 pr-4 font-bold text-cyan-300">{id}</td>
                          <td className="py-2.5 pr-4 text-slate-200">{j.name}</td>
                          <td className="py-2.5 pr-4">
                            <select
                              value={j.servoNumber}
                              onChange={(e) =>
                                handleRemapMotor(id, Number(e.target.value))
                              }
                              className="rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-orange-300"
                            >
                              {[1, 2, 3, 4, 5].map((num) => (
                                <option key={num} value={num}>
                                  M{num} (D{num + 1})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2.5 pr-4">
                            <input
                              type="number"
                              value={j.minAngle}
                              onChange={(e) =>
                                handleUpdateJointLimits(id, Number(e.target.value), j.maxAngle)
                              }
                              className="w-20 rounded border border-slate-700 bg-slate-900 px-2 py-1"
                            />
                          </td>
                          <td className="py-2.5 pr-4">
                            <input
                              type="number"
                              value={j.maxAngle}
                              onChange={(e) =>
                                handleUpdateJointLimits(id, j.minAngle, Number(e.target.value))
                              }
                              className="w-20 rounded border border-slate-700 bg-slate-900 px-2 py-1"
                            />
                          </td>
                          <td className="py-2.5 pr-4 text-slate-300">{j.kinematicOffsetDeg}°</td>
                          <td className="py-2.5 text-slate-300">{j.maxSpeedDegPerSec}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-2 gap-3 border-t border-slate-800 pt-3 font-mono text-xs sm:grid-cols-4">
                <div className="rounded-lg border border-slate-800 bg-slate-950 p-2.5">
                  <div className="text-[10px] text-slate-500">BASE HEIGHT</div>
                  <div className="text-cyan-300">{config.links.baseHeight} mm</div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950 p-2.5">
                  <div className="text-[10px] text-slate-500">UPPER ARM</div>
                  <div className="text-cyan-300">{config.links.upperArm} mm</div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950 p-2.5">
                  <div className="text-[10px] text-slate-500">FOREARM</div>
                  <div className="text-cyan-300">{config.links.forearm} mm</div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950 p-2.5">
                  <div className="text-[10px] text-slate-500">WRIST TO GRIPPER</div>
                  <div className="text-cyan-300">{config.links.wristToGripper} mm</div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'logs' && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="glass-panel flex flex-col gap-3 rounded-xl p-4">
                <h2 className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
                  System & Safety Event Log
                </h2>
                <div className="h-[420px] overflow-y-auto rounded-lg border border-slate-800 bg-[#05070b] p-3 font-mono text-xs">
                  {systemLogs.map((log) => (
                    <div key={log.id} className="flex gap-2 py-1">
                      <span className="text-slate-600">
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </span>
                      <span
                        className={
                          log.level === 'ERROR'
                            ? 'text-red-400'
                            : log.level === 'WARN'
                            ? 'text-amber-400'
                            : 'text-cyan-400'
                        }
                      >
                        [{log.level}]
                      </span>
                      <span className="text-slate-300">{log.message}</span>
                    </div>
                  ))}
                </div>
              </div>

              <SerialMonitor
                connected={serialConnected}
                portLabel={portLabel}
                protocolMode={serialProtocol}
                logs={serialLogs}
                onConnect={() =>
                  void serialManagerRef.current?.connect(config.baudRate)
                }
                onDisconnect={() => void serialManagerRef.current?.disconnect()}
                onSendCommand={(cmd) =>
                  void serialManagerRef.current?.sendRaw(cmd)
                }
                onChangeProtocol={(mode) => {
                  setSerialProtocol(mode);
                  serialManagerRef.current?.setProtocolMode(mode);
                }}
                onClearLogs={() => setSerialLogs([])}
              />
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
