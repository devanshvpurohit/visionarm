import React from 'react';
import { Camera, CameraOff, Hand, AlertTriangle } from 'lucide-react';
import { DetectedGesture } from '../vision/gestureRecognition';

interface WebcamPanelProps {
  videoRef: React.RefObject<HTMLVideoElement>;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement>;
  cameraActive: boolean;
  cameraError: string | null;
  handDetected: boolean;
  gesture: DetectedGesture;
  confidence: number;
  mediapipeReady: boolean;
  videoDevices: MediaDeviceInfo[];
  selectedDeviceId: string;
  onSelectDevice: (deviceId: string) => void;
  onToggleCamera: () => void;
}

export const WebcamPanel: React.FC<WebcamPanelProps> = ({
  videoRef,
  overlayCanvasRef,
  cameraActive,
  cameraError,
  handDetected,
  gesture,
  confidence,
  mediapipeReady,
  videoDevices,
  selectedDeviceId,
  onSelectDevice,
  onToggleCamera,
}) => {
  return (
    <div className="glass-panel flex flex-col gap-2.5 rounded-xl p-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Hand className="h-4 w-4 text-cyan-400" />
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Webcam & Hand Landmarks
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {videoDevices.length > 0 && (
            <select
              value={selectedDeviceId}
              onChange={(e) => onSelectDevice(e.target.value)}
              className="max-w-[140px] truncate rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 focus:border-cyan-500/50 focus:outline-none"
              title="Select camera device"
            >
              {videoDevices.map((dev, idx) => (
                <option key={dev.deviceId || idx} value={dev.deviceId}>
                  {dev.label || `Camera ${idx + 1}`}
                </option>
              ))}
            </select>
          )}
          <button
            onClick={onToggleCamera}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
              cameraActive
                ? 'border border-red-500/50 bg-red-500/15 text-red-300 hover:bg-red-500/25'
                : 'border border-cyan-500/50 bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500/25'
            }`}
          >
            {cameraActive ? (
              <>
                <CameraOff className="h-3.5 w-3.5" />
                Stop Cam
              </>
            ) : (
              <>
                <Camera className="h-3.5 w-3.5" />
                Start Cam
              </>
            )}
          </button>
        </div>
      </div>

      <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className="h-full w-full -scale-x-100 object-cover"
        />
        <canvas
          ref={overlayCanvasRef}
          width={640}
          height={360}
          className="pointer-events-none absolute inset-0 h-full w-full"
        />

        {!cameraActive && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/90 p-4 text-center">
            <Camera className="h-7 w-7 text-slate-600" />
            <p className="text-xs text-slate-400">
              {cameraError ?? 'Enable webcam to run MediaPipe Hand Landmarker & MiDaS'}
            </p>
          </div>
        )}

        {cameraActive && (
          <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2">
            <span
              className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold backdrop-blur-md ${
                handDetected
                  ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-500/40'
                  : 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
              }`}
            >
              {handDetected
                ? `GESTURE: ${gesture} (${Math.round(confidence * 100)}%)`
                : 'NO HAND DETECTED'}
            </span>
            <span className="rounded border border-slate-700/80 bg-slate-950/75 px-2 py-0.5 font-mono text-[10px] text-cyan-300">
              MP: {mediapipeReady ? 'READY' : 'LOADING'}
            </span>
          </div>
        )}
      </div>

      {cameraError && (
        <div className="flex items-center gap-1.5 rounded-md border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-300">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{cameraError}</span>
        </div>
      )}
    </div>
  );
};
