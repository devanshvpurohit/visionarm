import React from 'react';
import {
  JointAngles,
  RobotConfig,
  servoToKinematicRad,
} from '../config/robotConfig';

interface RobotArmProps {
  angles: JointAngles;
  config: RobotConfig;
  showPivots?: boolean;
}

const MM = 0.01; // 100 mm = 1.0 Three.js unit

const JointPivotMarker: React.FC<{ visible: boolean; color?: string }> = ({
  visible,
  color = '#00e5ff',
}) => {
  if (!visible) return null;
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[0.14, 0.012, 12, 32]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={1.4}
          roughness={0.2}
          metalness={0.8}
        />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.015, 0.015, 0.36, 12]} />
        <meshStandardMaterial
          color="#ff7a18"
          emissive="#ff7a18"
          emissiveIntensity={0.9}
        />
      </mesh>
    </group>
  );
};

export const RobotArm: React.FC<RobotArmProps> = ({
  angles,
  config,
  showPivots = true,
}) => {
  const { links, joints } = config;

  const theta1 = servoToKinematicRad(angles.J1, joints.J1);
  const theta2 = servoToKinematicRad(angles.J2, joints.J2);
  const theta3 = servoToKinematicRad(angles.J3, joints.J3);
  const theta4 = servoToKinematicRad(angles.J4, joints.J4);

  const baseH = links.baseHeight * MM;
  const shoulderOff = links.shoulderOffset * MM;
  const upperL = links.upperArm * MM;
  const foreL = links.forearm * MM;
  const wristL = links.wristToGripper * MM;

  // Gripper finger spread: J5 = 0 deg (closed) -> 0.025, J5 = 90 deg (open) -> 0.14
  const gripNorm = Math.max(0, Math.min(1, angles.J5 / Math.max(1, joints.J5.maxAngle)));
  const fingerOffset = 0.028 + gripNorm * 0.11;

  return (
    <group name="visionarm-root">
      {/* Stationary Base Pedestal */}
      <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.58, 0.65, 0.12, 40]} />
        <meshStandardMaterial color="#181f2a" metalness={0.85} roughness={0.35} />
      </mesh>

      {/* Base Accent Ring */}
      <mesh position={[0, 0.125, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.52, 0.012, 12, 48]} />
        <meshStandardMaterial
          color="#00e5ff"
          emissive="#00e5ff"
          emissiveIntensity={0.8}
        />
      </mesh>

      {/* J1: Rotating Turret Base */}
      <group rotation={[0, theta1, 0]}>
        <mesh position={[0, baseH * 0.5, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.38, 0.46, baseH - 0.1, 32]} />
          <meshStandardMaterial color="#252f3f" metalness={0.82} roughness={0.28} />
        </mesh>

        {/* Shoulder Yoke Brackets */}
        <mesh position={[-0.18, baseH - 0.08, 0]} castShadow>
          <boxGeometry args={[0.08, 0.28, 0.24]} />
          <meshStandardMaterial color="#323f54" metalness={0.85} roughness={0.25} />
        </mesh>
        <mesh position={[0.18, baseH - 0.08, 0]} castShadow>
          <boxGeometry args={[0.08, 0.28, 0.24]} />
          <meshStandardMaterial color="#323f54" metalness={0.85} roughness={0.25} />
        </mesh>

        {/* Base Pivot Marker */}
        {showPivots && (
          <mesh position={[0, 0.14, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.42, 0.01, 10, 36]} />
            <meshStandardMaterial
              color="#00e5ff"
              emissive="#00e5ff"
              emissiveIntensity={1.1}
            />
          </mesh>
        )}

        {/* J2: Shoulder Assembly */}
        <group position={[0, baseH, shoulderOff]} rotation={[theta2, 0, 0]}>
          <JointPivotMarker visible={showPivots} color="#00e5ff" />

          {/* Shoulder Servo Cylinder */}
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.13, 0.13, 0.34, 24]} />
            <meshStandardMaterial color="#141a24" metalness={0.9} roughness={0.25} />
          </mesh>

          {/* Upper Arm Dual Spars */}
          <mesh position={[-0.085, upperL * 0.5, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.06, upperL, 0.16]} />
            <meshStandardMaterial color="#4a586e" metalness={0.88} roughness={0.22} />
          </mesh>
          <mesh position={[0.085, upperL * 0.5, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.06, upperL, 0.16]} />
            <meshStandardMaterial color="#4a586e" metalness={0.88} roughness={0.22} />
          </mesh>

          {/* Upper Arm Orange Industrial Accent */}
          <mesh position={[0, upperL * 0.5, 0.085]} castShadow>
            <boxGeometry args={[0.11, upperL * 0.65, 0.025]} />
            <meshStandardMaterial
              color="#ff7a18"
              metalness={0.6}
              roughness={0.35}
            />
          </mesh>

          {/* J3: Elbow Assembly */}
          <group position={[0, upperL, 0]} rotation={[theta3, 0, 0]}>
            <JointPivotMarker visible={showPivots} color="#00e5ff" />

            {/* Elbow Housing */}
            <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.11, 0.11, 0.28, 24]} />
              <meshStandardMaterial color="#1b2330" metalness={0.9} roughness={0.24} />
            </mesh>

            {/* Forearm Link */}
            <mesh position={[0, foreL * 0.5, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.13, foreL, 0.13]} />
              <meshStandardMaterial color="#5b6b84" metalness={0.86} roughness={0.24} />
            </mesh>
            <mesh position={[0, foreL * 0.5, -0.072]} castShadow>
              <boxGeometry args={[0.06, foreL * 0.72, 0.02]} />
              <meshStandardMaterial
                color="#00e5ff"
                emissive="#00e5ff"
                emissiveIntensity={0.45}
                metalness={0.7}
                roughness={0.25}
              />
            </mesh>

            {/* J4: Wrist Assembly */}
            <group position={[0, foreL, 0]} rotation={[theta4, 0, 0]}>
              <JointPivotMarker visible={showPivots} color="#ff7a18" />

              {/* Wrist Servo Hub */}
              <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[0.085, 0.085, 0.22, 20]} />
                <meshStandardMaterial color="#161d27" metalness={0.9} roughness={0.25} />
              </mesh>

              {/* Wrist Neck */}
              <mesh position={[0, wristL * 0.35, 0]} castShadow>
                <cylinderGeometry args={[0.065, 0.08, wristL * 0.55, 20]} />
                <meshStandardMaterial color="#38465b" metalness={0.85} roughness={0.28} />
              </mesh>

              {/* Gripper Palm Base */}
              <mesh position={[0, wristL * 0.65, 0]} castShadow>
                <boxGeometry args={[0.28, 0.07, 0.12]} />
                <meshStandardMaterial color="#202938" metalness={0.88} roughness={0.26} />
              </mesh>

              {/* J5: Left Movable Finger */}
              <group position={[-fingerOffset, wristL * 0.72, 0]}>
                <mesh position={[0, wristL * 0.18, 0]} castShadow>
                  <boxGeometry args={[0.035, wristL * 0.36, 0.08]} />
                  <meshStandardMaterial color="#8fa3bf" metalness={0.9} roughness={0.2} />
                </mesh>
                <mesh position={[0.01, wristL * 0.36, 0]} castShadow>
                  <boxGeometry args={[0.025, 0.06, 0.07]} />
                  <meshStandardMaterial color="#ff7a18" metalness={0.5} roughness={0.4} />
                </mesh>
              </group>

              {/* J5: Right Movable Finger */}
              <group position={[fingerOffset, wristL * 0.72, 0]}>
                <mesh position={[0, wristL * 0.18, 0]} castShadow>
                  <boxGeometry args={[0.035, wristL * 0.36, 0.08]} />
                  <meshStandardMaterial color="#8fa3bf" metalness={0.9} roughness={0.2} />
                </mesh>
                <mesh position={[-0.01, wristL * 0.36, 0]} castShadow>
                  <boxGeometry args={[0.025, 0.06, 0.07]} />
                  <meshStandardMaterial color="#ff7a18" metalness={0.5} roughness={0.4} />
                </mesh>
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
};
