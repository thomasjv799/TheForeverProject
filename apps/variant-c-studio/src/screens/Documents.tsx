import { useState } from 'react';
import { Folder, FileText, Lock, Check, Upload, Users2 } from 'lucide-react';
import { documents, registration, fmtDate, fmtShort } from '@mock';
import { useStore } from '../store';
import { Check_, Empty, PageHeader, Pill, Seg, Vis } from '../components/ui';
import { done } from '../hooks';

const folders = ['Contracts', 'Receipts', 'IDs', 'Registration', 'Other'] as const;

export function Documents() {
  const [vault, setVault] = useState<'shared' | 'private'>('shared'); const [folder, setFolder] = useState<string>('all');
  const { regSteps, regDocs, toggleReg } = useStore();
  const docs = documents.filter(d => (vault === 'private' ? d.visibility === 'private' && d.owner === 'aarav' : d.visibility === 'shared') && (folder === 'all' || d.folder === folder));
  return (
    <div className="page">
      <PageHeader title="Documents" sub="Contracts, receipts, IDs and the marriage registration." actions={<><Seg value={vault} onChange={setVault} options={[{ v: 'shared', label: <><Users2 size={13} />Shared</> }, { v: 'private', label: <><Lock size={13} />My private vault</> }]} /><button className="btn primary" onClick={() => done('Upload simulated', undefined, 'File picker is mocked in this wireframe')}><Upload size={14} />Upload</button></>} />
      {vault === 'private' && <div className="banner" style={{ background: 'var(--sunk)', color: 'var(--ink2)' }}><Lock size={15} />Only you can see this vault. Meera and the AI never can.</div>}
      <div className="flex g8 wrap mb16"><button className={'chip' + (folder === 'all' ? ' on' : '')} onClick={() => setFolder('all')}>All</button>{folders.map(f => <button key={f} className={'chip' + (folder === f ? ' on' : '')} onClick={() => setFolder(f)}><Folder size={12} />{f} <span className="muted">{documents.filter(d => d.folder === f && (vault === 'private' ? d.visibility === 'private' : d.visibility === 'shared')).length}</span></button>)}</div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', alignItems: 'start' }}>
        <div className="card">{docs.map(d => <div key={d.id} className="row-line small"><FileText size={16} color="var(--ink3)" /><div className="grow"><div className="med">{d.name}</div><div className="tiny muted">{d.folder} · {d.size} · added {fmtShort(d.added)}</div></div><Vis v={d.visibility} /></div>)}{!docs.length && <Empty sub="No files in this folder." />}</div>
        <div className="card" data-testid="registration"><div className="card-h"><span className="h3">Marriage registration</span><Pill kind="outline">{registration.route}</Pill></div><div className="small muted mb12">{registration.office}</div>
          <div className="eyebrow mb8">Steps</div>{registration.steps.map((s, i) => <div key={s.name} className="row-line small"><Check_ on={regSteps[i]} onChange={() => toggleReg('steps', i)} label={s.name} /><span className="grow">{s.name}</span><span className="muted">{fmtDate(s.date)}</span></div>)}
          <div className="eyebrow mb8 mt16">Required documents</div>{registration.documents.map((s, i) => <div key={s.name} className="row-line small"><Check_ on={regDocs[i]} onChange={() => toggleReg('docs', i)} label={s.name} /><span className="grow">{s.name}</span><span className="tiny" style={{ color: regDocs[i] ? 'var(--sage)' : 'var(--ink3)' }}>{regDocs[i] ? 'Uploaded' : 'Needed'}</span></div>)}
          <div className="eyebrow mb8 mt16">Witnesses</div><div className="flex g6 wrap">{registration.witnesses.map(w => <Pill key={w} kind="outline"><Check size={10} />{w}</Pill>)}</div></div>
      </div>
    </div>
  );
}
