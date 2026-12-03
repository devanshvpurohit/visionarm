import React, { useMemo } from 'react';
import { useLoader } from '@react-three/fiber';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import * as THREE from 'three';
import { JointAngles, RobotConfig } from '../config/robotConfig';

interface RobotArmProps {
  angles: JointAngles;
  config: RobotConfig;
  showPivots?: boolean;
}

const MM = 0.01; // 100 mm = 1.0 Three.js unit

const STL_PATHS = [
  '/models/stl/mb1.stl',
  '/models/stl/mb1r.stl',
  '/models/stl/mb2.stl',
  '/models/stl/mb3.stl',
  '/models/stl/mb4.stl',
  '/models/stl/b1.stl',
  '/models/stl/b2.stl',
  '/models/stl/m1.stl',
  '/models/stl/m2.stl',
  '/models/stl/f1.stl',
  '/models/stl/f2.stl',
  '/models/stl/f2c.stl',
  '/models/stl/g1.stl',
  '/models/stl/g2.stl',
  '/models/stl/g3.stl',
  '/models/stl/g4.stl',
] as const;

const JointPivotMarker: React.FC<{ visible: boolean; color?: string }> = ({
  visible,
  color = '#22d3ee',
}) => {
  if (!visible) return null;
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[0.16, 0.01, 10, 32]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={1.4}
          roughness={0.2}
          metalness={0.8}
        />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.014, 0.014, 0.44, 12]} />
        <meshStandardMaterial
          color="#fb923c"
          emissive="#fb923c"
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
  const geometries = useLoader(STLLoader, [...STL_PATHS]) as THREE.BufferGeometry[];

  const [
    mb1,
    mb1r,
    mb2,
    mb3,
    mb4,
    b1,
    b2,
    m1,
    m2,
    f1,
    f2,
    f2c,
    g1,
    g2,
    g3,
    g4,
  ] = geometries;

  const materials = useMemo(() => {
    return {
      darkPrint: new THREE.MeshStandardMaterial({
        color: '#222b38',
        metalness: 0.35,
        roughness: 0.52,
      }),
      slatePrint: new THREE.MeshStandardMaterial({
        color: '#344256',
        metalness: 0.42,
        roughness: 0.44,
      }),
      accentCyan: new THREE.MeshStandardMaterial({
        color: '#1e3a4c',
        emissive: '#0891b2',
        emissiveIntensity: 0.25,
        metalness: 0.55,
        roughness: 0.35,
      }),
      accentOrange: new THREE.MeshStandardMaterial({
        color: '#f97316',
        metalness: 0.45,
        roughness: 0.38,
      }),
      gripperJaw: new THREE.MeshStandardMaterial({
        color: '#94a3b8',
        metalness: 0.72,
        roughness: 0.28,
      }),
    };
  }, []);

  // Servo angles -> relative radians from CAD 0° assembly pose
  // J1: +Y rotates base CCW; J2: -X lifts upper arm UP; J3: 180->0 unfolds forearm UP; J4: +X pitches wrist UP
  const j1Rad = (angles.J1 * Math.PI) / 180;
  const j2Rad = (-angles.J2 * Math.PI) / 180;
  const j3Rad = ((180 - angles.J3) * Math.PI) / 180;
  const j4Rad = (angles.J4 * Math.PI) / 180;

  const gripNorm = Math.max(
    0,
    Math.min(1, angles.J5 / Math.max(1, config.joints.J5.maxAngle))
  );
  const jawSlide = gripNorm * 0.14;

  // CAD assembly offsets (mm) -> Three.js rotated frame (rotation.y = -PI/2 maps CAD +X -> +Z, CAD +Z -> -X)
  return (
    <group name="compact-robot-arm-stl">
      {/* Stationary Base Assembly (floor at Y = 0, J1 axis at X=0, Z=0) */}
      <group rotation={[0, -Math.PI / 2, 0]} scale={[MM, MM, MM]}>
        <group position={[190, 76, 182.5]}>
          <mesh geometry={mb1} material={materials.darkPrint} castShadow receiveShadow />
          <mesh geometry={mb1r} material={materials.accentCyan} castShadow receiveShadow />
          <mesh geometry={mb2} material={materials.slatePrint} castShadow receiveShadow />
          <mesh geometry={mb3} material={materials.slatePrint} castShadow receiveShadow />
          <mesh geometry={mb4} material={materials.darkPrint} castShadow receiveShadow />
        </group>
      </group>

      {/* J1: Rotating Base Turret */}
      <group rotation={[0, j1Rad, 0]}>
        <group rotation={[0, -Math.PI / 2, 0]} scale={[MM, MM, MM]}>
          <group position={[190, 76, 182.5]}>
            <mesh geometry={b1} material={materials.slatePrint} castShadow receiveShadow />
            <mesh geometry={b2} material={materials.slatePrint} castShadow receiveShadow />
          </group>
        </group>

        {showPivots && (
          <mesh position={[0, 0.45, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.38, 0.01, 10, 36]} />
            <meshStandardMaterial
              color="#22d3ee"
              emissive="#22d3ee"
              emissiveIntensity={1.1}
            />
          </mesh>
        )}

        {/* J2: Shoulder Pivot (at CAD Y=0 -> Three Y=76mm) */}
        <group position={[0, 76 * MM, 0]} rotation={[j2Rad, 0, 0]}>
          <JointPivotMarker visible={showPivots} color="#22d3ee" />

          <group rotation={[0, -Math.PI / 2, 0]} scale={[MM, MM, MM]}>
            <group position={[190, 0, 182.5]}>
              <mesh geometry={m1} material={materials.slatePrint} castShadow receiveShadow />
              <mesh geometry={m2} material={materials.slatePrint} castShadow receiveShadow />
            </group>
          </group>

          {/* J3: Elbow Pivot (90mm forward along upper arm) */}
          <group position={[0, 0, 90 * MM]} rotation={[j3Rad, 0, 0]}>
            <JointPivotMarker visible={showPivots} color="#22d3ee" />

            <group rotation={[0, -Math.PI / 2, 0]} scale={[MM, MM, MM]}>
              <group position={[100, 0, 182.5]}>
                <mesh geometry={f1} material={materials.darkPrint} castShadow receiveShadow />
                <mesh geometry={f2} material={materials.darkPrint} castShadow receiveShadow />
                <mesh geometry={f2c} material={materials.accentOrange} castShadow receiveShadow />
              </group>
            </group>

            {/* J4: Wrist Pivot */}
            <group position={[-1.5 * MM, 35.6 * MM, -82 * MM]} rotation={[j4Rad, 0, 0]}>
              <JointPivotMarker visible={showPivots} color="#fb923c" />

              <group rotation={[0, -Math.PI / 2, 0]} scale={[MM, MM, MM]}>
                <group position={[182, -35.6, 181]}>
                  <mesh geometry={g1} material={materials.slatePrint} castShadow receiveShadow />
                  <mesh geometry={g2} material={materials.accentCyan} castShadow receiveShadow />
                </group>
              </group>

              {/* J5: Left & Right Gripper Jaws */}
              <group position={[-jawSlide, 0, 0]}>
                <group rotation={[0, -Math.PI / 2, 0]} scale={[MM, MM, MM]}>
                  <group position={[182, -35.6, 181]}>
                    <mesh geometry={g3} material={materials.gripperJaw} castShadow />
                  </group>
                </group>
              </group>

              <group position={[jawSlide, 0, 0]}>
                <group rotation={[0, -Math.PI / 2, 0]} scale={[MM, MM, MM]}>
                  <group position={[182, -35.6, 181]}>
                    <mesh geometry={g4} material={materials.gripperJaw} castShadow />
                  </group>
                </group>
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
};
