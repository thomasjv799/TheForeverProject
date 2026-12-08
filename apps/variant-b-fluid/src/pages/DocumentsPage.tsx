import { useState } from 'react';
import { Folder, Lock, FileText, Upload, Check as CheckIcon, Circle } from 'lucide-react';
import * as M from '@mock';
import { Page, Segmented, Group, Row, GroupTitle, Check, Avatar, VisChip, toast, Empty, Avatars } from '../ui';
import { useStore, newId } from '../store';
import { Chip } from '../components';

const FOLDERS: M.Doc['folder'][] = ['Contracts', 'Receipts', 'IDs', 'Registration', 'Other'];

export default function DocumentsPage() {
  const { docs, regDocs, regSteps, set } = useStore(); const [tab, setTab] = useState<'shared' | 'vault'>('shared'); const [folder, setFolder] = useState<M.Doc['folder'] | null>(null);
  const visible = docs.filter(d => (tab === 'vault' ? d.visibility === 'private' && d.owner === 'aarav' : d.visibility !== 'private'));
  const shown = folder ? visible.filter(d => d.folder === folder) : visible;
  const reg = M.registration;
  const stepDone = (i: number) => regSteps[i] ?? reg.steps[i].done; const docDone = (i: number) => regDocs[i] ?? reg.documents[i].uploaded;
  const upload = () => { set({ docs: [{ id: newId('d'), folder: folder ?? 'Other', name: 'New scan ' + (docs.length + 1) + '.pdf', size: '320 KB', added: M.workspace.today, owner: 'aarav', visibility: tab === 'vault' ? 'private' : 'shared' }, ...docs] }); toast('Uploaded'); };
  return (
    <Page title="Documents" eyebrow="Our space" testId="documents-page" right={<Segmented value={tab} onChange={setTab} testId="doc-tabs" options={[{ value: 'shared', label: 'Shared' }, { value: 'vault', label: <span className="hstack" style={{ gap: 4 }}><Lock size={12} />My vault</span> }]} />}>
      {tab === 'vault' && <div className="card hstack" style={{ marginBottom: 14, background: 'var(--aarav)', color: '#fff' }}><Lock size={18} /><span>Only you can see these. Meera never sees file names, just that a vault exists.</span></div>}
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 10 }} data-testid="folders">
        {FOLDERS.map(f => { const n = visible.filter(d => d.folder === f).length; return (
          <button key={f} className={`tile press ${folder === f ? 'sel' : ''}`} onClick={() => setFolder(folder === f ? null : f)} aria-pressed={folder === f}><Folder size={26} color="var(--rose)" fill="var(--rose-t)" /><div style={{ fontWeight: 600 }}>{f}</div><div className="tiny">{n} file{n === 1 ? '' : 's'}</div></button>); })}
      </div>
      <GroupTitle right={<button className="link press" onClick={upload}><Upload size={13} style={{ verticalAlign: -2 }} /> Upload</button>}>{folder ?? 'All files'}</GroupTitle>
      <Group>{shown.length ? shown.map(d => <Row key={d.id}><FileText size={20} color="var(--ink2)" /><div className="grow"><div className="t">{d.name}</div><div className="s">{d.folder} · {d.size} · added {M.fmtShort(d.added)}</div></div><VisChip v={d.visibility} /><Avatar id={d.owner} size={22} /></Row>) : <Empty>Nothing here yet.</Empty>}</Group>

      {tab === 'shared' && (
        <div data-testid="registration">
          <GroupTitle>Marriage registration</GroupTitle>
          <div className="card" style={{ marginBottom: 10 }}><div className="hstack"><div className="grow"><div style={{ fontWeight: 700, fontSize: 17 }}>{reg.route}</div><div className="sub">{reg.office}</div></div><Chip tone="gold">{reg.steps.filter((_, i) => stepDone(i)).length}/{reg.steps.length} steps</Chip></div></div>
          <Group>{reg.steps.map((s, i) => <Row key={i}><Check on={stepDone(i)} onChange={() => set({ regSteps: { ...regSteps, [i]: !stepDone(i) } })} /><div className="grow"><div className="t">{s.name}</div><div className="s">{M.fmtDate(s.date)}</div></div></Row>)}</Group>
          <GroupTitle>Required documents</GroupTitle>
          <Group>{reg.documents.map((d, i) => <Row key={i} onClick={() => { set({ regDocs: { ...regDocs, [i]: !docDone(i) } }); if (!docDone(i)) toast('Uploaded ' + d.name); }}>{docDone(i) ? <CheckIcon size={18} color="var(--sage)" /> : <Circle size={18} color="var(--ink3)" />}<span className="grow">{d.name}</span><Chip tone={docDone(i) ? 'sage' : 'rose'}>{docDone(i) ? 'Uploaded' : 'Tap to upload'}</Chip></Row>)}</Group>
          <GroupTitle>Witnesses</GroupTitle>
          <Group>{reg.witnesses.map(w => <Row key={w}><span className="grow">{w}</span></Row>)}</Group>
        </div>)}
    </Page>
  );
}
