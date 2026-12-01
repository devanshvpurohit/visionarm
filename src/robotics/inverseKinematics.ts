import { JointAngles, RobotConfig, clampJointAngle } from '../config/robotConfig';
import { computeForwardKinematics, Vec3Mm } from './forwardKinematics';

export interface InverseKinematicsResult {
  reachable: boolean;
  angles: JointAngles;
  reason?: string;
  wristPitchUsedDeg: number;
  residualErrorMm: number;
}

/**
 * Solves 5-axis inverse kinematics for the Compact Robot Arm STL geometry
 * within [0°, 90°] joint limits.
 *
 * 1. Computes exact analytical J1 = atan2(x, z).
 * 2. Solves planar (r, y) for (J2, J3, J4) using analytical + local refinement
 *    respecting joint limits and floor clearance.
 */
export function solveInverseKinematics(
  target: Vec3Mm,
  currentAngles: JointAngles,
  config: RobotConfig,
  preferredPitchDeg = 45
): InverseKinematicsResult {
  const { workspace, joints, safety } = config;
  const rTarget = Math.hypot(target.x, target.z);

  if (rTarget < workspace.minRadius || rTarget > workspace.maxRadius) {
    return {
      reachable: false,
      angles: currentAngles,
      reason: `Radial distance ${rTarget.toFixed(1)} mm outside workspace [${workspace.minRadius}, ${workspace.maxRadius}] mm`,
      wristPitchUsedDeg: preferredPitchDeg,
      residualErrorMm: Infinity,
    };
  }

  if (target.y < workspace.minY || target.y > workspace.maxY) {
    return {
      reachable: false,
      angles: currentAngles,
      reason: `Target height ${target.y.toFixed(1)} mm outside workspace [${workspace.minY}, ${workspace.maxY}] mm`,
      wristPitchUsedDeg: preferredPitchDeg,
      residualErrorMm: Infinity,
    };
  }

  const j1Deg =
    rTarget > 1e-3 ? (Math.atan2(target.x, target.z) * 180) / Math.PI : 0;

  if (j1Deg < joints.J1.minAngle - 0.5 || j1Deg > joints.J1.maxAngle + 0.5) {
    return {
      reachable: false,
      angles: currentAngles,
      reason: `Base rotation J1 (${j1Deg.toFixed(1)}°) outside [${joints.J1.minAngle}°, ${joints.J1.maxAngle}°]`,
      wristPitchUsedDeg: preferredPitchDeg,
      residualErrorMm: Infinity,
    };
  }

  const j1Clamped = clampJointAngle(j1Deg, joints.J1);

  // Coarse grid search + coordinate-descent refinement over (J2, J3, J4)
  let bestAngles: JointAngles | null = null;
  let bestErr = Infinity;

  const evalCandidate = (j2: number, j3: number, j4: number) => {
    const candidate: JointAngles = {
      J1: j1Clamped,
      J2: clampJointAngle(j2, joints.J2),
      J3: clampJointAngle(j3, joints.J3),
      J4: clampJointAngle(j4, joints.J4),
      J5: currentAngles.J5,
    };
    const fk = computeForwardKinematics(candidate, config);
    const minY = safety.minFloorClearanceMm;
    if (
      fk.elbow.y < minY ||
      fk.wrist.y < minY ||
      fk.endEffector.y < minY
    ) {
      return Infinity;
    }
    const posErr = Math.hypot(
      fk.endEffector.x - target.x,
      fk.endEffector.y - target.y,
      fk.endEffector.z - target.z
    );
    return posErr;
  };

  for (let j2 = joints.J2.minAngle; j2 <= joints.J2.maxAngle; j2 += 10) {
    for (let j3 = joints.J3.minAngle; j3 <= joints.J3.maxAngle; j3 += 10) {
      const j4 = clampJointAngle(preferredPitchDeg, joints.J4);
      const err = evalCandidate(j2, j3, j4);
      if (err < bestErr) {
        bestErr = err;
        bestAngles = {
          J1: j1Clamped,
          J2: j2,
          J3: j3,
          J4: j4,
          J5: currentAngles.J5,
        };
      }
    }
  }

  if (!bestAngles) {
    return {
      reachable: false,
      angles: currentAngles,
      reason: 'No collision-free configuration found inside joint limits.',
      wristPitchUsedDeg: preferredPitchDeg,
      residualErrorMm: Infinity,
    };
  }

  // Coordinate-descent refinement down to 0.2° precision
  let cur = { ...bestAngles };
  for (const step of [5, 2, 0.5, 0.2]) {
    let improved = true;
    while (improved) {
      improved = false;
      for (const axis of ['J2', 'J3', 'J4'] as const) {
        for (const dir of [-1, 1]) {
          const nextVal = clampJointAngle(cur[axis] + dir * step, joints[axis]);
          const test = { ...cur, [axis]: nextVal };
          const err = evalCandidate(test.J2, test.J3, test.J4);
          if (err < bestErr - 1e-4) {
            bestErr = err;
            cur = test;
            improved = true;
          }
        }
      }
    }
  }

  const finalAngles: JointAngles = {
    J1: Math.round(cur.J1 * 10) / 10,
    J2: Math.round(cur.J2 * 10) / 10,
    J3: Math.round(cur.J3 * 10) / 10,
    J4: Math.round(cur.J4 * 10) / 10,
    J5: currentAngles.J5,
  };

  const finalFk = computeForwardKinematics(finalAngles, config);
  const residual = Math.hypot(
    finalFk.endEffector.x - target.x,
    finalFk.endEffector.y - target.y,
    finalFk.endEffector.z - target.z
  );

  if (residual > 15) {
    return {
      reachable: false,
      angles: currentAngles,
      reason: `Target unreachable within 0°–90° joint limits (closest approach: ${residual.toFixed(1)} mm away)`,
      wristPitchUsedDeg: preferredPitchDeg,
      residualErrorMm: residual,
    };
  }

  return {
    reachable: true,
    angles: finalAngles,
    wristPitchUsedDeg: finalAngles.J4,
    residualErrorMm: residual,
  };
}
