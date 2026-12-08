import { notifications, member } from '@mock';
import { Bell } from 'lucide-react';
import { Avatar, Popover } from './ui';
import { useStore } from '../store';
import { done } from '../hooks';

export function Notifications() {
  const open = useStore(s => s.bell); const read = useStore(s => s.notifRead); const setUI = useStore(s => s.setUI); const setRead = useStore(s => s.setNotifRead);
  return (
    <div style={{ position: 'relative' }}>
      <button data-pop-trigger className="icon-btn" aria-label="Notifications" title="Notifications" onClick={() => setUI({ bell: !open, newMenu: false })}><Bell size={15} />{!read && <span className="dot-n" />}</button>
      <Popover open={open} onClose={() => setUI({ bell: false })}>
        <div className="flex jc-b ai-c" style={{ padding: '14px 16px 10px' }}><span className="h2">Notifications</span><button className="btn ghost sm" onClick={() => { setRead(true); done('All caught up'); }}>Mark all read</button></div>
        {notifications.map(n => (
          <div key={n.id} className="flex g10" style={{ padding: '10px 16px', borderTop: '1px solid var(--line)', gap: 10, opacity: read || n.read ? 0.65 : 1 }}>
            <Avatar id={n.by} size={26} /><div className="grow small"><div><b>{member(n.by)?.short}</b> {n.text}</div><div className="tiny muted mt4">{n.ago}</div></div>
          </div>
        ))}
      </Popover>
    </div>
  );
}
