import { useMemo, useRef } from 'react';
import { safeEvents } from './safeEvents';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';

function Rings() {
  const g = useRef<THREE.Group>(null);
  useFrame((s, dt) => {
    if (!g.current) return;
    g.current.rotation.y += dt * 0.25;
    const tx = s.pointer.y * 0.45, tz = -s.pointer.x * 0.3;
    g.current.rotation.x += (tx - g.current.rotation.x) * Math.min(1, dt * 3);
    g.current.rotation.z += (tz - g.current.rotation.z) * Math.min(1, dt * 3);
  });
  return (
    <group ref={g} scale={1.05}>
      <mesh position={[-0.55, 0, 0]}>
        <torusGeometry args={[1, 0.13, 40, 120]} />
        <meshStandardMaterial color="#C9A15B" metalness={0.95} roughness={0.22} envMapIntensity={1.4} />
      </mesh>
      <mesh position={[0.55, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1, 0.13, 40, 120]} />
        <meshStandardMaterial color="#B5584A" metalness={0.7} roughness={0.3} envMapIntensity={1.2} />
      </mesh>
    </group>
  );
}

function Petals({ count = 70 }: { count?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const data = useMemo(() => Array.from({ length: count }, () => ({ x: (Math.random() - 0.5) * 7, y: (Math.random() - 0.5) * 5, z: (Math.random() - 0.5) * 3 - 0.5, s: 0.05 + Math.random() * 0.06, v: 0.08 + Math.random() * 0.14, ph: Math.random() * 6.28, r: Math.random() * 6.28 })), [count]);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useFrame((s, dt) => {
    const m = ref.current; if (!m) return; const t = s.clock.elapsedTime;
    data.forEach((p, i) => {
      p.y -= p.v * dt; if (p.y < -2.6) p.y = 2.6;
      dummy.position.set(p.x + Math.sin(t * 0.5 + p.ph) * 0.3, p.y, p.z);
      dummy.rotation.set(t * 0.6 + p.r, t * 0.4 + p.ph, p.r); dummy.scale.set(p.s, p.s * 1.5, p.s); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]}>
      <circleGeometry args={[1, 8]} />
      <meshBasicMaterial color="#E8A33C" side={THREE.DoubleSide} transparent opacity={0.8} />
    </instancedMesh>
  );
}

export default function Hero3D() {
  return (
    <Canvas events={safeEvents} dpr={[1, 1.5]} camera={{ position: [0, 0, 5.2], fov: 42 }} gl={{ alpha: true, antialias: true, powerPreference: 'low-power' }} style={{ background: 'transparent' }}>
      <ambientLight intensity={0.6} />
      <directionalLight position={[3, 4, 5]} intensity={1.4} />
      <Environment resolution={64}>
        <Lightformer form="rect" intensity={3} position={[0, 4, 3]} scale={[8, 3, 1]} />
        <Lightformer form="rect" intensity={1.5} position={[-5, 0, 2]} scale={[2, 6, 1]} />
        <Lightformer form="rect" intensity={1.5} position={[5, -1, 2]} scale={[2, 6, 1]} />
      </Environment>
      <Rings />
      <Petals />
    </Canvas>
  );
}
