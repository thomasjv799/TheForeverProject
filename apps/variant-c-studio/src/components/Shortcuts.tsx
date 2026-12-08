import { Modal, Kbd } from './ui';
import { shortcutGroups } from '../data/extra';
import { useStore } from '../store';

export function Shortcuts() {
  const open = useStore(s => s.help); const setUI = useStore(s => s.setUI);
  return (
    <Modal open={open} onClose={() => setUI({ help: false })} title="Keyboard shortcuts" wide>
      <div className="grid g2" style={{ gap: 24 }}>
        {shortcutGroups.map(g => (
          <div key={g.title}><div className="eyebrow mb8">{g.title}</div>
            {g.items.map(([k, label]) => <div key={label} className="row-line small"><span className="grow">{label}</span><Kbd keys={k} /></div>)}
          </div>
        ))}
      </div>
    </Modal>
  );
}
