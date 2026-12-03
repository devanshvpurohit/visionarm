import React from 'react';
import { ShieldCheck, ShieldAlert, Crosshair } from 'lucide-react';
import { JointId } from '../config/robotConfig';
import { DetectedGesture } from '../vision/gestureRecognition';
import {
  AiInputAxis,
  GestureCalibration,
  MotorMappingConfig,
} from '../vision/calibration';

interface GesturePanelProps {
  gestureEnabled: boolean;
  emergencyStopped: boolean;
  cameraActive: boolean;
  handDetected: boolean;
  gesture: DetectedGesture;
  confidence: number;
  pinchRatio: number;
  wristAngleDeg: number;
  deadZone: number;
  smoothing: number;
  calibration: GestureCalibration;
  motorMapping: MotorMappingConfig;
  onToggleGestureControl: () => void;
  onCalibrateNeutral: () => void;
  onChangeDeadZone: (val: number) => void;
  onChangeSmoothing: (val: number) => void;
  onChangeSensitivity: (val: number) => void;
  onChangeMotorMapping: (
    joint: JointId,
    source: AiInputAxis,
    invert: boolean
  ) => void;
}

export const GesturePanel: React.FC<GesturePanelProps> = ({
  gestureEnabled,
  emergencyStopped,
  cameraActive,
  handDetected,
  gesture,
  confidence,
  pinchRatio,
  wristAngleDeg,
  deadZone,
  smoothing,
  calibration,
  motorMapping,
  onToggleGestureControl,
  onCalibrateNeutral,
  onChangeDeadZone,
  onChangeSmoothing,
  onChangeSensitivity,
  onChangeMotorMapping,
}) => {
  return (
    <div className="glass-panel flex flex-col gap-3 rounded-xl p-4">
      <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
            AI Gesture Control
          </h3>
          <p className="text-[11px] text-slate-400">
            Manual confirmation required before physical motion
          </p>
        </div>

        <button
          onClick={onToggleGestureControl}
          disabled={emergencyStopped || !cameraActive}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
            gestureEnabled
              ? 'border border-emerald-500/60 bg-emerald-500/20 text-emerald-200 shadow-[0_0_15px_rgba(16,185,129,0.25)]'
              : 'border border-cyan-500/50 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
          }`}
        >
          {gestureEnabled ? (
            <>
              <ShieldCheck className="h-4 w-4" />
              ARMED (ACTIVE)
            </>
          ) : (
            <>
              <ShieldAlert className="h-4 w-4" />
              ENABLE GESTURE
            </>
          )}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 font-mono text-xs sm:grid-cols-4">
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
          <div className="text-[10px] text-slate-500">GESTURE</div>
          <div className="mt-0.5 font-bold text-cyan-300">
            {handDetected ? gesture : 'NONE'}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
          <div className="text-[10px] text-slate-500">CONFIDENCE</div>
          <div className="mt-0.5 font-bold text-slate-200">
            {handDetected ? `${Math.round(confidence * 100)}%` : '--'}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
          <div className="text-[10px] text-slate-500">PINCH RATIO</div>
          <div className="mt-0.5 font-bold text-orange-300">
            {handDetected ? pinchRatio.toFixed(2) : '--'}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
          <div className="text-[10px] text-slate-500">WRIST ROLL</div>
          <div className="mt-0.5 font-bold text-slate-200">
            {handDetected ? `${wristAngleDeg.toFixed(0)}°` : '--'}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-[11px] text-slate-300">
          <span className="flex justify-between">
            <span>Dead Zone</span>
            <span className="font-mono text-cyan-300">{deadZone.toFixed(2)}</span>
          </span>
          <input
            type="range"
            min={0.01}
            max={0.12}
            step={0.01}
            value={deadZone}
            onChange={(e) => onChangeDeadZone(Number(e.target.value))}
            className="robot-slider"
          />
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-slate-300">
          <span className="flex justify-between">
            <span>Smoothing</span>
            <span className="font-mono text-cyan-300">{smoothing.toFixed(2)}</span>
          </span>
          <input
            type="range"
            min={0.05}
            max={0.85}
            step={0.05}
            value={smoothing}
            onChange={(e) => onChangeSmoothing(Number(e.target.value))}
            className="robot-slider"
          />
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-slate-300">
          <span className="flex justify-between">
            <span>Sensitivity</span>
            <span className="font-mono text-cyan-300">
              {calibration.sensitivityX.toFixed(1)}x
            </span>
          </span>
          <input
            type="range"
            min={0.6}
            max={2.2}
            step={0.1}
            value={calibration.sensitivityX}
            onChange={(e) => onChangeSensitivity(Number(e.target.value))}
            className="robot-slider"
          />
        </label>
      </div>

      {/* Configurable AI-to-Motor Mapping */}
      <div className="rounded-lg border border-slate-800/90 bg-slate-950/60 p-2.5">
        <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Motor Mapping (AI Axis → Servo M1–M5)
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
          {(['J1', 'J2', 'J3', 'J4', 'J5'] as JointId[]).map((id, idx) => {
            const map = motorMapping[id];
            return (
              <div
                key={id}
                className="flex flex-col gap-1 rounded border border-slate-800 bg-slate-900/70 p-1.5 font-mono text-[10px]"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-cyan-300">
                    M{idx + 1} ({id})
                  </span>
                  <label className="flex cursor-pointer items-center gap-1 text-slate-400">
                    <input
                      type="checkbox"
                      checked={map.invert}
                      onChange={(e) =>
                        onChangeMotorMapping(id, map.source, e.target.checked)
                      }
                      className="accent-orange-400"
                    />
                    Inv
                  </label>
                </div>
                <select
                  value={map.source}
                  onChange={(e) =>
                    onChangeMotorMapping(
                      id,
                      e.target.value as AiInputAxis,
                      map.invert
                    )
                  }
                  className="rounded border border-slate-700 bg-slate-950 px-1 py-0.5 text-[10px] text-slate-200"
                >
                  <option value="HAND_X">Hand X</option>
                  <option value="HAND_Y">Hand Y</option>
                  <option value="MIDAS_Z">MiDaS Z (Depth)</option>
                  <option value="WRIST_ROLL">Wrist Roll</option>
                  <option value="PINCH">Pinch (Precision)</option>
                  <option value="FIST_OPEN_CLOSE">Fist / Open Palm</option>
                  <option value="NONE">Disabled</option>
                </select>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-slate-800/80 pt-2 text-[11px] text-slate-400">
        <span>
          Default: Hand X→M1 · Hand Y→M2 · MiDaS Z→M3 · Roll→M4 · Pinch→M5
        </span>
        <button
          onClick={onCalibrateNeutral}
          disabled={!handDetected}
          className="flex shrink-0 items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-cyan-500/50 disabled:opacity-40"
        >
          <Crosshair className="h-3.5 w-3.5 text-cyan-400" />
          Calibrate Neutral
        </button>
      </div>
    </div>
  );
};
