import {
  DEFAULT_JOINT_ANGLES,
  JointAngles,
  JointId,
  RobotConfig,
} from '../config/robotConfig';
import { stepMotionInterpolation } from './motionPlanner';
import { SafetyState, validateMotionCommand } from './safetyController';

export interface JointSyncStatus {
  simulated: JointAngles;
  target: JointAngles;
  confirmedHardware: JointAngles;
  pendingJoints: Record<JointId, boolean>;
  isMoving: boolean;
}

export class JointController {
  private simulated: JointAngles = { ...DEFAULT_JOINT_ANGLES };
  private target: JointAngles = { ...DEFAULT_JOINT_ANGLES };
  private confirmedHardware: JointAngles = { ...DEFAULT_JOINT_ANGLES };
  private pendingJoints: Record<JointId, boolean> = {
    J1: false,
    J2: false,
    J3: false,
    J4: false,
    J5: false,
  };
  private lastSentToHardware: JointAngles = { ...DEFAULT_JOINT_ANGLES };

  public getStatus(): JointSyncStatus {
    return {
      simulated: { ...this.simulated },
      target: { ...this.target },
      confirmedHardware: { ...this.confirmedHardware },
      pendingJoints: { ...this.pendingJoints },
      isMoving:
        Math.abs(this.simulated.J1 - this.target.J1) > 0.2 ||
        Math.abs(this.simulated.J2 - this.target.J2) > 0.2 ||
        Math.abs(this.simulated.J3 - this.target.J3) > 0.2 ||
        Math.abs(this.simulated.J4 - this.target.J4) > 0.2 ||
        Math.abs(this.simulated.J5 - this.target.J5) > 0.2,
    };
  }

  public setTarget(
    requested: JointAngles,
    config: RobotConfig,
    safety: SafetyState,
    source: 'manual' | 'gesture' | 'ik' | 'system'
  ) {
    const check = validateMotionCommand(
      requested,
      this.target,
      config,
      safety,
      source
    );
    if (!check.allowed) {
      return check;
    }
    this.target = { ...check.sanitizedAngles };
    return check;
  }

  public resetAll(config: RobotConfig) {
    this.target = {
      J1: config.joints.J1.initialAngle,
      J2: config.joints.J2.initialAngle,
      J3: config.joints.J3.initialAngle,
      J4: config.joints.J4.initialAngle,
      J5: config.joints.J5.initialAngle,
    };
  }

  public freezeAtCurrent() {
    this.target = { ...this.simulated };
  }

  public step(dtSec: number, config: RobotConfig): {
    simulated: JointAngles;
    changedForHardware: Array<{ id: JointId; angle: number }>;
  } {
    const { next } = stepMotionInterpolation(
      this.simulated,
      this.target,
      dtSec,
      config
    );
    this.simulated = next;

    const changedForHardware: Array<{ id: JointId; angle: number }> = [];
    for (const id of config.jointOrder) {
      const rounded = Math.round(this.simulated[id]);
      if (Math.abs(rounded - this.lastSentToHardware[id]) >= 1) {
        this.lastSentToHardware[id] = rounded;
        this.pendingJoints[id] = true;
        changedForHardware.push({ id, angle: rounded });
      }
    }

    return {
      simulated: { ...this.simulated },
      changedForHardware,
    };
  }

  public markHardwareAck(id: JointId, angle: number) {
    this.confirmedHardware[id] = angle;
    this.pendingJoints[id] = false;
  }

  public clearPending() {
    this.pendingJoints = {
      J1: false,
      J2: false,
      J3: false,
      J4: false,
      J5: false,
    };
  }
}
