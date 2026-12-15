import { useState } from 'react';
import { Folder, FileText, Lock, Check, Upload, Users2, Pencil, Trash2 } from 'lucide-react';
import { registration, fmtDate, fmtShort, type Doc } from '@mock';
import { useStore, uid, TODAY } from '../store';
import { Check_, Empty, Field, Modal, PageHeader, Pill, Seg, Vis } from '../components/ui';
import { done } from '../hooks';
import { readAttachment } from '../lib';
import { usesApi } from '../data/source';
import { me } from '../data/live';
import { holdFile } from '@data/sync';

const folders: Doc['folder'][] = ['Contracts', 'Receipts', 'IDs', 'Church', 'Registration', 'Other'];

function DocModal({ item, onClose }: { item?: Doc; onClose: () => void }) {
  const { upsert, remove } = useStore();
  const [name, setName] = useState(item?.name ?? ''); const [folder, setFolder] = useState<Doc['folder']>(item?.folder ?? 'Contracts'); const [vis, setVis] = useState<'shared' | 'private'>(item?.visibility === 'private' ? 'private' : 'shared');
  const [size, setSize] = useState(item?.size ?? '—'); const [file, setFile] = useState<File | null>(null);
  // Api mode uploads the picked file, so a new document needs one.
  const ready = !!name.trim() && (!usesApi || !!item || !!file);
  const save = () => { const d: Doc = { id: item?.id ?? uid('d'), name: name.trim(), folder, size, added: item?.added ?? TODAY, owner: me, visibility: vis }; if (file && !item) holdFile(d.id, file); upsert('docs', d, !item); done(item ? 'Document updated' : `${d.name} added to ${folder}`, item ? undefined : () => remove('docs', d.id, undefined, true)); onClose(); };
  return (
    <Modal open onClose={onClose} title={item ? 'Edit document' : 'Upload document'} foot={<>{item && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={() => { remove('docs', item.id, item.name); onClose(); }}>Delete</button>}<button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!ready} onClick={save}>{item ? 'Save' : 'Add'}</button></>}>
      <div className="flex col g12">
        {!item && <label className="dropzone" style={{ cursor: 'pointer' }}><Upload size={18} color="var(--ink3)" /><div className="grow small"><div className="med">Choose a file</div><div className="tiny muted">{usesApi ? 'The name is filled in for you; the file is uploaded when you add it.' : 'The name is filled in for you; nothing leaves this device.'}</div></div><span className="btn sm">Browse</span><input type="file" hidden aria-label="Document file" onChange={async e => { const f = e.target.files?.[0]; if (f) { setFile(f); const a = await readAttachment(f); setName(n => n || a.name); setSize(f.size > 1e6 ? (f.size / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(f.size / 1e3)) + ' KB'); } e.target.value = ''; }} /></label>}
        <Field label="Name"><input className="input" autoFocus aria-label="Document name" value={name} onChange={e => setName(e.target.value)} /></Field>
        <div className="grid g2"><Field label="Folder"><select className="select" aria-label="Folder" value={folder} onChange={e => setFolder(e.target.value as Doc['folder'])}>{folders.map(f => <option key={f}>{f}</option>)}</select></Field><Field label="Who can see it"><select className="select" aria-label="Visibility" value={vis} onChange={e => setVis(e.target.value as 'shared' | 'private')}><option value="shared">Shared with Helena</option><option value="private">Private to me</option></select></Field></div>
      </div>
    </Modal>
  );
}

export function Documents() {
  const [vault, setVault] = useState<'shared' | 'private'>('shared'); const [folder, setFolder] = useState<string>('all'); const [m, setM] = useState<{ item?: Doc } | null>(null);
  const { docs, regSteps, regDocs, toggleReg, remove } = useStore();
  const inVault = (d: Doc) => (vault === 'private' ? d.visibility === 'private' && d.owner === me : d.visibility === 'shared');
  const list = docs.filter(d => inVault(d) && (folder === 'all' || d.folder === folder));
  return (
    <div className="page">
      <PageHeader title="Documents" sub="Contracts, receipts, IDs, church papers and the marriage registration." actions={<><Seg value={vault} onChange={setVault} options={[{ v: 'shared', label: <><Users2 size={13} />Shared</> }, { v: 'private', label: <><Lock size={13} />My private vault</> }]} /><button className="btn primary" onClick={() => setM({})}><Upload size={14} />Upload</button></>} />
      {vault === 'private' && <div className="banner" style={{ background: 'var(--sunk)', color: 'var(--ink2)' }}><Lock size={15} />Only you can see this vault. Helena and the AI never can.</div>}
      <div className="flex g8 wrap mb16"><button className={'chip' + (folder === 'all' ? ' on' : '')} onClick={() => setFolder('all')}>All</button>{folders.map(f => <button key={f} className={'chip' + (folder === f ? ' on' : '')} onClick={() => setFolder(f)}><Folder size={12} />{f} <span className="muted">{docs.filter(d => d.folder === f && inVault(d)).length}</span></button>)}</div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', alignItems: 'start' }}>
        <div className="card">{list.map(d => <div key={d.id} className="row-line small" data-testid="doc-row"><FileText size={16} color="var(--ink3)" /><div className="grow"><div className="med">{d.name}</div><div className="tiny muted">{d.folder} · {d.size} · added {fmtShort(d.added)}</div></div><Vis v={d.visibility} /><button className="btn ghost icon sm" aria-label={'Edit ' + d.name} onClick={() => setM({ item: d })}><Pencil size={12} /></button><button className="btn ghost icon sm" aria-label={'Delete ' + d.name} onClick={() => remove('docs', d.id, d.name)}><Trash2 size={12} /></button></div>)}{!list.length && <Empty sub="No files in this folder." />}</div>
        <div className="card" data-testid="registration"><div className="card-h"><span className="h3">Church & civil registration</span></div><div className="small muted mb4">{registration.route}</div><div className="small muted mb12">{registration.parish} · {registration.office}</div>
          <div className="eyebrow mb8">Steps</div>{registration.steps.map((s, i) => <div key={s.name} className="row-line small"><Check_ on={regSteps[i]} onChange={() => toggleReg('steps', i)} label={s.name} /><span className="grow">{s.name}{s.note && <div className="tiny muted">{s.note}</div>}</span><span className="muted">{fmtDate(s.date)}</span></div>)}
          <div className="eyebrow mb8 mt16">Required documents</div>{registration.documents.map((s, i) => <div key={s.name} className="row-line small"><Check_ on={regDocs[i]} onChange={() => toggleReg('docs', i)} label={s.name} /><span className="grow">{s.name}</span><span className="tiny" style={{ color: regDocs[i] ? 'var(--sage)' : 'var(--ink3)' }}>{regDocs[i] ? 'Uploaded' : 'Needed'}</span></div>)}
          <div className="eyebrow mb8 mt16">Witnesses</div><div className="flex g6 wrap">{registration.witnesses.map(w => <Pill key={w} kind="outline"><Check size={10} />{w}</Pill>)}</div></div>
      </div>
      {m && <DocModal item={m.item} onClose={() => setM(null)} />}
    </div>
  );
}
