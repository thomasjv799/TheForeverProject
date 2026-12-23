import { Train, Plane, Car, Bus } from 'lucide-react';
import * as M from '@mock';
import { live } from './store';

export const hotelOf = (id?: string) => live.hotels.find(h => h.id === id);
export const hotelShort = (id?: string) => hotelOf(id)?.name.split(',')[0] ?? '';
export const modeIcon = (m: string, size = 14) => (m === 'train' ? <Train size={size} /> : m === 'flight' ? <Plane size={size} /> : m === 'bus' ? <Bus size={size} /> : <Car size={size} />);

/** "Local" / "Room 201 · Kingfisher Residency · 11–14 Feb" / "Needs a room". */
export function stayLine(g: M.Guest): { text: string; needs: boolean; unassigned: boolean } {
  const a = g.accommodation;
  if (!a.needed) return { text: 'Local, no room', needs: false, unassigned: false };
  if (!a.hotelId || !a.room) return { text: `Needs a room${a.nights ? ' · ' + a.nights : ''}`, needs: true, unassigned: true };
  return { text: `Room ${a.room} · ${hotelShort(a.hotelId)}${a.nights ? ' · ' + a.nights : ''}`, needs: true, unassigned: false };
}
/** "EK 530 · Thu 11 Feb · 3:10 AM · Kochi airport". */
export function pickupLine(g: M.Guest): { text: string; needs: boolean } {
  const p = g.pickup;
  if (!p.needed) return { text: 'No pickup', needs: false };
  return { text: [p.number || p.mode, p.date ? M.fmtShort(p.date) : '', p.time, p.at].filter(Boolean).join(' · '), needs: true };
}
