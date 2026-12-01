import React, { Suspense, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Grid, OrbitControls, ContactShadows } from '@react-three/drei';
import { RotateCcw, Crosshair, Eye, EyeOff } from 'lucide-react';
import { JointAngles, RobotConfig } from '../config/robotConfig';
import { RobotArm } from './RobotArm';
import { Vec3Mm } from '../robotics/forwardKinematics';

interface RobotSceneProps {
  angles: JointAngles;
  config: RobotConfig;
  endEffector: Vec3Mm;
  ikTarget?: Vec3Mm | null;
  ikReachable?: boolean;
  onResetZero: () => void;
}

const MM = 0.01;

export const RobotScene: React.FC<RobotSceneProps> = ({
  angles,
  config,
  endEffector,
  ikTarget,
  ikReachable = true,
  onResetZero,
}) => {
  const [showPivots, setShowPivots] = useState(true);
  const [showWorkspace, setShowWorkspace] = useState(true);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl border border-cyan-500/25 bg-[#0b1628] shadow-[0_12px_36px_rgba(3,12,28,0.45)]">
      <Canvas
        shadows
        camera={{ position: [4.2, 3.2, 4.6], fov: 42, near: 0.1, far: 100 }}
        gl={{ antialias: true }}
      >
        <color attach="background" args={['#0b1628']} />
        <fog attach="fog" args={['#0b1628', 12, 30]} />

        {/* Bright Studio Robotics Lighting */}
        <ambientLight intensity={0.85} color="#cfe4ff" />
        <hemisphereLight args={['#d8ecff', '#1e293b', 0.75]} />
        <directionalLight
          position={[5, 9, 6]}
          intensity={2.2}
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-camera-near={1}
          shadow-camera-far={22}
          shadow-camera-left={-5}
          shadow-camera-right={5}
          shadow-camera-top={5}
          shadow-camera-bottom={-5}
        />
        <pointLight position={[-4, 4, -3]} intensity={1.3} color="#38bdf8" />
        <pointLight position={[3.5, 2.5, -3.5]} intensity={0.95} color="#34d399" />

        {/* Floor & Grid */}
        <Grid
          position={[0, 0, 0]}
          args={[14, 14]}
          cellSize={0.5}
          cellThickness={0.7}
          cellColor="#233754"
          sectionSize={2}
          sectionThickness={1.2}
          sectionColor="#22d3ee"
          fadeDistance={18}
          fadeStrength={1.1}
        />
        <ContactShadows
          position={[0, 0.002, 0]}
          opacity={0.55}
          scale={10}
          blur={2}
          far={5}
        />

        {/* XYZ Coordinate Axes */}
        <axesHelper args={[1.4]} />

        {/* Workspace Boundary Ring */}
        {showWorkspace && (
          <group position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <mesh>
              <ringGeometry
                args={[
                  config.workspace.maxRadius * MM - 0.02,
                  config.workspace.maxRadius * MM,
                  64,
                ]}
              />
              <meshBasicMaterial color="#00e5ff" transparent opacity={0.22} />
            </mesh>
            <mesh>
              <ringGeometry
                args={[
                  config.workspace.minRadius * MM,
                  config.workspace.minRadius * MM + 0.02,
                  48,
                ]}
              />
              <meshBasicMaterial color="#ff7a18" transparent opacity={0.3} />
            </mesh>
          </group>
        )}

        {/* 5-Axis Robotic Arm (3D-Printed STL Assembly) */}
        <Suspense fallback={null}>
          <RobotArm angles={angles} config={config} showPivots={showPivots} />
        </Suspense>

        {/* IK Target Marker */}
        {ikTarget && (
          <group position={[ikTarget.x * MM, ikTarget.y * MM, ikTarget.z * MM]}>
            <mesh>
              <sphereGeometry args={[0.09, 20, 20]} />
              <meshStandardMaterial
                color={ikReachable ? '#00e5ff' : '#ef4444'}
                emissive={ikReachable ? '#00e5ff' : '#ef4444'}
                emissiveIntensity={1.4}
                transparent
                opacity={0.85}
              />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.16, 0.01, 10, 32]} />
              <meshBasicMaterial
                color={ikReachable ? '#00e5ff' : '#ef4444'}
              />
            </mesh>
          </group>
        )}

        <OrbitControls
          enableDamping
          dampingFactor={0.07}
          minDistance={2.0}
          maxDistance={12.0}
          maxPolarAngle={Math.PI / 2 - 0.03}
          target={[0, 1.5, 0]}
        />
      </Canvas>

      {/* Top-left Telemetry Overlay */}
      <div className="pointer-events-none absolute left-3 top-3 flex flex-col gap-1.5">
        <div className="rounded-lg border border-slate-700/70 bg-slate-950/80 px-3 py-1.5 backdrop-blur-md">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-widest text-cyan-400">
            <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
            3D Digital Twin · {config.name}
          </div>
          <div className="mt-1 font-mono text-xs text-slate-300">
            EE: X{' '}
            <span className="text-cyan-300">{endEffector.x.toFixed(1)}</span> · Y{' '}
            <span className="text-cyan-300">{endEffector.y.toFixed(1)}</span> · Z{' '}
            <span className="text-cyan-300">{endEffector.z.toFixed(1)}</span> mm
          </div>
        </div>
      </div>

      {/* Top-right Viewport Controls */}
      <div className="absolute right-3 top-3 flex items-center gap-1.5">
        <button
          onClick={() => setShowPivots((p) => !p)}
          className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950/80 px-2.5 py-1.5 text-xs font-medium text-slate-300 backdrop-blur-md transition hover:border-cyan-500/60 hover:text-cyan-300"
          title="Toggle joint pivot indicators"
        >
          {showPivots ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          Pivots
        </button>
        <button
          onClick={() => setShowWorkspace((w) => !w)}
          className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-950/80 px-2.5 py-1.5 text-xs font-medium text-slate-300 backdrop-blur-md transition hover:border-cyan-500/60 hover:text-cyan-300"
          title="Toggle workspace boundary rings"
        >
          <Crosshair className="h-3.5 w-3.5" />
          Workspace
        </button>
        <button
          onClick={onResetZero}
          className="flex items-center gap-1.5 rounded-lg border border-orange-500/50 bg-orange-500/15 px-2.5 py-1.5 text-xs font-semibold text-orange-300 backdrop-blur-md transition hover:bg-orange-500/25"
          title="Reset all joints to 0°"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Zero All (0°)
        </button>
      </div>

      {/* Bottom-left Axis Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-3 rounded-md border border-slate-800/80 bg-slate-950/75 px-2.5 py-1 font-mono text-[10px] text-slate-400 backdrop-blur-sm">
        <span>
          <span className="text-red-400">■</span> X
        </span>
        <span>
          <span className="text-emerald-400">■</span> Y (Up)
        </span>
        <span>
          <span className="text-blue-400">■</span> Z (Fwd)
        </span>
        <span className="text-slate-500">Drag: Orbit · Scroll: Zoom · Right-Drag: Pan</span>
      </div>
    </div>
  );
};
