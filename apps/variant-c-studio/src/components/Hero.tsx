import { Suspense, lazy, Component, type ReactNode } from 'react';
import { useReducedMotion, hasWebGL } from '../hooks';

const Hero3D = lazy(() => import('../three/Hero3D'));

export function StaticRings({ size = 220 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.62} viewBox="0 0 220 136" role="img" aria-label="Two interlocking rings" data-testid="hero-fallback">
      <circle cx="82" cy="68" r="50" fill="none" stroke="var(--gold)" strokeWidth="9" />
      <circle cx="138" cy="68" r="50" fill="none" stroke="#E2CB98" strokeWidth="9" strokeDasharray="230 90" transform="rotate(20 138 68)" />
      <path d="M110 22 A50 50 0 0 1 110 114" fill="none" stroke="var(--gold)" strokeWidth="9" />
    </svg>
  );
}

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch() { /* fall back silently */ }
  render() { return this.state.bad ? this.props.fallback : this.props.children; }
}

/** Lazy 3D with static fallback when WebGL is unavailable or reduced motion is on. */
export function Hero({ children }: { children?: ReactNode }) {
  const reduced = useReducedMotion();
  const ok = hasWebGL() && !reduced;
  const fb = <div className="flex ai-c jc-c" style={{ height: '100%' }}><StaticRings /></div>;
  return (
    // The 3D rings sit in the right part of the hero so they never cover the countdown, names or verse.
    <div className="hero-bg" style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: 'min(46%, 560px)' }} data-3d={ok ? 'webgl' : 'static'}>
      {ok ? <Boundary fallback={fb}><Suspense fallback={fb}><Hero3D /></Suspense></Boundary> : fb}
      {children}
    </div>
  );
}
