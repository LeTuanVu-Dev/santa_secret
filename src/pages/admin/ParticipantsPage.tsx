import { ArrowDownUp, FileUp, Pencil, Plus, Search, Trash2, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ParticipantForm } from '../../components/admin/ParticipantForm';
import { PageHeader } from '../../components/admin/StatusBadge';
import { buttonClass } from '../../components/common/buttonClass';
import { Badge, Button, Card, Modal, Notice } from '../../components/common/ui';
import * as api from '../../lib/adminApi';
import type { Participant } from '../../types';
import { useAdminData } from './AdminContext';

type SortKey = 'full_name' | 'nickname' | 'email' | 'created_at';

export default function ParticipantsPage() {
  const { event, participants, pairs, refresh, drawStarted } = useAdminData();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('full_name');
  const [editing, setEditing] = useState<Participant | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Participant | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fixedIds = useMemo(() => new Set(pairs.flatMap((p) => [p.participant_a_id, p.participant_b_id])), [pairs]);
  const locked = event?.status === 'locked';

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? participants.filter((p) =>
          [p.full_name, p.nickname, p.email, p.interests.join(' '), p.wishlist].some((f) => f.toLowerCase().includes(q)),
        )
      : participants;
    return [...filtered].sort((a, b) => a[sort].localeCompare(b[sort], undefined, { sensitivity: 'base' }));
  }, [participants, query, sort]);

  if (!event) return <Notice tone="info">Create the event first on the Overview page.</Notice>;

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    setDeleteError(null);
    try {
      await api.deleteParticipant(deleting.id);
      setDeleting(null);
      await refresh();
    } catch (e) {
      setDeleteError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Participants"
        description={`${participants.length} participant${participants.length === 1 ? '' : 's'} registered.`}
        actions={
          <>
            {!drawStarted && (
              <Link to="/admin/import" className={buttonClass('ghost')}>
                <FileUp className="size-4" aria-hidden="true" /> Import CSV
              </Link>
            )}
            <Button onClick={() => setEditing('new')} disabled={drawStarted} icon={<Plus className="size-4" aria-hidden="true" />}>
              Add participant
            </Button>
          </>
        }
      />

      {drawStarted && (
        <div className="mb-4">
          <Notice tone="info" title={locked ? 'Event locked' : 'Draw completed'}>
            {locked
              ? 'Participants are frozen.'
              : 'Participants can no longer be added or removed. You can still correct names, interests, wishlists and notes.'}
          </Notice>
        </div>
      )}

      {participants.length === 0 ? (
        <Card className="flex flex-col items-center py-14 text-center">
          <Users className="size-10 text-gold-400/70" aria-hidden="true" />
          <h2 className="mt-4 text-xl font-semibold text-cream-50">No participants yet</h2>
          <p className="mt-2 max-w-sm text-sm text-cream-200">Add people one by one, or import everyone at once from a CSV file.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button onClick={() => setEditing('new')} icon={<Plus className="size-4" aria-hidden="true" />}>Add participant</Button>
            <Link to="/admin/import" className={buttonClass('ghost')}><FileUp className="size-4" aria-hidden="true" /> Import CSV</Link>
          </div>
        </Card>
      ) : (
        <Card className="p-0 sm:p-0">
          <div className="flex flex-col gap-3 border-b border-gold-400/10 p-4 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-cream-200/50" aria-hidden="true" />
              <label htmlFor="p-search" className="sr-only">Search participants</label>
              <input id="p-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, email, interest…" className="input-base py-2.5 pl-10" />
            </div>
            <div className="flex items-center gap-2">
              <ArrowDownUp className="size-4 text-cream-200/60" aria-hidden="true" />
              <label htmlFor="p-sort" className="sr-only">Sort by</label>
              <select id="p-sort" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="input-base w-auto py-2.5">
                <option value="full_name">Name</option>
                <option value="nickname">Nickname</option>
                <option value="email">Email</option>
                <option value="created_at">Date added</option>
              </select>
            </div>
          </div>

          {/* desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-gold-400/90">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">Name</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Email</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Interests</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Wishlist</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className="border-t border-gold-400/10 align-top hover:bg-white/[0.02]">
                    <td className="px-4 py-3">
                      <p className="font-medium text-cream-50">{p.full_name}</p>
                      <p className="text-xs text-cream-200/70">{p.nickname}</p>
                    </td>
                    <td className="px-4 py-3 text-cream-200">{p.email}</td>
                    <td className="max-w-56 px-4 py-3 text-cream-200">{p.interests.join(', ')}</td>
                    <td className="max-w-56 truncate px-4 py-3 text-cream-200" title={p.wishlist}>{p.wishlist || '—'}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {fixedIds.has(p.id) && <Badge>Fixed pair</Badge>}
                        {p.first_revealed_at ? <Badge tone="green">Revealed</Badge> : drawStarted ? <Badge tone="muted">Not revealed</Badge> : null}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <button disabled={locked} onClick={() => setEditing(p)} className="rounded-lg p-2 text-cream-200 hover:bg-white/5 disabled:opacity-40" aria-label={`Edit ${p.full_name}`}>
                          <Pencil className="size-4" />
                        </button>
                        <button disabled={drawStarted} onClick={() => setDeleting(p)} className="rounded-lg p-2 text-[#f3a3ad] hover:bg-berry-600/20 disabled:opacity-40" aria-label={`Delete ${p.full_name}`}>
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* mobile cards */}
          <ul className="divide-y divide-gold-400/10 md:hidden">
            {rows.map((p) => (
              <li key={p.id} className="flex items-start gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-cream-50">{p.full_name} <span className="text-xs text-cream-200/70">· {p.nickname}</span></p>
                  <p className="truncate text-xs text-cream-200">{p.email}</p>
                  <p className="mt-1 text-xs text-cream-200/80">{p.interests.join(', ')}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {fixedIds.has(p.id) && <Badge>Fixed pair</Badge>}
                    {p.first_revealed_at && <Badge tone="green">Revealed</Badge>}
                  </div>
                </div>
                <button disabled={locked} onClick={() => setEditing(p)} className="rounded-lg p-2.5 text-cream-200 hover:bg-white/5 disabled:opacity-40" aria-label={`Edit ${p.full_name}`}>
                  <Pencil className="size-4" />
                </button>
                <button disabled={drawStarted} onClick={() => setDeleting(p)} className="rounded-lg p-2.5 text-[#f3a3ad] hover:bg-berry-600/20 disabled:opacity-40" aria-label={`Delete ${p.full_name}`}>
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          {rows.length === 0 && <p className="p-6 text-center text-sm text-cream-200">No participants match “{query}”.</p>}
        </Card>
      )}

      <Modal open={editing !== null} title={editing === 'new' ? 'Add participant' : 'Edit participant'} onClose={() => setEditing(null)} size="lg">
        {editing !== null && (
          <ParticipantForm
            initial={
              editing === 'new'
                ? undefined
                : { fullName: editing.full_name, nickname: editing.nickname, email: editing.email, interests: editing.interests, wishlist: editing.wishlist, note: editing.note }
            }
            submitLabel={editing === 'new' ? 'Add participant' : 'Save changes'}
            onCancel={() => setEditing(null)}
            onSubmit={async (value) => {
              if (editing === 'new') await api.createParticipant(event.id, value);
              else await api.updateParticipant(editing.id, value);
              setEditing(null);
              await refresh();
            }}
          />
        )}
      </Modal>

      <Modal
        open={deleting !== null}
        title="Delete participant?"
        onClose={() => setDeleting(null)}
        footer={
          <>
            <Button variant="subtle" onClick={() => setDeleting(null)}>Cancel</Button>
            <Button variant="danger" loading={busy} onClick={confirmDelete}>Delete</Button>
          </>
        }
      >
        <p className="text-sm text-cream-200">
          Remove <strong className="text-cream-50">{deleting?.full_name}</strong> from this event?
          {deleting && fixedIds.has(deleting.id) && ' Their fixed pair will also be removed.'}
        </p>
        {deleteError && <div className="mt-3"><Notice tone="error">{deleteError}</Notice></div>}
      </Modal>
    </div>
  );
}
