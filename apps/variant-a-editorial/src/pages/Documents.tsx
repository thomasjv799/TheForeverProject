import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Folder, Lock, FileText, Upload, Check, Pencil, Trash2, Users, Plus, X, ExternalLink } from 'lucide-react';
import { registration, fmtDate } from '@mock';
import { targetDay } from '../dates';
import type { Doc } from '@mock';
import { usesApi } from '../data/source';
import type { DocX } from '@data/documentsApi';
import { useStore } from '../store';
import { Page, PageHead, Seg, Chip, ScrollHeading, CheckBox, Empty, useSaving } from '../components/ui';
import { Confirm } from '../components/forms';
import { useCouple, Partner } from '../people';

const folders: Doc['folder'][] = ['Contracts', 'Receipts', 'IDs', 'Church', 'Registration', 'Other'];

export default function DocumentsPage({ vault = false }: { vault?: boolean }) {
  const couple = useCouple();
  const nav = useNavigate();
  const { docs, viewer, regSteps, regDocs, say, addDocument, updateDocument, deleteDocument } = useStore();
  // Only a document's owner renames, moves, shares or deletes it (docs/access.md).
  const mine = (d: Doc) => !usesApi || d.owner === viewer;
  const [folder, setFolder] = useState<Doc['folder'] | 'all'>('all');
  const [editId, setEditId] = useState<string | null>(null);
  const [name, setName] = useState(''); const [fold, setFold] = useState<Doc['folder']>('Other');
  const [del, setDel] = useState<Doc | null>(null);
  const [stepName, setStepName] = useState(''); const [stepDate, setStepDate] = useState(() => targetDay(useStore.getState().workspace.weddingDate)); const [docName, setDocName] = useState(''); const [witness, setWitness] = useState('');
  const [witnesses, setWitnesses] = useState(usesApi ? [] : registration.witnesses);
  const list = (docs as DocX[]).filter(d => (vault ? d.visibility === 'private' : d.visibility !== 'private') && (folder === 'all' || d.folder === folder));
  const uploadFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    for (const f of Array.from(files)) {
      try {
        if (!await addDocument(f, folder === 'all' ? 'Other' : folder, vault ? 'private' : 'shared')) say('Large file kept for this session only');
      } catch (e) { say((e as Error).message); return; }
    }
    say(files.length > 1 ? `${files.length} files uploaded` : 'File uploaded');
  };
  const startEdit = (d: Doc) => { setEditId(d.id); setName(d.name); setFold(d.folder); };
  const [busy, run] = useSaving();
  const saveEdit = (d: Doc) => run(async () => { if (await updateDocument(d, { name: name.trim() || d.name, folder: fold })) { setEditId(null); say('Document updated'); } });
  return (
    <Page>
      <PageHead title={vault ? 'Private vault' : 'Documents'} sub={vault ? `Only you can see these. ${Partner(couple)} sees nothing, not even the file names.` : usesApi ? 'Contracts, receipts, IDs and church records in one place.' : 'Contracts, receipts, church records and the paperwork for registering your marriage.'}>
        <Seg value={vault ? 'vault' : 'shared'} onChange={v => nav(v === 'vault' ? '/vault' : '/documents')} label="Vault" options={[{ id: 'shared', label: 'Shared' }, { id: 'vault', label: <span><Lock size={13} style={{ verticalAlign: -1 }} /> My private vault</span> }]} />
        <label className="btn primary file-btn"><Upload size={15} /> Upload{folder !== 'all' ? ` to ${folder}` : ''}<input type="file" multiple aria-label="Upload a document" data-testid="doc-upload" onChange={e => { void uploadFiles(e.target.files); e.target.value = ''; }} /></label>
      </PageHead>
      <div className="hstack">{(['all', ...folders] as const).map(f => <Chip key={f} on={folder === f} onClick={() => setFolder(f)}><Folder size={14} /> {f === 'all' ? 'All' : f}</Chip>)}</div>
      <div className="rows" data-testid="doc-list">
        {list.map(d => editId === d.id ? (
          <form key={d.id} className="row" onSubmit={e => { e.preventDefault(); void saveEdit(d); }} style={{ flexWrap: 'wrap' }}>
            <FileText size={20} className="mute" />
            <input className="input grow" aria-label="Document name" value={name} onChange={e => setName(e.target.value)} autoFocus />
            <select className="select" aria-label="Folder" value={fold} onChange={e => setFold(e.target.value as Doc['folder'])}>{folders.map(f => <option key={f}>{f}</option>)}</select>
            <button type="submit" className="btn sm primary" disabled={busy}>Save</button><button type="button" className="btn sm" onClick={() => setEditId(null)}>Cancel</button>
          </form>
        ) : (
          <div key={d.id} className="row" data-testid="doc-row"><FileText size={20} className="mute" /><div className="grow"><b>{d.name}</b><div className="tiny mute">{d.folder} · {d.size} · added {fmtDate(d.added)}</div></div>
            {d.url && <a className="icon-btn sm bare" href={d.url} target="_blank" rel="noreferrer" aria-label={`Open ${d.name}`}><ExternalLink size={16} /></a>}
            {!mine(d) && <span className="vis shared"><Users size={13} /> Shared</span>}
            {mine(d) && <button type="button" className={`vis ${d.visibility}`} style={{ background: 'none', cursor: 'pointer', minHeight: 36 }} aria-label={`${d.name} is ${d.visibility === 'private' ? 'private' : 'shared'}. Switch to ${d.visibility === 'private' ? 'shared' : 'private'}`} onClick={() => void updateDocument(d, { visibility: d.visibility === 'private' ? 'shared' : 'private' }).then(ok => { if (ok) say(d.visibility === 'private' ? `Now shared with ${couple.partnerName}` : 'Moved to your private vault'); })}>{d.visibility === 'private' ? <><Lock size={13} /> Private</> : <><Users size={13} /> Shared</>}</button>}
            {mine(d) && <button type="button" className="icon-btn sm bare" aria-label={`Rename ${d.name}`} onClick={() => startEdit(d)}><Pencil size={16} /></button>}
            {mine(d) && <button type="button" className="icon-btn sm bare" aria-label={`Delete ${d.name}`} onClick={() => setDel(d)}><Trash2 size={16} /></button>}
          </div>
        ))}
        {list.length === 0 && <Empty title={vault ? 'Your vault is empty' : 'No documents here'} text="Upload a contract, receipt or ID to keep it in one place." />}
      </div>
      {/* The API has no registration checklist yet, so api mode leaves it out (#47). */}
      {!vault && !usesApi && (
        <section>
          <ScrollHeading title="Marriage registration" aside={<Chip tone="plum">{registration.route}</Chip>} />
          <p className="small mute" style={{ margin: '6px 0 16px' }}>Church register at {registration.parish}, then {registration.office}.</p>
          <div className="grid3" style={{ gap: 40 }}>
            <div><div className="eyebrow">Steps</div>
              <div className="rows">{regSteps.map((s, i) => <div key={s.name + i} className="row"><CheckBox on={s.done} label={s.name} onChange={() => useStore.setState(st => ({ regSteps: st.regSteps.map((x, j) => j === i ? { ...x, done: !x.done } : x) }))} /><div className="grow">{s.name}<div className="tiny mute">{fmtDate(s.date)}{s.note ? ` · ${s.note}` : ''}</div></div><button className="icon-btn sm bare" aria-label={`Remove step ${s.name}`} onClick={() => useStore.setState(st => ({ regSteps: st.regSteps.filter((_, j) => j !== i) }))}><X size={16} /></button></div>)}</div>
              <form className="stack s" style={{ marginTop: 10 }} onSubmit={e => { e.preventDefault(); if (stepName.trim()) { useStore.setState(st => ({ regSteps: [...st.regSteps, { name: stepName.trim(), date: stepDate, done: false }] })); setStepName(''); say('Step added'); } }}><input className="input" aria-label="New step" placeholder="Add a step" value={stepName} onChange={e => setStepName(e.target.value)} /><div className="hstack" style={{ flexWrap: 'nowrap' }}><input className="input" type="date" aria-label="Step date" value={stepDate} onChange={e => setStepDate(e.target.value)} /><button className="btn sm" type="submit"><Plus size={15} /> Add</button></div></form></div>
            <div><div className="eyebrow">Documents needed</div>
              <div className="rows">{regDocs.map((s, i) => <div key={s.name + i} className="row"><CheckBox on={s.uploaded} label={s.name} onChange={() => useStore.setState(st => ({ regDocs: st.regDocs.map((x, j) => j === i ? { ...x, uploaded: !x.uploaded } : x) }))} /><div className="grow">{s.name}</div>{s.uploaded ? <Chip tone="sage"><Check size={12} /> Ready</Chip> : <Chip>Missing</Chip>}<button className="icon-btn sm bare" aria-label={`Remove ${s.name}`} onClick={() => useStore.setState(st => ({ regDocs: st.regDocs.filter((_, j) => j !== i) }))}><X size={16} /></button></div>)}</div>
              <form className="hstack" style={{ marginTop: 10, flexWrap: 'nowrap' }} onSubmit={e => { e.preventDefault(); if (docName.trim()) { useStore.setState(st => ({ regDocs: [...st.regDocs, { name: docName.trim(), uploaded: false }] })); setDocName(''); say('Added'); } }}><input className="input" aria-label="New required document" placeholder="Add a document" value={docName} onChange={e => setDocName(e.target.value)} /><button className="btn sm" type="submit"><Plus size={15} /> Add</button></form></div>
            <div><div className="eyebrow">Witnesses</div>
              <div className="rows">{witnesses.map(w => <div key={w} className="row"><span className="grow">{w}</span><button className="icon-btn sm bare" aria-label={`Remove witness ${w}`} onClick={() => setWitnesses(x => x.filter(y => y !== w))}><X size={16} /></button></div>)}</div>
              <form className="hstack" style={{ marginTop: 10, flexWrap: 'nowrap' }} onSubmit={e => { e.preventDefault(); if (witness.trim()) { setWitnesses(x => [...x, witness.trim()]); setWitness(''); } }}><input className="input" aria-label="New witness" placeholder="Add a witness" value={witness} onChange={e => setWitness(e.target.value)} /><button className="btn sm" type="submit"><Plus size={15} /> Add</button></form></div>
          </div>
        </section>
      )}
      <Confirm open={!!del} title={`Delete ${del?.name}?`} text="The file will be removed from the folder." onYes={() => { if (del) { deleteDocument(del.id); say('Document deleted'); } }} onClose={() => setDel(null)} />
    </Page>
  );
}
