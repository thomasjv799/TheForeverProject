import { useState } from 'react';
import { Folder, Lock, FileText, Upload, Check as CheckIcon, Circle } from 'lucide-react';
import * as M from '@mock';
import { Page, Segmented, Group, Row, GroupTitle, Check, Avatar, VisChip, toast, Empty, EditSheet, EditableRow, Field, useDraft, ChoiceChips } from '../ui';
import { useStore, newId } from '../store';
import { usesApi } from '../data/source';
import { holdFile, hasFile } from '../data/sync';
import { Chip } from '../components';

const FOLDERS: M.Doc['folder'][] = ['Contracts', 'Receipts', 'IDs', 'Church', 'Registration', 'Other'];
const blankDoc = (): M.Doc => ({ id: newId('d'), folder: 'Other', name: '', size: '', added: M.workspace.today, owner: 'thomas', visibility: 'shared' });
const sizeOf = (b: number) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');

export default function DocumentsPage() {
  const { docs, regDocs, regSteps, set, upsert, remove } = useStore(); const [target, setTarget] = useState<M.Doc | 'new' | null>(null); const [tab, setTab] = useState<'shared' | 'vault'>('shared'); const [folder, setFolder] = useState<M.Doc['folder'] | null>(null);
  const visible = docs.filter(d => (tab === 'vault' ? d.visibility === 'private' && d.owner === 'thomas' : d.visibility !== 'private'));
  const shown = folder ? visible.filter(d => d.folder === folder) : visible;
  const reg = M.registration;
  const stepDone = (i: number) => regSteps[i] ?? reg.steps[i].done; const docDone = (i: number) => regDocs[i] ?? reg.documents[i].uploaded;
  return (
    <Page title="Documents" eyebrow="Our space" testId="documents-page" right={<Segmented value={tab} onChange={setTab} testId="doc-tabs" options={[{ value: 'shared', label: 'Shared' }, { value: 'vault', label: <span className="hstack" style={{ gap: 4 }}><Lock size={12} />My vault</span> }]} />}>
      {tab === 'vault' && <div className="card hstack" style={{ marginBottom: 14, background: 'var(--thomas)', color: '#fff' }}><Lock size={18} /><span>Only you can see these. Helena never sees file names, just that a vault exists.</span></div>}
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 10 }} data-testid="folders">
        {FOLDERS.map(f => { const n = visible.filter(d => d.folder === f).length; return (
          <button key={f} className={`tile press ${folder === f ? 'sel' : ''}`} onClick={() => setFolder(folder === f ? null : f)} aria-pressed={folder === f}><Folder size={26} color="var(--rose)" fill="var(--rose-t)" /><div style={{ fontWeight: 600 }}>{f}</div><div className="tiny">{n} file{n === 1 ? '' : 's'}</div></button>); })}
      </div>
      <GroupTitle right={<button className="link press" data-testid="doc-add" onClick={() => setTarget('new')}><Upload size={13} style={{ verticalAlign: -2 }} /> Add document</button>}>{folder ?? 'All files'}</GroupTitle>
      <Group testId="doc-list">{shown.length ? shown.map(d => (
        <EditableRow key={d.id} testId={'doc-' + d.id} onEdit={() => setTarget(d)} onDelete={() => { remove('docs', d.id); toast('Document deleted'); }}>
          <div className="row"><FileText size={20} color="var(--ink2)" /><div className="grow"><div className="t">{d.name}</div><div className="s">{d.folder} · {d.size} · added {M.fmtShort(d.added)}</div></div><VisChip v={d.visibility} /><Avatar id={d.owner} size={22} /></div>
        </EditableRow>)) : <Empty>Nothing here yet.</Empty>}</Group>
      <DocSheet target={target} folder={folder} vault={tab === 'vault'} onClose={() => setTarget(null)} onSave={d => { upsert('docs', d, target === 'new'); toast(target === 'new' ? 'Document added' : 'Document updated'); setTarget(null); }} onDelete={id => { remove('docs', id); setTarget(null); toast('Document deleted'); }} />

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

function DocSheet({ target, folder, vault, onClose, onSave, onDelete }: { target: M.Doc | 'new' | null; folder: M.Doc['folder'] | null; vault: boolean; onClose: () => void; onSave: (d: M.Doc) => void; onDelete: (id: string) => void }) {
  const [f, p, isNew] = useDraft(target, () => ({ ...blankDoc(), folder: folder ?? 'Other', visibility: vault ? 'private' : 'shared' } as M.Doc));
  return (
    <EditSheet open={!!target} onClose={onClose} title={isNew ? 'Add document' : 'Edit document'} testId="doc-sheet" canSave={!!f.name.trim() && (!usesApi || !isNew || hasFile(f.id))} onSave={() => onSave({ ...f, name: f.name.trim(), size: f.size || '300 KB' })} onDelete={isNew ? undefined : () => onDelete(f.id)}>
      <Field label="File"><label className="btn gray press" style={{ width: '100%', height: 44, borderRadius: 12 }}>Choose a file<input type="file" data-testid="doc-file" style={{ display: 'none' }} onChange={e => { const file = e.target.files?.[0]; if (file) { if (usesApi) holdFile(f.id, file); p({ name: file.name, size: sizeOf(file.size) }); } e.target.value = ''; }} /></label></Field>
      <Field label="Name"><input className="field" data-testid="doc-name" value={f.name} onChange={e => p({ name: e.target.value })} /></Field>
      <Field label="Folder"><ChoiceChips value={f.folder} onChange={v => p({ folder: v })} options={FOLDERS.map(x => ({ value: x, label: x }))} /></Field>
      <Field label="Visible to"><Segmented full value={f.visibility === 'private' ? 'private' : 'shared'} onChange={v => p({ visibility: v })} options={[{ value: 'shared', label: 'Both of us' }, { value: 'private', label: 'Only me' }]} /></Field>
    </EditSheet>
  );
}
