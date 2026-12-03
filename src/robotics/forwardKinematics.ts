import { JointAngles, RobotConfig } from '../config/robotConfig';

export interface Vec3Mm {
  x: number;
  y: number;
  z: number;
}

export interface ForwardKinematicsResult {
  base: Vec3Mm;
  shoulder: Vec3Mm;
  elbow: Vec3Mm;
  wrist: Vec3Mm;
  endEffector: Vec3Mm;
  radialDistanceMm: number;
  totalPitchDeg: number;
}

/**
 * Computes exact 3D positions (in mm, Y-up right-handed Three.js frame)
 * matching the Compact Robot Arm STL assembly in RobotArm.tsx.
 */
export function computeForwardKinematics(
  angles: JointAngles,
  config: RobotConfig
): ForwardKinematicsResult {
  const { links } = config;

  const j1 = (angles.J1 * Math.PI) / 180;
  const j2 = (-angles.J2 * Math.PI) / 180;
  const j3 = ((180 - angles.J3) * Math.PI) / 180;
  const j4 = (angles.J4 * Math.PI) / 180;

  const sin1 = Math.sin(j1);
  const cos1 = Math.cos(j1);

  const toWorld = (r: number, y: number): Vec3Mm => ({
    x: r * sin1,
    y,
    z: r * cos1,
  });

  const yShoulder = links.baseHeight; // 76 mm

  // Upper arm: local (y=0, z=90) rotated by j2 around X
  const rElbow = links.upperArm * Math.cos(j2);
  const yElbow = yShoulder - links.upperArm * Math.sin(j2);

  // Forearm: local (y=35.6, z=-82) rotated by (j2 + j3) around X
  const phi3 = j2 + j3;
  const rWrist = rElbow + 35.6 * Math.sin(phi3) - 82.0 * Math.cos(phi3);
  const yWrist = yElbow + 35.6 * Math.cos(phi3) + 82.0 * Math.sin(phi3);

  // Gripper tip: local (y=0, z=-38) rotated by (j2 + j3 + j4) around X
  const phi4 = phi3 + j4;
  const rEe = rWrist - links.wristToGripper * Math.cos(phi4);
  const yEe = yWrist + links.wristToGripper * Math.sin(phi4);

  return {
    base: { x: 0, y: 0, z: 0 },
    shoulder: toWorld(0, yShoulder),
    elbow: toWorld(rElbow, yElbow),
    wrist: toWorld(rWrist, yWrist),
    endEffector: toWorld(rEe, yEe),
    radialDistanceMm: Math.abs(rEe),
    totalPitchDeg: (phi4 * 180) / Math.PI,
  };
}
