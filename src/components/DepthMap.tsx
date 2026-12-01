import React from 'react';
import { Layers, Gauge } from 'lucide-react';
import {
  DepthCalibration,
  estimateCalibratedDistanceCm,
} from '../vision/calibration';

interface DepthMapProps {
  depthCanvasRef: React.RefObject<HTMLCanvasElement>;
  midasReady: boolean;
  midasLoading: boolean;
  midasError: string | null;
  handRelativeProximity: number | null;
  qualityScore: number;
  inferenceTimeMs: number;
  depthControlEnabled: boolean;
  depthCalibration: DepthCalibration;
  onToggleDepthControl: () => void;
  onCalibrateNear: () => void;
  onCalibrateFar: () => void;
  onResetCalibration: () => void;
}

export const DepthMap: React.FC<DepthMapProps> = ({
  depthCanvasRef,
  midasReady,
  midasLoading,
  midasError,
  handRelativeProximity,
  qualityScore,
  inferenceTimeMs,
  depthControlEnabled,
  depthCalibration,
  onToggleDepthControl,
  onCalibrateNear,
  onCalibrateFar,
  onResetCalibration,
}) => {
  const calibratedCm =
    handRelativeProximity !== null
      ? estimateCalibratedDistanceCm(handRelativeProximity, depthCalibration)
      : null;

  return (
    <div className="glass-panel flex flex-col gap-2.5 rounded-xl p-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-orange-400" />
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            MiDaS Relative Depth Map
          </span>
        </div>

        <button
          onClick={onToggleDepthControl}
          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
            depthControlEnabled
              ? 'border border-orange-500/60 bg-orange-500/20 text-orange-200'
              : 'border border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
          }`}
        >
          Depth Assist: {depthControlEnabled ? 'ON' : 'OFF'}
        </button>
      </div>

      <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
        <canvas
          ref={depthCanvasRef}
          width={256}
          height={256}
          className="h-full w-full object-cover"
        />

        {!midasReady && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 p-3 text-center">
            <p className="font-mono text-xs text-slate-400">
              {midasError
                ? `MiDaS Error: ${midasError}`
                : midasLoading
                ? 'Loading MiDaS ONNX model (~25 MB)...'
                : 'Start camera to run MiDaS depth inference'}
            </p>
          </div>
        )}

        {midasReady && (
          <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex items-center justify-between font-mono text-[10px]">
            <span className="rounded border border-slate-700/80 bg-slate-950/80 px-2 py-0.5 text-slate-200">
              {handRelativeProximity !== null
                ? `Rel. Proximity: ${(handRelativeProximity * 100).toFixed(0)}%`
                : 'Hand Depth: --'}
              {calibratedCm !== null ? ` (~${calibratedCm.toFixed(0)} cm)` : ''}
            </span>
            <span className="rounded border border-slate-700/80 bg-slate-950/80 px-2 py-0.5 text-cyan-300">
              {inferenceTimeMs.toFixed(0)} ms
            </span>
          </div>
        )}
      </div>

      {/* Near / Far Color Legend & Quality */}
      <div className="flex items-center justify-between gap-3 text-[10px] text-slate-400">
        <div className="flex items-center gap-1.5">
          <span className="font-mono">FAR</span>
          <div className="h-2 w-24 rounded-full bg-gradient-to-r from-[#0c1230] via-[#166cbc] via-[#debc4e] to-[#ff9421]" />
          <span className="font-mono">NEAR</span>
        </div>
        <div className="flex items-center gap-1 font-mono">
          <Gauge className="h-3 w-3 text-cyan-400" />
          Quality: {Math.round(qualityScore * 100)}%
        </div>
      </div>

      {/* Reference Calibration Controls */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-800/80 pt-2">
        <span className="text-[10px] text-slate-400">
          {depthCalibration.calibrated
            ? `Calibrated (${depthCalibration.nearRefCm}–${depthCalibration.farRefCm} cm)`
            : 'Relative disparity only (uncalibrated)'}
        </span>
        <div className="flex items-center gap-1">
          <button
            onClick={onCalibrateNear}
            disabled={handRelativeProximity === null}
            className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300 hover:border-cyan-500/50 disabled:opacity-40"
            title="Capture hand at 25 cm reference"
          >
            Set Near (25cm)
          </button>
          <button
            onClick={onCalibrateFar}
            disabled={handRelativeProximity === null}
            className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300 hover:border-cyan-500/50 disabled:opacity-40"
            title="Capture hand at 85 cm reference"
          >
            Set Far (85cm)
          </button>
          {depthCalibration.calibrated && (
            <button
              onClick={onResetCalibration}
              className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-orange-300"
            >
              Clear
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
