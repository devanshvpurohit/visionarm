import { NormalizedLandmark } from '@mediapipe/tasks-vision';
import { JointAngles, RobotConfig, clampJointAngle } from '../config/robotConfig';
import {
  AiInputAxis,
  GestureCalibration,
  MotorMappingConfig,
} from './calibration';

export type DetectedGesture =
  | 'OPEN_PALM'
  | 'CLOSED_FIST'
  | 'PINCH'
  | 'PRECISION'
  | 'NONE';

export interface GestureInterpretation {
  gesture: DetectedGesture;
  confidence: number;
  pinchRatio: number;
  wristAngleDeg: number;
  handValid: boolean;
  mappedAngles: JointAngles;
}

function dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function dist3D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
}

function mapRange(
  x: number,
  inMin: number,
  inMax: number,
  outMin: number,
  outMax: number
): number {
  if (Math.abs(inMax - inMin) < 1e-6) return outMin;
  return ((x - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin;
}

function isFingerExtended(
  landmarks: NormalizedLandmark[],
  tipIdx: number,
  pipIdx: number
): boolean {
  const wrist = landmarks[0];
  return dist2D(wrist, landmarks[tipIdx]) > dist2D(wrist, landmarks[pipIdx]) * 1.12;
}

export function isHandValid(landmarks: NormalizedLandmark[]): boolean {
  if (landmarks.length < 21) return false;
  for (const idx of [0, 5, 9, 13, 17]) {
    const lm = landmarks[idx];
    if (lm.x < 0 || lm.x > 1 || lm.y < 0 || lm.y > 1) return false;
  }
  const palmSize = dist3D(landmarks[0], landmarks[9]);
  return palmSize >= 0.02 && palmSize <= 0.45;
}

export class GestureInterpreter {
  private smoothedAngles: JointAngles | null = null;
  private lastRaw = { x: 0.5, y: 0.55, pinch: 0.4, roll: 0, depth: 0.5 };

  public resetSmoothing(): void {
    this.smoothedAngles = null;
  }

  public interpret(
    landmarks: NormalizedLandmark[],
    baseConfidence: number,
    currentAngles: JointAngles,
    config: RobotConfig,
    calibration: GestureCalibration,
    motorMapping: MotorMappingConfig,
    relativeHandDepth: number | null,
    useDepthControl: boolean
  ): GestureInterpretation {
    const handValid = isHandValid(landmarks);
    if (!handValid) {
      return {
        gesture: 'NONE',
        confidence: 0,
        pinchRatio: 0,
        wristAngleDeg: 0,
        handValid: false,
        mappedAngles: currentAngles,
      };
    }

    const wrist = landmarks[0];
    const thumbTip = landmarks[4];
    const indexMcp = landmarks[5];
    const indexTip = landmarks[8];
    const pinkyMcp = landmarks[17];

    const palmSize = Math.max(0.03, dist3D(wrist, indexMcp));
    const pinchDistance = dist3D(thumbTip, indexTip);
    const pinchRatio = pinchDistance / palmSize;

    const palmCenterX =
      1 -
      (landmarks[0].x +
        landmarks[5].x +
        landmarks[9].x +
        landmarks[13].x +
        landmarks[17].x) /
        5.0;
    const wristY = wrist.y;

    const knuckleRollDeg =
      (Math.atan2(indexMcp.y - pinkyMcp.y, indexMcp.x - pinkyMcp.x) * 180) /
      Math.PI;

    const indexExt = isFingerExtended(landmarks, 8, 6);
    const middleExt = isFingerExtended(landmarks, 12, 10);
    const ringExt = isFingerExtended(landmarks, 16, 14);
    const littleExt = isFingerExtended(landmarks, 20, 18);
    const otherExtendedCount =
      (middleExt ? 1 : 0) + (ringExt ? 1 : 0) + (littleExt ? 1 : 0);
    const extendedCount = (indexExt ? 1 : 0) + otherExtendedCount;

    // Strictly separate CLOSED_FIST (all 4 fingers curled) from PINCH (thumb+index close while >=2 other fingers extended)
    let gesture: DetectedGesture = 'PRECISION';
    if (extendedCount === 0) {
      gesture = 'CLOSED_FIST';
    } else if (pinchRatio < 0.38 && otherExtendedCount >= 2) {
      gesture = 'PINCH';
    } else if (extendedCount >= 4) {
      gesture = 'OPEN_PALM';
    }

    const dz = config.safety.gestureDeadZone;
    const fx = Math.abs(palmCenterX - this.lastRaw.x) > dz ? palmCenterX : this.lastRaw.x;
    const fy = Math.abs(wristY - this.lastRaw.y) > dz ? wristY : this.lastRaw.y;
    const fPinch =
      Math.abs(pinchRatio - this.lastRaw.pinch) > dz * 1.2
        ? pinchRatio
        : this.lastRaw.pinch;
    const fRoll =
      Math.abs(knuckleRollDeg - this.lastRaw.roll) > dz * 60
        ? knuckleRollDeg
        : this.lastRaw.roll;
    const fDepth =
      relativeHandDepth !== null &&
      Math.abs(relativeHandDepth - this.lastRaw.depth) > dz * 0.8
        ? relativeHandDepth
        : this.lastRaw.depth;

    this.lastRaw = { x: fx, y: fy, pinch: fPinch, roll: fRoll, depth: fDepth };

    // Normalized [0..1] axis signals
    const sens = calibration.sensitivityX;
    const normSignals: Record<AiInputAxis, number | null> = {
      HAND_X: Math.max(0, Math.min(1, 0.5 + (fx - calibration.centerX) * sens)),
      HAND_Y: Math.max(
        0,
        Math.min(1, mapRange(fy + (0.55 - calibration.centerY), 0.25, 0.92, 0, 1))
      ),
      MIDAS_Z:
        useDepthControl && relativeHandDepth !== null
          ? Math.max(
              0,
              Math.min(
                1,
                0.5 + (fDepth - calibration.neutralDepth) * calibration.sensitivityDepth * 1.6
              )
            )
          : Math.max(0, Math.min(1, mapRange(fPinch, 0.18, 0.95, 0, 1))),
      WRIST_ROLL: Math.max(
        0,
        Math.min(1, mapRange(Math.max(-90, Math.min(90, fRoll)), -90, 90, 0, 1))
      ),
      PINCH:
        gesture === 'CLOSED_FIST'
          ? null
          : Math.max(0, Math.min(1, mapRange(fPinch, 0.18, 0.55, 0, 1))),
      FIST_OPEN_CLOSE:
        gesture === 'OPEN_PALM'
          ? 1
          : gesture === 'CLOSED_FIST'
          ? 0
          : null,
      NONE: null,
    };

    const target: JointAngles = { ...currentAngles };
    for (const id of config.jointOrder) {
      const joint = config.joints[id];
      const mapping = motorMapping[id];
      const sig = normSignals[mapping.source];
      if (sig === null) continue;
      const oriented = mapping.invert ? 1 - sig : sig;
      const angle = mapRange(oriented, 0, 1, joint.minAngle, joint.maxAngle);
      target[id] = clampJointAngle(angle, joint);
    }

    const alpha = Math.max(0.08, Math.min(0.95, 1 - config.safety.gestureSmoothing));
    if (!this.smoothedAngles) {
      this.smoothedAngles = { ...target };
    } else {
      for (const id of config.jointOrder) {
        this.smoothedAngles[id] =
          this.smoothedAngles[id] * (1 - alpha) + target[id] * alpha;
      }
    }

    return {
      gesture,
      confidence: baseConfidence,
      pinchRatio,
      wristAngleDeg: knuckleRollDeg,
      handValid: true,
      mappedAngles: { ...this.smoothedAngles },
    };
  }
}
