import { useMemo, useState } from 'react';
import { safeEvents } from './safeEvents';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Html, Environment, Lightformer } from '@react-three/drei';
import { tables, TABLE_CAP, hall } from '../data/extra';

export interface SeatProps { fill: Record<string, number>; selected: string | null; onSelect: (id: string) => void; highlight?: string | null }

function Table({ t, heads, selected, onSelect, hot }: { t: typeof tables[number]; heads: number; selected: boolean; onSelect: () => void; hot: boolean }) {
  const [hover, setHover] = useState(false);
  const ratio = heads / TABLE_CAP;
  const color = heads === 0 ? '#FFFFFF' : ratio >= 1 ? '#B08D57' : '#DDE5D6';
  const chairs = useMemo(() => Array.from({ length: TABLE_CAP }, (_, i) => { const a = (i / TABLE_CAP) * Math.PI * 2; return { x: Math.cos(a) * 1.28, z: Math.sin(a) * 1.28, on: i < heads }; }), [heads]);
  const lit = hover || selected || hot;
  return (
    <group position={[t.x, 0, t.z]} onPointerOver={e => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer'; }} onPointerOut={() => { setHover(false); document.body.style.cursor = ''; }} onClick={e => { e.stopPropagation(); onSelect(); }}>
      <mesh position={[0, 0.38, 0]}><cylinderGeometry args={[1, 1, 0.08, 36]} /><meshStandardMaterial color={color} emissive={lit ? '#C9A15B' : '#000000'} emissiveIntensity={lit ? 0.45 : 0} roughness={0.6} /></mesh>
      <mesh position={[0, 0.2, 0]}><cylinderGeometry args={[0.1, 0.1, 0.36, 12]} /><meshStandardMaterial color="#6B5F52" /></mesh>
      {chairs.map((c, i) => <mesh key={i} position={[c.x, 0.2, c.z]}><boxGeometry args={[0.28, 0.4, 0.28]} /><meshStandardMaterial color={c.on ? '#7A8B6F' : '#E4DCCB'} /></mesh>)}
      {selected && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}><ringGeometry args={[1.7, 1.85, 48]} /><meshBasicMaterial color="#C9A15B" /></mesh>}
      <Html center position={[0, 0.95, 0]} style={{ pointerEvents: 'none' }} zIndexRange={[5, 0]}><div style={{ fontSize: 11, fontWeight: 600, background: 'rgba(255,255,255,.92)', color: '#1F1D1A', padding: '1px 7px', borderRadius: 8, whiteSpace: 'nowrap', border: '1px solid #E8E1D5' }}>{t.n} · {heads}/{TABLE_CAP}</div></Html>
    </group>
  );
}

function HeadTable() {
  const { head } = hall;
  return (
    <group position={[head.x, 0, head.z]}>
      <mesh position={[0, 0.38, 0]}><boxGeometry args={[head.w, 0.08, head.d]} /><meshStandardMaterial color="#FFFFFF" roughness={0.5} /></mesh>
      <mesh position={[0, 0.2, 0]}><boxGeometry args={[head.w - 0.4, 0.34, head.d - 0.3]} /><meshStandardMaterial color="#B08D57" roughness={0.6} /></mesh>
      {[-2, -0.8, 0.8, 2].map(x => <mesh key={x} position={[x, 0.2, 0.85]}><boxGeometry args={[0.34, 0.4, 0.3]} /><meshStandardMaterial color="#F3E6C8" /></mesh>)}
      <Html center position={[0, 0.95, 0]} style={{ pointerEvents: 'none' }}><div style={{ fontSize: 11, fontWeight: 600, background: 'rgba(255,255,255,.92)', color: '#1F1D1A', padding: '1px 7px', borderRadius: 8, whiteSpace: 'nowrap', border: '1px solid #E8E1D5' }}>Head table</div></Html>
    </group>
  );
}
function CakeTable() {
  const { cake } = hall;
  return (
    <group position={[cake.x, 0, cake.z]}>
      <mesh position={[0, 0.3, 0]}><cylinderGeometry args={[0.8, 0.8, 0.06, 28]} /><meshStandardMaterial color="#B08D57" /></mesh>
      <mesh position={[0, 0.15, 0]}><cylinderGeometry args={[0.1, 0.1, 0.3, 10]} /><meshStandardMaterial color="#6B5F52" /></mesh>
      {[[0.5, 0.34], [0.36, 0.62], [0.22, 0.86]].map(([r, y]) => <mesh key={y} position={[0, y, 0]}><cylinderGeometry args={[r, r, 0.26, 28]} /><meshStandardMaterial color="#FBF8F3" roughness={0.8} /></mesh>)}
      <mesh position={[0, 1.08, 0]}><sphereGeometry args={[0.07, 12, 12]} /><meshStandardMaterial color="#B08D57" emissive="#B08D57" emissiveIntensity={0.4} /></mesh>
      <Html center position={[0, 1.5, 0]} style={{ pointerEvents: 'none' }}><div style={{ fontSize: 11, fontWeight: 600, background: 'rgba(255,255,255,.92)', color: '#1F1D1A', padding: '1px 7px', borderRadius: 8, whiteSpace: 'nowrap', border: '1px solid #E8E1D5' }}>Cake</div></Html>
    </group>
  );
}

export default function Seating3D({ fill, selected, onSelect, highlight }: SeatProps) {
  const { stage } = hall;
  return (
    <Canvas events={safeEvents} dpr={[1, 1.5]} camera={{ position: [0, 9.5, 10.5], fov: 45 }} gl={{ powerPreference: 'low-power' }} onPointerMissed={() => undefined}>
      <ambientLight intensity={0.75} />
      <directionalLight position={[5, 10, 6]} intensity={1.1} />
      <Environment resolution={32}><Lightformer form="rect" intensity={2} position={[0, 5, 3]} scale={[10, 4, 1]} /></Environment>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, -0.6]}><planeGeometry args={[20, 16]} /><meshStandardMaterial color="#EFE7D8" roughness={0.95} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0, 1.1]}><planeGeometry args={[2, 9]} /><meshStandardMaterial color="#B08D57" roughness={0.8} transparent opacity={0.5} /></mesh>
      <mesh position={[stage.x, 0.25, stage.z]}><boxGeometry args={[stage.w, 0.5, stage.d]} /><meshStandardMaterial color="#F7F3EC" /></mesh>
      <mesh position={[stage.x, 1.3, stage.z - 0.8]}><boxGeometry args={[stage.w - 1, 2, 0.1]} /><meshStandardMaterial color="#FFFFFF" emissive="#F3E6C8" emissiveIntensity={0.25} /></mesh>
      <Html center position={[0, 0.9, stage.z]} style={{ pointerEvents: 'none' }}><div style={{ fontSize: 11, color: '#7A6338', fontWeight: 600, letterSpacing: '.08em' }}>STAGE</div></Html>
      <HeadTable /><CakeTable />
      {tables.map(t => <Table key={t.id} t={t} heads={fill[t.id] ?? 0} selected={selected === t.id} hot={highlight === t.id} onSelect={() => onSelect(t.id)} />)}
      <OrbitControls enablePan={false} minDistance={6} maxDistance={18} maxPolarAngle={Math.PI / 2.15} target={[0, 0, -1.2]} enableDamping />
    </Canvas>
  );
}
