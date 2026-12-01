import { JointAngles } from '../config/robotConfig';

export interface RecordedKeyframe {
  tMs: number;
  angles: JointAngles;
}

export interface RecordedActionSequence {
  name: string;
  createdAt: number;
  durationMs: number;
  keyframes: RecordedKeyframe[];
}

export function createEmptySequence(name = 'Sequence 1'): RecordedActionSequence {
  return {
    name,
    createdAt: Date.now(),
    durationMs: 0,
    keyframes: [],
  };
}

/**
 * Samples the interpolated JointAngles at elapsed time `tMs` within a sequence.
 */
export function sampleSequenceAt(
  sequence: RecordedActionSequence,
  tMs: number
): JointAngles | null {
  const frames = sequence.keyframes;
  if (frames.length === 0) return null;
  if (frames.length === 1 || tMs <= frames[0].tMs) {
    return { ...frames[0].angles };
  }
  const last = frames[frames.length - 1];
  if (tMs >= last.tMs) {
    return { ...last.angles };
  }

  // Binary / linear search for bracketing keyframes
  let idx = 0;
  while (idx < frames.length - 1 && frames[idx + 1].tMs < tMs) {
    idx++;
  }
  const a = frames[idx];
  const b = frames[idx + 1];
  const span = Math.max(1, b.tMs - a.tMs);
  const alpha = (tMs - a.tMs) / span;

  return {
    J1: a.angles.J1 + (b.angles.J1 - a.angles.J1) * alpha,
    J2: a.angles.J2 + (b.angles.J2 - a.angles.J2) * alpha,
    J3: a.angles.J3 + (b.angles.J3 - a.angles.J3) * alpha,
    J4: a.angles.J4 + (b.angles.J4 - a.angles.J4) * alpha,
    J5: a.angles.J5 + (b.angles.J5 - a.angles.J5) * alpha,
  };
}
