import { AlertCircle, CheckCircle2, Download, FileUp, Pencil, Trash2, Upload } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ParticipantForm } from '../../components/admin/ParticipantForm';
import { PageHeader } from '../../components/admin/StatusBadge';
import { Button, Card, Modal, Notice } from '../../components/common/ui';
import * as api from '../../lib/adminApi';
import { CSV_TEMPLATE, parseParticipantCsv, validateImportRows, type ImportRow } from '../../lib/csv';
import { useAdminData } from './AdminContext';

const MAX_FILE_BYTES = 1024 * 1024;

export default function ImportPage() {
  const { event, participants, refresh, drawStarted } = useAdminData();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [editing, setEditing] = useState<ImportRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const existing = useMemo(() => participants.map((p) => p.email), [participants]);
  const invalid = rows?.filter((r) => Object.values(r.errors).some(Boolean)) ?? [];

  if (!event) return <Notice tone="info">Create the event first on the Overview page.</Notice>;
  if (drawStarted) return <Notice tone="info" title="Import closed">The draw has already run, so participants can no longer be added.</Notice>;

  const downloadTemplate = () => {
    // BOM so Excel opens UTF-8 Vietnamese characters correctly
    const blob = new Blob([String.fromCharCode(0xfeff) + CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'secret-santa-participants-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const parse = (content: string) => {
    setResult(null);
    const parsed = parseParticipantCsv(content, existing);
    setRows(parsed.rows);
    setFileErrors(parsed.fileErrors);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setFileErrors(['File is larger than 1 MB.']);
      setRows(null);
      return;
    }
    const content = await file.text();
    setText(content);
    parse(content);
    if (fileRef.current) fileRef.current.value = '';
  };

  const updateRows = (next: ImportRow[]) => setRows(validateImportRows(next, existing));

  const confirmImport = async () => {
    if (!rows || rows.length === 0 || invalid.length > 0) return;
    setSaving(true);
    setResult(null);
    try {
      const res = await api.importParticipants(event.id, rows.map((r) => r.data));
      if (res.success) {
        setResult({ tone: 'success', text: `Imported ${res.inserted} participant${res.inserted === 1 ? '' : 's'}.` });
        setRows(null);
        setText('');
        await refresh();
      } else {
        // map server-side row errors back onto the preview — nothing was saved
        setRows((current) =>
          (current ?? []).map((r, i) => {
            const errs = res.errors.filter((e) => e.row === i + 1);
            return errs.length ? { ...r, errors: { ...r.errors, ...Object.fromEntries(errs.map((e) => [e.field, e.message])) } } : r;
          }),
        );
        setResult({ tone: 'error', text: 'The server rejected some rows. Nothing was imported — fix the highlighted rows and try again.' });
      }
    } catch (e) {
      setResult({ tone: 'error', text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Import participants"
        description="Upload or paste a CSV, review every row, fix any problems, then confirm. The import is all-or-nothing."
        actions={<Button variant="ghost" onClick={downloadTemplate} icon={<Download className="size-4" aria-hidden="true" />}>Download template</Button>}
      />

      <Card>
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <input ref={fileRef} id="csv-file" type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
            <label htmlFor="csv-file" className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-gold-400/30 px-5 text-sm font-semibold text-cream-100 hover:border-gold-400/60 hover:bg-white/5">
              <Upload className="size-4" aria-hidden="true" /> Upload CSV file
            </label>
            <span className="text-xs text-cream-200/70">or paste below. Columns: full_name, nickname, email, interests, wishlist, note</span>
          </div>
          <label htmlFor="csv-text" className="sr-only">CSV content</label>
          <textarea
            id="csv-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={7}
            spellCheck={false}
            placeholder={CSV_TEMPLATE}
            className="input-base font-mono text-xs leading-relaxed"
          />
          <div className="flex justify-end">
            <Button variant="primary" onClick={() => parse(text)} disabled={!text.trim()} icon={<FileUp className="size-4" aria-hidden="true" />}>
              Preview import
            </Button>
          </div>
        </div>
      </Card>

      <div className="mt-6 flex flex-col gap-4">
        {fileErrors.length > 0 && (
          <Notice tone="error" title="Problems reading the CSV">
            <ul className="list-disc pl-4">{fileErrors.map((e) => <li key={e}>{e}</li>)}</ul>
          </Notice>
        )}
        {result && <Notice tone={result.tone}>{result.text}</Notice>}
      </div>

      {rows && rows.length > 0 && (
        <Card className="mt-6 p-0 sm:p-0">
          <div className="flex flex-col gap-3 border-b border-gold-400/10 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-cream-100">
              <strong>{rows.length}</strong> rows ·{' '}
              <span className="text-emerald-300">{rows.length - invalid.length} valid</span> ·{' '}
              <span className={invalid.length ? 'text-[#f3a3ad]' : 'text-cream-200/70'}>{invalid.length} with errors</span>
            </p>
            <div className="flex gap-2">
              <Button variant="subtle" onClick={() => { setRows(null); setFileErrors([]); }}>Clear</Button>
              <Button onClick={confirmImport} loading={saving} disabled={invalid.length > 0 || fileErrors.length > 0}>
                Import {rows.length} participants
              </Button>
            </div>
          </div>
          {invalid.length > 0 && (
            <p className="border-b border-gold-400/10 px-4 py-2 text-xs text-amber-200/90">
              Fix or remove the rows with errors to enable the import. No row is ever skipped silently.
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-gold-400/90">
                <tr>
                  <th scope="col" className="px-4 py-3">#</th>
                  <th scope="col" className="px-4 py-3">Name / nickname</th>
                  <th scope="col" className="px-4 py-3">Email</th>
                  <th scope="col" className="px-4 py-3">Interests</th>
                  <th scope="col" className="px-4 py-3">Problems</th>
                  <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, idx) => {
                  const errs = Object.values(r.errors).filter(Boolean) as string[];
                  return (
                    <tr key={r.row} className={`border-t border-gold-400/10 align-top ${errs.length ? 'bg-berry-600/10' : ''}`}>
                      <td className="px-4 py-3 text-cream-200/70">{r.row}</td>
                      <td className="px-4 py-3"><p className="text-cream-50">{r.data.fullName || <em className="text-cream-200/50">missing</em>}</p><p className="text-xs text-cream-200/70">{r.data.nickname}</p></td>
                      <td className="px-4 py-3 text-cream-200">{r.data.email}</td>
                      <td className="px-4 py-3 text-cream-200">{r.data.interests.join(', ')}</td>
                      <td className="px-4 py-3">
                        {errs.length ? (
                          <ul className="space-y-0.5 text-xs text-[#f3a3ad]">
                            {errs.map((e) => <li key={e} className="flex gap-1"><AlertCircle className="mt-0.5 size-3 shrink-0" aria-hidden="true" />{e}</li>)}
                          </ul>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-300"><CheckCircle2 className="size-3.5" aria-hidden="true" /> OK</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <button onClick={() => setEditing(r)} className="rounded-lg p-2 text-cream-200 hover:bg-white/5" aria-label={`Edit row ${r.row}`}><Pencil className="size-4" /></button>
                          <button onClick={() => updateRows(rows.filter((_, i) => i !== idx))} className="rounded-lg p-2 text-[#f3a3ad] hover:bg-berry-600/20" aria-label={`Remove row ${r.row}`}><Trash2 className="size-4" /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {result?.tone === 'success' && (
        <div className="mt-4 flex justify-end">
          <Button variant="ghost" onClick={() => navigate('/admin/participants')}>View participants</Button>
        </div>
      )}

      <Modal open={editing !== null} title={`Fix row ${editing?.row ?? ''}`} onClose={() => setEditing(null)} size="lg">
        {editing && rows && (
          <ParticipantForm
            initial={editing.data}
            extraErrors={editing.errors}
            submitLabel="Update row"
            onCancel={() => setEditing(null)}
            onSubmit={(value) => {
              updateRows(rows.map((r) => (r.row === editing.row ? { ...r, data: value } : r)));
              setEditing(null);
            }}
          />
        )}
      </Modal>
    </div>
  );
}
