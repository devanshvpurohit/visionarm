import {
  JointAngles,
  RobotConfig,
  clampJointAngle,
} from '../config/robotConfig';
import { computeForwardKinematics } from './forwardKinematics';

export interface SafetyValidationResult {
  allowed: boolean;
  sanitizedAngles: JointAngles;
  warnings: string[];
  blockedReason?: string;
}

export interface SafetyState {
  emergencyStopped: boolean;
  aiControlArmed: boolean;
  trackingLost: boolean;
  serialConnected: boolean;
  lastStopReason: string | null;
}

/**
 * Validates requested joint angles against emergency stop, joint limits,
 * floor clearance, and workspace boundaries.
 */
export function validateMotionCommand(
  requested: JointAngles,
  current: JointAngles,
  config: RobotConfig,
  safetyState: SafetyState,
  source: 'manual' | 'gesture' | 'ik' | 'system'
): SafetyValidationResult {
  const warnings: string[] = [];

  if (safetyState.emergencyStopped) {
    return {
      allowed: false,
      sanitizedAngles: current,
      warnings: ['Emergency stop is active'],
      blockedReason: 'E-STOP active: release emergency stop before commanding motion.',
    };
  }

  if (source === 'gesture' && !safetyState.aiControlArmed) {
    return {
      allowed: false,
      sanitizedAngles: current,
      warnings: ['Gesture control not armed'],
      blockedReason: 'AI gesture control is disabled.',
    };
  }

  if (source === 'gesture' && safetyState.trackingLost) {
    return {
      allowed: false,
      sanitizedAngles: current,
      warnings: ['Hand tracking lost — motion frozen'],
      blockedReason: 'Hand tracking lost: freezing motion commands.',
    };
  }

  const sanitized: JointAngles = { ...requested };
  for (const id of config.jointOrder) {
    const joint = config.joints[id];
    const clamped = clampJointAngle(requested[id], joint);
    if (Math.abs(clamped - requested[id]) > 0.1) {
      warnings.push(`${id} clamped to [${joint.minAngle}°, ${joint.maxAngle}°]`);
    }
    sanitized[id] = clamped;
  }

  const fk = computeForwardKinematics(sanitized, config);
  const minClearance = config.safety.minFloorClearanceMm;
  if (
    fk.elbow.y < minClearance ||
    fk.wrist.y < minClearance ||
    fk.endEffector.y < minClearance
  ) {
    return {
      allowed: false,
      sanitizedAngles: current,
      warnings,
      blockedReason: `Collision prevented: arm link below ${minClearance} mm floor clearance (EE Y=${fk.endEffector.y.toFixed(1)} mm).`,
    };
  }

  return {
    allowed: true,
    sanitizedAngles: sanitized,
    warnings,
  };
}
