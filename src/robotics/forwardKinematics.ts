import {
  JointAngles,
  RobotConfig,
  servoToKinematicRad,
} from '../config/robotConfig';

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
 * of every joint and the end effector from servo angles.
 */
export function computeForwardKinematics(
  angles: JointAngles,
  config: RobotConfig
): ForwardKinematicsResult {
  const { links, joints } = config;

  const theta1 = servoToKinematicRad(angles.J1, joints.J1);
  const theta2 = servoToKinematicRad(angles.J2, joints.J2);
  const theta3 = servoToKinematicRad(angles.J3, joints.J3);
  const theta4 = servoToKinematicRad(angles.J4, joints.J4);

  const sin1 = Math.sin(theta1);
  const cos1 = Math.cos(theta1);

  const toWorld = (r: number, y: number): Vec3Mm => ({
    x: r * sin1,
    y,
    z: r * cos1,
  });

  const rShoulder = links.shoulderOffset;
  const yShoulder = links.baseHeight;

  const phi2 = theta2;
  const rElbow = rShoulder + links.upperArm * Math.sin(phi2);
  const yElbow = yShoulder + links.upperArm * Math.cos(phi2);

  const phi3 = phi2 + theta3;
  const rWrist = rElbow + links.forearm * Math.sin(phi3);
  const yWrist = yElbow + links.forearm * Math.cos(phi3);

  const phi4 = phi3 + theta4;
  const rEe = rWrist + links.wristToGripper * Math.sin(phi4);
  const yEe = yWrist + links.wristToGripper * Math.cos(phi4);

  return {
    base: { x: 0, y: 0, z: 0 },
    shoulder: toWorld(rShoulder, yShoulder),
    elbow: toWorld(rElbow, yElbow),
    wrist: toWorld(rWrist, yWrist),
    endEffector: toWorld(rEe, yEe),
    radialDistanceMm: Math.hypot(rEe, 0),
    totalPitchDeg: (phi4 * 180) / Math.PI,
  };
}
