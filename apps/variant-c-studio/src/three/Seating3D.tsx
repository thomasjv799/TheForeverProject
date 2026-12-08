import { useMemo, useState } from 'react';
import { safeEvents } from './safeEvents';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Html, Environment, Lightformer } from '@react-three/drei';
import { tables, TABLE_CAP } from '../data/extra';

export interface SeatProps { fill: Record<string, number>; selected: string | null; onSelect: (id: string) => void; highlight?: string | null }

function Table({ t, heads, selected, onSelect, hot }: { t: typeof tables[number]; heads: number; selected: boolean; onSelect: () => void; hot: boolean }) {
  const [hover, setHover] = useState(false);
  const ratio = heads / TABLE_CAP;
  const color = heads === 0 ? '#E7DFD0' : ratio >= 1 ? '#B5584A' : '#7A8B6F';
  const chairs = useMemo(() => Array.from({ length: TABLE_CAP }, (_, i) => { const a = (i / TABLE_CAP) * Math.PI * 2; return { x: Math.cos(a) * 1.28, z: Math.sin(a) * 1.28, on: i < heads }; }), [heads]);
  const lit = hover || selected || hot;
  return (
    <group position={[t.x, 0, t.z]} onPointerOver={e => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer'; }} onPointerOut={() => { setHover(false); document.body.style.cursor = ''; }} onClick={e => { e.stopPropagation(); onSelect(); }}>
      <mesh position={[0, 0.38, 0]}><cylinderGeometry args={[1, 1, 0.08, 36]} /><meshStandardMaterial color={color} emissive={lit ? '#C9A15B' : '#000000'} emissiveIntensity={lit ? 0.45 : 0} roughness={0.6} /></mesh>
      <mesh position={[0, 0.2, 0]}><cylinderGeometry args={[0.1, 0.1, 0.36, 12]} /><meshStandardMaterial color="#6B5F52" /></mesh>
      {chairs.map((c, i) => <mesh key={i} position={[c.x, 0.2, c.z]}><boxGeometry args={[0.28, 0.4, 0.28]} /><meshStandardMaterial color={c.on ? '#2F6F73' : '#CFC6B6'} /></mesh>)}
      {selected && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}><ringGeometry args={[1.7, 1.85, 48]} /><meshBasicMaterial color="#C9A15B" /></mesh>}
      <Html center position={[0, 0.95, 0]} style={{ pointerEvents: 'none' }} zIndexRange={[5, 0]}><div style={{ fontSize: 11, fontWeight: 600, background: 'rgba(255,255,255,.92)', color: '#1F1D1A', padding: '1px 7px', borderRadius: 8, whiteSpace: 'nowrap', border: '1px solid #E8E1D5' }}>{t.n} · {heads}/{TABLE_CAP}</div></Html>
    </group>
  );
}

export default function Seating3D({ fill, selected, onSelect, highlight }: SeatProps) {
  return (
    <Canvas events={safeEvents} dpr={[1, 1.5]} camera={{ position: [0, 9, 10], fov: 45 }} gl={{ powerPreference: 'low-power' }} onPointerMissed={() => undefined}>
      <ambientLight intensity={0.7} />
      <directionalLight position={[5, 10, 6]} intensity={1.1} />
      <Environment resolution={32}><Lightformer form="rect" intensity={2} position={[0, 5, 3]} scale={[10, 4, 1]} /></Environment>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0.4]}><planeGeometry args={[18, 14]} /><meshStandardMaterial color="#8FA382" roughness={1} /></mesh>
      <mesh position={[0, 0.25, -5.3]}><boxGeometry args={[7, 0.5, 1.8]} /><meshStandardMaterial color="#7B4B7A" /></mesh>
      <Html center position={[0, 0.9, -5.3]} style={{ pointerEvents: 'none' }}><div style={{ fontSize: 11, color: '#fff', fontWeight: 600, letterSpacing: '.08em' }}>STAGE</div></Html>
      <mesh position={[0, 0.02, -2.9]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[5, 1.6]} /><meshStandardMaterial color="#D9C79C" /></mesh>
      {tables.map(t => <Table key={t.id} t={t} heads={fill[t.id] ?? 0} selected={selected === t.id} hot={highlight === t.id} onSelect={() => onSelect(t.id)} />)}
      <OrbitControls enablePan={false} minDistance={6} maxDistance={18} maxPolarAngle={Math.PI / 2.15} target={[0, 0, -0.5]} enableDamping />
    </Canvas>
  );
}
