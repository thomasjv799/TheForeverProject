import { animate, type MotionValue } from 'motion/react';

/** Momentum projection: where a flick at v px/s will come to rest (UIScrollView deceleration rate 0.998). */
export const DECEL = 0.998;
export const project = (v: number) => ((v / 1000) * DECEL) / (1 - DECEL);
/** Apple-style rubber band: resistance grows with distance past the bound. */
export const rubber = (over: number, dim: number, c = 0.55) => (over * dim * c) / (dim + c * Math.abs(over));
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const nearest = (v: number, pts: number[]) => pts.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

/** Spring a MotionValue to target from its CURRENT value with velocity hand-off.
 *  Critically damped by default; slight bounce only after a flick. Cross-fades (instant set) under reduced motion. */
export function springTo(mv: MotionValue<number>, target: number, velocity = 0, onDone?: () => void) {
  if (reduced()) { mv.set(target); onDone?.(); return { stop() {} }; }
  const flick = Math.abs(velocity) > 500;
  return animate(mv, target, { type: 'spring', duration: 0.4, bounce: flick ? 0.16 : 0, velocity, onComplete: onDone });
}

/** Rolling velocity over the last ~100ms of pointer samples (px/s). */
export class VelocityTracker {
  private s: { t: number; v: number }[] = [];
  reset(v: number) { this.s = [{ t: performance.now(), v }]; }
  push(v: number) { const t = performance.now(); this.s.push({ t, v }); this.s = this.s.filter(p => t - p.t < 100); }
  get() { const a = this.s[0], b = this.s[this.s.length - 1]; return a && b && b.t > a.t ? ((b.v - a.v) / (b.t - a.t)) * 1000 : 0; }
}
