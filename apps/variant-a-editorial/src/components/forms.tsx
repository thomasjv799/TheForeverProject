import { useState, type ReactNode } from 'react';
import { ImagePlus, Paperclip, X, Trash2 } from 'lucide-react';
import { Modal, Chip } from './ui';
import { pickImage, pickFile } from '../images';
import { useStore } from '../store';

/** Confirmation dialog for deletes. */
export function Confirm({ open, title, text, onYes, onClose, yes = 'Delete' }: { open: boolean; title: string; text?: ReactNode; onYes: () => void; onClose: () => void; yes?: string }) {
  return (
    <Modal open={open} onClose={onClose} title={title} foot={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn danger fill" data-testid="confirm-yes" onClick={() => { onYes(); onClose(); }}><Trash2 size={15} /> {yes}</button></>}>
      <p className="mute">{text ?? 'This cannot be undone.'}</p>
    </Modal>
  );
}

/** Photo picker: real file input (accept image/*), downscaled preview. */
export function ImageField({ label, value, onChange, tint, ratio = '4/3', testid }: { label: string; value?: string; onChange: (url: string | undefined) => void; tint?: string; ratio?: string; testid?: string }) {
  const say = useStore(s => s.say);
  const [busy, setBusy] = useState(false);
  return (
    <div className="stack s">
      <span className="tiny mute" style={{ fontWeight: 500 }}>{label}</span>
      <div className="hstack" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
        <div className="photo" style={{ width: 132, aspectRatio: ratio, background: tint ?? 'var(--soft)', flex: 'none', display: 'grid', placeItems: 'center' }} data-testid={testid ? `${testid}-preview` : undefined}>
          {value ? <img src={value} alt={`${label} preview`} /> : <ImagePlus size={22} className="faint" />}
        </div>
        <div className="stack s">
          <label className="btn sm file-btn"><ImagePlus size={15} /> {value ? 'Replace photo' : 'Choose photo'}
            <input type="file" accept="image/*" aria-label={label} data-testid={testid} onChange={async e => {
              const f = e.target.files?.[0]; if (!f) return; setBusy(true);
              const r = await pickImage(f); setBusy(false); onChange(r.url);
              if (!r.persisted) say('Large photo kept for this session only (over 1 MB after resizing)');
              e.target.value = '';
            }} /></label>
          {value && <button type="button" className="btn sm ghost" onClick={() => onChange(undefined)}><X size={14} /> Remove</button>}
          {busy && <span className="tiny mute">Resizing…</span>}
        </div>
      </div>
    </div>
  );
}

/** Attachment picker (receipt etc.): shows a chip once attached. */
export function FileField({ label, value, onChange, testid }: { label: string; value?: { name: string; url?: string }; onChange: (v: { name: string; url?: string } | undefined) => void; testid?: string }) {
  const say = useStore(s => s.say);
  return (
    <div className="stack s">
      <span className="tiny mute" style={{ fontWeight: 500 }}>{label}</span>
      <div className="hstack">
        {value ? <Chip tone="sage"><Paperclip size={12} /> {value.name}</Chip> : <span className="small mute">Nothing attached</span>}
        <label className="btn sm file-btn"><Paperclip size={15} /> {value ? 'Replace' : 'Attach file'}
          <input type="file" accept="image/*,application/pdf" aria-label={label} data-testid={testid} onChange={async e => {
            const f = e.target.files?.[0]; if (!f) return; const r = await pickFile(f);
            onChange({ name: f.name, url: r.url }); if (!r.persisted) say('Large file kept for this session only'); e.target.value = '';
          }} /></label>
        {value && <button type="button" className="btn sm ghost" onClick={() => onChange(undefined)}><X size={14} /> Remove</button>}
      </div>
    </div>
  );
}

/** Chip list with add and remove. */
export function TagInput({ label, value, onChange, suggestions = [] }: { label: string; value: string[]; onChange: (v: string[]) => void; suggestions?: string[] }) {
  const [t, setT] = useState('');
  const add = (x: string) => { const v = x.trim(); if (v && !value.includes(v)) onChange([...value, v]); setT(''); };
  return (
    <div className="stack s">
      <span className="tiny mute" style={{ fontWeight: 500 }}>{label}</span>
      <div className="tag-input">
        {value.map(v => <Chip key={v} tone="solid">{v}<button type="button" aria-label={`Remove tag ${v}`} onClick={() => onChange(value.filter(x => x !== v))}><X size={13} /></button></Chip>)}
        <input aria-label={`Add ${label.toLowerCase()}`} placeholder="Add a tag, press Enter" value={t} onChange={e => setT(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(t); } else if (e.key === 'Backspace' && !t && value.length) onChange(value.slice(0, -1)); }} onBlur={() => t && add(t)} />
      </div>
      {suggestions.length > 0 && <div className="hstack" style={{ gap: 6 }}>{suggestions.filter(s => !value.includes(s)).map(s => <button key={s} type="button" className="chip btnlike" onClick={() => add(s)}>+ {s}</button>)}</div>}
    </div>
  );
}

/** Two-way segmented toggle used for the "local vs needs a room" style choices. */
export function Toggle2<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return <div className="toggle-card" role="radiogroup" aria-label={label}>{options.map(o => <button key={o.id} type="button" role="radio" aria-checked={value === o.id} className={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>{o.label}</button>)}</div>;
}

/** Small row of edit/delete icon buttons. */
export function RowActions({ onEdit, onDelete, name }: { onEdit?: () => void; onDelete?: () => void; name: string }) {
  return (
    <span className="hstack" style={{ gap: 2, flexWrap: 'nowrap' }}>
      {onEdit && <button type="button" className="icon-btn sm bare" aria-label={`Edit ${name}`} onClick={e => { e.stopPropagation(); onEdit(); }}><PencilIcon /></button>}
      {onDelete && <button type="button" className="icon-btn sm bare" aria-label={`Delete ${name}`} onClick={e => { e.stopPropagation(); onDelete(); }}><Trash2 size={16} /></button>}
    </span>
  );
}
import { Pencil } from 'lucide-react';
const PencilIcon = () => <Pencil size={16} />;
