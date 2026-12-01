import { JointAngles, JointId, RobotConfig, clampJointAngle } from '../config/robotConfig';

/**
 * Advances currentAngles toward targetAngles over dtSec while obeying
 * each joint's maxSpeedDegPerSec and globalSpeedScale.
 */
export function stepMotionInterpolation(
  current: JointAngles,
  target: JointAngles,
  dtSec: number,
  config: RobotConfig
): { next: JointAngles; moved: boolean; maxDelta: number } {
  const safeDt = Math.min(Math.max(dtSec, 0.001), 0.1);
  const next: JointAngles = { ...current };
  let moved = false;
  let maxDelta = 0;

  for (const id of config.jointOrder) {
    const joint = config.joints[id];
    const clampedTarget = clampJointAngle(target[id], joint);
    const diff = clampedTarget - current[id];
    const absDiff = Math.abs(diff);

    if (absDiff < 0.05) {
      if (absDiff > 0) {
        next[id] = clampedTarget;
      }
      continue;
    }

    const maxStep =
      joint.maxSpeedDegPerSec * config.safety.globalSpeedScale * safeDt;
    const step = Math.min(absDiff, maxStep) * Math.sign(diff);
    next[id] = clampJointAngle(current[id] + step, joint);
    moved = true;
    if (absDiff > maxDelta) maxDelta = absDiff;
  }

  return { next, moved, maxDelta };
}

export function anglesEqual(a: JointAngles, b: JointAngles, eps = 0.25): boolean {
  return (
    Math.abs(a.J1 - b.J1) < eps &&
    Math.abs(a.J2 - b.J2) < eps &&
    Math.abs(a.J3 - b.J3) < eps &&
    Math.abs(a.J4 - b.J4) < eps &&
    Math.abs(a.J5 - b.J5) < eps
  );
}

export function formatJointPacket(id: JointId, angleDeg: number): string {
  return `${id}:${Math.round(angleDeg)}`;
}
