import {
  JointAngles,
  RobotConfig,
  kinematicRadToServoDeg,
} from '../config/robotConfig';
import { computeForwardKinematics, Vec3Mm } from './forwardKinematics';

export interface InverseKinematicsResult {
  reachable: boolean;
  angles: JointAngles;
  reason?: string;
  wristPitchUsedDeg: number;
  residualErrorMm: number;
}

function isWithinJointLimits(
  j1: number,
  j2: number,
  j3: number,
  j4: number,
  config: RobotConfig
): string | null {
  const checks: Array<[keyof JointAngles, number]> = [
    ['J1', j1],
    ['J2', j2],
    ['J3', j3],
    ['J4', j4],
  ];
  for (const [id, val] of checks) {
    const j = config.joints[id];
    if (val < j.minAngle - 0.01 || val > j.maxAngle + 0.01) {
      return `${id} (${val.toFixed(1)}°) outside [${j.minAngle}°, ${j.maxAngle}°]`;
    }
  }
  return null;
}

/**
 * Solves 5-axis analytical inverse kinematics for a target (x, y, z) in mm.
 * Preserves current gripper angle (J5).
 */
export function solveInverseKinematics(
  target: Vec3Mm,
  currentAngles: JointAngles,
  config: RobotConfig,
  preferredPitchDeg = 90
): InverseKinematicsResult {
  const { links, workspace, joints, safety } = config;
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

  const theta1 = rTarget > 1e-3 ? Math.atan2(target.x, target.z) : 0;
  const j1Deg = kinematicRadToServoDeg(theta1, joints.J1);

  if (j1Deg < joints.J1.minAngle - 0.01 || j1Deg > joints.J1.maxAngle + 0.01) {
    return {
      reachable: false,
      angles: currentAngles,
      reason: `Base rotation J1 (${j1Deg.toFixed(1)}°) outside [${joints.J1.minAngle}°, ${joints.J1.maxAngle}°]`,
      wristPitchUsedDeg: preferredPitchDeg,
      residualErrorMm: Infinity,
    };
  }

  const candidatePitches = [
    preferredPitchDeg,
    90,
    75,
    105,
    60,
    120,
    45,
    135,
    30,
    150,
  ];

  let lastReason = 'Target outside arm link reach';

  for (const pitchDeg of candidatePitches) {
    const phi4 = (pitchDeg * Math.PI) / 180;
    const rWrist = rTarget - links.wristToGripper * Math.sin(phi4);
    const yWrist = target.y - links.wristToGripper * Math.cos(phi4);

    const dr = rWrist - links.shoulderOffset;
    const dy = yWrist - links.baseHeight;
    const d = Math.hypot(dr, dy);

    const maxReach = links.upperArm + links.forearm;
    const minReach = Math.abs(links.upperArm - links.forearm);

    if (d > maxReach - 1e-3 || d < minReach + 1e-3) {
      lastReason = `Wrist distance ${d.toFixed(1)} mm outside reach [${minReach.toFixed(1)}, ${maxReach.toFixed(1)}] mm`;
      continue;
    }

    const cosTheta3 = Math.max(
      -1,
      Math.min(
        1,
        (d * d - links.upperArm * links.upperArm - links.forearm * links.forearm) /
          (2 * links.upperArm * links.forearm)
      )
    );

    const theta3Options = [Math.acos(cosTheta3), -Math.acos(cosTheta3)];
    const alpha = Math.atan2(dr, dy);

    for (const theta3 of theta3Options) {
      const beta = Math.atan2(
        links.forearm * Math.sin(theta3),
        links.upperArm + links.forearm * Math.cos(theta3)
      );
      const theta2 = alpha - beta;
      const theta4 = phi4 - (theta2 + theta3);

      const j2Deg = kinematicRadToServoDeg(theta2, joints.J2);
      const j3Deg = kinematicRadToServoDeg(theta3, joints.J3);
      const j4Deg = kinematicRadToServoDeg(theta4, joints.J4);

      const limitErr = isWithinJointLimits(j1Deg, j2Deg, j3Deg, j4Deg, config);
      if (limitErr) {
        lastReason = limitErr;
        continue;
      }

      const candidateAngles: JointAngles = {
        J1: Math.round(j1Deg * 10) / 10,
        J2: Math.round(j2Deg * 10) / 10,
        J3: Math.round(j3Deg * 10) / 10,
        J4: Math.round(j4Deg * 10) / 10,
        J5: currentAngles.J5,
      };

      const fk = computeForwardKinematics(candidateAngles, config);
      const minClearance = safety.minFloorClearanceMm;
      if (
        fk.elbow.y < minClearance ||
        fk.wrist.y < minClearance ||
        fk.endEffector.y < minClearance
      ) {
        lastReason = `Collision risk: link clearance below ${minClearance} mm`;
        continue;
      }

      const errMm = Math.hypot(
        fk.endEffector.x - target.x,
        fk.endEffector.y - target.y,
        fk.endEffector.z - target.z
      );

      return {
        reachable: true,
        angles: candidateAngles,
        wristPitchUsedDeg: pitchDeg,
        residualErrorMm: errMm,
      };
    }
  }

  return {
    reachable: false,
    angles: currentAngles,
    reason: lastReason,
    wristPitchUsedDeg: preferredPitchDeg,
    residualErrorMm: Infinity,
  };
}
