export type JointId = 'J1' | 'J2' | 'J3' | 'J4' | 'J5';

export interface JointConfig {
  id: JointId;
  name: string;
  shortName: string;
  servoNumber: number;
  pin: string;
  initialAngle: number;
  minAngle: number;
  maxAngle: number;
  /** Offset added to servo angle (deg) to obtain kinematic angle (deg) */
  kinematicOffsetDeg: number;
  /** Direction multiplier (+1 or -1) for kinematic rotation */
  direction: 1 | -1;
  maxSpeedDegPerSec: number;
  unit: 'deg';
}

export type JointAngles = Record<JointId, number>;

export interface LinkLengthsMm {
  baseHeight: number;
  shoulderOffset: number;
  upperArm: number;
  forearm: number;
  wristToGripper: number;
}

export interface WorkspaceBoundsMm {
  minRadius: number;
  maxRadius: number;
  minY: number;
  maxY: number;
}

export interface RobotConfig {
  name: string;
  microcontroller: string;
  baudRate: number;
  joints: Record<JointId, JointConfig>;
  jointOrder: JointId[];
  links: LinkLengthsMm;
  workspace: WorkspaceBoundsMm;
  safety: {
    globalSpeedScale: number;
    gestureDeadZone: number;
    gestureSmoothing: number;
    trackingLossTimeoutMs: number;
    arduinoWatchdogMs: number;
    minFloorClearanceMm: number;
  };
}

export const DEFAULT_JOINT_ANGLES: JointAngles = {
  J1: 0,
  J2: 0,
  J3: 180,
  J4: 0,
  J5: 0,
};

export const DEFAULT_ROBOT_CONFIG: RobotConfig = {
  name: 'VisionArm-5X',
  microcontroller: 'Arduino Mega 2560',
  baudRate: 115200,
  jointOrder: ['J1', 'J2', 'J3', 'J4', 'J5'],
  joints: {
    J1: {
      id: 'J1',
      name: 'Base Rotation',
      shortName: 'BASE',
      servoNumber: 1,
      pin: 'D2',
      initialAngle: 0,
      minAngle: 0,
      maxAngle: 180,
      kinematicOffsetDeg: 0,
      direction: 1,
      maxSpeedDegPerSec: 120,
      unit: 'deg',
    },
    J2: {
      id: 'J2',
      name: 'Shoulder',
      shortName: 'SHLD',
      servoNumber: 2,
      pin: 'D3',
      initialAngle: 0,
      minAngle: 0,
      maxAngle: 180,
      kinematicOffsetDeg: -85,
      direction: -1,
      maxSpeedDegPerSec: 90,
      unit: 'deg',
    },
    J3: {
      id: 'J3',
      name: 'Elbow',
      shortName: 'ELBW',
      servoNumber: 4,
      pin: 'D5',
      initialAngle: 180,
      minAngle: 0,
      maxAngle: 180,
      kinematicOffsetDeg: -180,
      direction: -1,
      maxSpeedDegPerSec: 110,
      unit: 'deg',
    },
    J4: {
      id: 'J4',
      name: 'Wrist',
      shortName: 'WRST',
      servoNumber: 3,
      pin: 'D4',
      initialAngle: 0,
      minAngle: 0,
      maxAngle: 180,
      kinematicOffsetDeg: -40,
      direction: -1,
      maxSpeedDegPerSec: 140,
      unit: 'deg',
    },
    J5: {
      id: 'J5',
      name: 'Gripper',
      shortName: 'GRIP',
      servoNumber: 5,
      pin: 'D6',
      initialAngle: 0,
      minAngle: 0,
      maxAngle: 90,
      kinematicOffsetDeg: 0,
      direction: 1,
      maxSpeedDegPerSec: 180,
      unit: 'deg',
    },
  },
  links: {
    baseHeight: 76,
    shoulderOffset: 0,
    upperArm: 90,
    forearm: 89.4,
    wristToGripper: 38,
  },
  workspace: {
    minRadius: 5,
    maxRadius: 215,
    minY: 15,
    maxY: 295,
  },
  safety: {
    globalSpeedScale: 1.0,
    gestureDeadZone: 0.04,
    gestureSmoothing: 0.25,
    trackingLossTimeoutMs: 600,
    arduinoWatchdogMs: 5000,
    minFloorClearanceMm: 5,
  },
};

export function clampJointAngle(angle: number, joint: JointConfig): number {
  return Math.max(joint.minAngle, Math.min(joint.maxAngle, angle));
}

export function servoToKinematicRad(angleDeg: number, joint: JointConfig): number {
  return ((angleDeg + joint.kinematicOffsetDeg) * joint.direction * Math.PI) / 180;
}

export function kinematicRadToServoDeg(rad: number, joint: JointConfig): number {
  return (rad * 180) / Math.PI / joint.direction - joint.kinematicOffsetDeg;
}
