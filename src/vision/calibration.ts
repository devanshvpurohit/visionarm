import { JointId } from '../config/robotConfig';

export type AiInputAxis =
  | 'HAND_X'
  | 'HAND_Y'
  | 'MIDAS_Z'
  | 'WRIST_ROLL'
  | 'PINCH'
  | 'FIST_OPEN_CLOSE'
  | 'NONE';

export interface MotorAxisMapping {
  source: AiInputAxis;
  invert: boolean;
}

export type MotorMappingConfig = Record<JointId, MotorAxisMapping>;

export const DEFAULT_MOTOR_MAPPING: MotorMappingConfig = {
  J1: { source: 'HAND_X', invert: false },
  J2: { source: 'HAND_Y', invert: false },
  J3: { source: 'MIDAS_Z', invert: true },
  J4: { source: 'WRIST_ROLL', invert: false },
  J5: { source: 'PINCH', invert: false },
};

export interface GestureCalibration {
  centerX: number;
  centerY: number;
  neutralDepth: number;
  sensitivityX: number;
  sensitivityY: number;
  sensitivityElbow: number;
  sensitivityWrist: number;
  sensitivityDepth: number;
}

export interface DepthCalibration {
  calibrated: boolean;
  nearRefRelative: number;
  nearRefCm: number;
  farRefRelative: number;
  farRefCm: number;
}

export const DEFAULT_GESTURE_CALIBRATION: GestureCalibration = {
  centerX: 0.5,
  centerY: 0.55,
  neutralDepth: 0.5,
  sensitivityX: 1.2,
  sensitivityY: 1.2,
  sensitivityElbow: 1.0,
  sensitivityWrist: 1.0,
  sensitivityDepth: 1.1,
};

export const DEFAULT_DEPTH_CALIBRATION: DepthCalibration = {
  calibrated: false,
  nearRefRelative: 0.82,
  nearRefCm: 25,
  farRefRelative: 0.25,
  farRefCm: 85,
};

/**
 * Converts MiDaS normalized relative inverse depth [0..1] (where higher = closer)
 * into an estimated metric distance in cm ONLY if 2-point calibration is set.
 * Raw MiDaS output is relative disparity, not metric distance.
 */
export function estimateCalibratedDistanceCm(
  relativeProximity: number,
  cal: DepthCalibration
): number | null {
  if (!cal.calibrated) return null;
  const span = cal.nearRefRelative - cal.farRefRelative;
  if (Math.abs(span) < 0.02) return null;

  const invNear = 1 / Math.max(5, cal.nearRefCm);
  const invFar = 1 / Math.max(10, cal.farRefCm);
  const t = (relativeProximity - cal.farRefRelative) / span;
  const invDist = invFar + t * (invNear - invFar);

  if (invDist <= 0.002) return 500;
  return Math.max(5, Math.min(300, 1 / invDist));
}
