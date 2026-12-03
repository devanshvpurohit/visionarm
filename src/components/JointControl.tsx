import React, { useState } from 'react';
import { Minus, Plus, RotateCcw, Sliders } from 'lucide-react';
import {
  JointAngles,
  JointId,
  RobotConfig,
  clampJointAngle,
} from '../config/robotConfig';

interface JointControlProps {
  targetAngles: JointAngles;
  simulatedAngles: JointAngles;
  confirmedHardware: JointAngles;
  pendingJoints: Record<JointId, boolean>;
  serialConnected: boolean;
  emergencyStopped: boolean;
  config: RobotConfig;
  onChangeJoint: (id: JointId, angle: number) => void;
  onResetJoint: (id: JointId) => void;
  onResetAll: () => void;
  onUpdateLimits: (id: JointId, minAngle: number, maxAngle: number) => void;
  onRemapMotor: (id: JointId, servoNumber: number) => void;
}

export const JointControl: React.FC<JointControlProps> = ({
  targetAngles,
  simulatedAngles,
  confirmedHardware,
  pendingJoints,
  serialConnected,
  emergencyStopped,
  config,
  onChangeJoint,
  onResetJoint,
  onResetAll,
  onUpdateLimits,
  onRemapMotor,
}) => {
  const [editingLimits, setEditingLimits] = useState<JointId | null>(null);

  return (
    <div className="glass-panel flex flex-col gap-3 rounded-xl p-4">
      <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-widest text-cyan-400">
            5-Axis Joint Control
          </h2>
          <p className="text-[11px] text-slate-400">
            Smooth interpolated servo targets
          </p>
        </div>
        <button
          onClick={onResetAll}
          disabled={emergencyStopped}
          className="flex items-center gap-1 rounded-lg border border-orange-500/40 bg-orange-500/10 px-2.5 py-1 text-xs font-semibold text-orange-300 transition hover:bg-orange-500/20 disabled:opacity-40"
        >
          <RotateCcw className="h-3 w-3" />
          Reset All
        </button>
      </div>

      <div className="flex flex-col gap-3">
        {config.jointOrder.map((id) => {
          const joint = config.joints[id];
          const target = targetAngles[id];
          const sim = simulatedAngles[id];
          const hw = confirmedHardware[id];
          const isPending = pendingJoints[id];
          const isEditing = editingLimits === id;

          return (
            <div
              key={id}
              className="rounded-lg border border-slate-800/90 bg-slate-950/60 p-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-cyan-300">
                    {id}
                  </span>
                  <span className="text-xs font-medium text-slate-200">
                    {joint.name}
                  </span>
                  <span className="font-mono text-[10px] text-orange-300">
                    M{joint.servoNumber} ({joint.pin})
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {serialConnected && (
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                        isPending
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                      title="Arduino hardware acknowledgement status"
                    >
                      HW {Math.round(hw)}°
                    </span>
                  )}
                  <span className="min-w-[46px] text-right font-mono text-sm font-bold text-cyan-300">
                    {Math.round(sim)}°
                  </span>
                </div>
              </div>

              <div className="mt-2 flex items-center gap-2">
                <button
                  onClick={() =>
                    onChangeJoint(id, clampJointAngle(target - 5, joint))
                  }
                  disabled={emergencyStopped}
                  className="flex h-6 w-6 items-center justify-center rounded border border-slate-700 bg-slate-900 text-slate-300 transition hover:border-cyan-500/50 hover:text-cyan-300 disabled:opacity-40"
                  title="Decrement 5°"
                >
                  <Minus className="h-3 w-3" />
                </button>

                <input
                  type="range"
                  min={joint.minAngle}
                  max={joint.maxAngle}
                  step={1}
                  value={
                    id === 'J3'
                      ? joint.maxAngle + joint.minAngle - target
                      : target
                  }
                  disabled={emergencyStopped}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    onChangeJoint(
                      id,
                      id === 'J3' ? joint.maxAngle + joint.minAngle - v : v
                    );
                  }}
                  className="robot-slider flex-1"
                />

                <button
                  onClick={() =>
                    onChangeJoint(id, clampJointAngle(target + 5, joint))
                  }
                  disabled={emergencyStopped}
                  className="flex h-6 w-6 items-center justify-center rounded border border-slate-700 bg-slate-900 text-slate-300 transition hover:border-cyan-500/50 hover:text-cyan-300 disabled:opacity-40"
                  title="Increment 5°"
                >
                  <Plus className="h-3 w-3" />
                </button>

                <button
                  onClick={() => onResetJoint(id)}
                  disabled={emergencyStopped}
                  className="flex h-6 w-6 items-center justify-center rounded border border-slate-700 bg-slate-900 text-slate-400 transition hover:border-orange-500/50 hover:text-orange-300 disabled:opacity-40"
                  title={`Reset ${id} to ${joint.initialAngle}°`}
                >
                  <RotateCcw className="h-3 w-3" />
                </button>

                <button
                  onClick={() => setEditingLimits(isEditing ? null : id)}
                  className={`flex h-6 w-6 items-center justify-center rounded border transition ${
                    isEditing
                      ? 'border-cyan-500 bg-cyan-500/20 text-cyan-300'
                      : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                  title="Configure joint limits"
                >
                  <Sliders className="h-3 w-3" />
                </button>
              </div>

              <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-slate-500">
                <span>
                  {id === 'J3' ? `Start ${joint.maxAngle}°` : `Min ${joint.minAngle}°`}
                </span>
                <span>Target {Math.round(target)}°</span>
                <span>
                  {id === 'J3' ? `End ${joint.minAngle}°` : `Max ${joint.maxAngle}°`}
                </span>
              </div>

              {isEditing && (
                <div className="mt-2 grid grid-cols-3 gap-2 border-t border-slate-800 pt-2">
                  <label className="flex flex-col gap-0.5 text-[10px] text-slate-400">
                    Motor (Pin)
                    <select
                      value={joint.servoNumber}
                      onChange={(e) => onRemapMotor(id, Number(e.target.value))}
                      className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-xs text-orange-300"
                    >
                      {[1, 2, 3, 4, 5].map((num) => (
                        <option key={num} value={num}>
                          M{num} (D{num + 1})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-0.5 text-[10px] text-slate-400">
                    Min Angle (°)
                    <input
                      type="number"
                      min={0}
                      max={joint.maxAngle - 5}
                      value={joint.minAngle}
                      onChange={(e) =>
                        onUpdateLimits(
                          id,
                          Math.min(Number(e.target.value), joint.maxAngle - 5),
                          joint.maxAngle
                        )
                      }
                      className="rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-200"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5 text-[10px] text-slate-400">
                    Max Angle (°)
                    <input
                      type="number"
                      min={joint.minAngle + 5}
                      max={180}
                      value={joint.maxAngle}
                      onChange={(e) =>
                        onUpdateLimits(
                          id,
                          joint.minAngle,
                          Math.max(Number(e.target.value), joint.minAngle + 5)
                        )
                      }
                      className="rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-200"
                    />
                  </label>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
