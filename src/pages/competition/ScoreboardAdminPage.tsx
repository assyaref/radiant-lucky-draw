import { useCallback, useEffect, useState } from 'react';
import {
  HiOutlineTv,
  HiOutlineClipboard,
  HiOutlineArrowTopRightOnSquare,
  HiOutlineKey,
} from 'react-icons/hi2';
import { competitionApi, type CompetitionMatch, type ScoreboardDisplay } from '@/api/competition';
import {
  PageHeader,
  ErrorBanner,
  EmptyState,
  CompetitionPicker,
  useCompetitions,
  useSelectedCompetition,
  inputCls,
  labelCls,
  btnPrimary,
  btnGhost,
  btnDanger,
  cardCls,
} from './shared';

const MODES = [
  { value: 'auto', label: 'Auto (hero match + leaderboard + schedule rotation)' },
  { value: 'single', label: 'Single Match Display' },
  { value: 'multi', label: 'Multi-Match Display' },
  { value: 'leaderboard', label: 'Tournament Leaderboard' },
  { value: 'schedule', label: 'Match Schedule Display' },
] as const;

export default function ScoreboardAdminPage() {
  const { competitions } = useCompetitions();
  const { competitionId, setCompetitionId } = useSelectedCompetition();
  const [displays, setDisplays] = useState<ScoreboardDisplay[]>([]);
  const [matches, setMatches] = useState<CompetitionMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState({
    name: '',
    mode: 'auto' as ScoreboardDisplay['mode'],
    matchId: '',
  });

  const load = useCallback(async () => {
    if (!competitionId) return;
    setLoading(true);
    try {
      const [d, m] = await Promise.all([
        competitionApi.displays.list(competitionId),
        competitionApi.matches.listByCompetition(competitionId, { limit: 200 }),
      ]);
      setDisplays(d.data ?? []);
      setMatches(m.data ?? []);
      setError('');
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load displays');
    } finally {
      setLoading(false);
    }
  }, [competitionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const publicUrl = (token: string) => `${window.location.origin}/scoreboard/${token}`;

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!competitionId) return;
    try {
      await competitionApi.displays.create(competitionId, {
        name: form.name,
        mode: form.mode,
        matchId: form.mode === 'single' && form.matchId ? form.matchId : null,
      });
      setForm({ name: '', mode: 'auto', matchId: '' });
      setNotice('Display created. Open its public URL on the TV/LED browser — no login required.');
      await load();
    } catch (err: any) {
      setError(err?.message ?? 'Failed to create display');
    }
  };

  const toggleActive = async (d: ScoreboardDisplay) => {
    if (!competitionId) return;
    await competitionApi.displays
      .update(competitionId, d.id, { isActive: !d.isActive })
      .catch((e) => setError(e?.message ?? 'Update failed'));
    await load();
  };

  const regen = async (d: ScoreboardDisplay) => {
    if (
      !competitionId ||
      !window.confirm('Regenerate the public token? The old TV URL will stop working.')
    )
      return;
    await competitionApi.displays
      .update(competitionId, d.id, { regenerateToken: true })
      .catch((e) => setError(e?.message ?? 'Regenerate failed'));
    await load();
  };

  const remove = async (d: ScoreboardDisplay) => {
    if (
      !competitionId ||
      !window.confirm(`Delete display "${d.name}"? Its TV URL will stop working.`)
    )
      return;
    await competitionApi.displays
      .remove(competitionId, d.id)
      .catch((e) => setError(e?.message ?? 'Delete failed'));
    await load();
  };

  return (
    <div>
      <PageHeader
        title="Live Scoreboard Displays"
        subtitle="Public TV/LED screens — token URL, read-only, no admin login"
      >
        <CompetitionPicker
          competitions={competitions}
          value={competitionId}
          onChange={setCompetitionId}
        />
      </PageHeader>

      <ErrorBanner error={error} />
      {notice && (
        <div className="p-3 rounded-xl bg-success-500/15 border border-success-500/30 text-success-400 text-sm mb-4">
          {notice}
        </div>
      )}

      {!competitionId ? (
        <EmptyState message="Select a competition first." />
      ) : loading ? (
        <div className="text-center py-20 text-dark-text-tertiary">Loading…</div>
      ) : (
        <div className="space-y-4">
          <form
            onSubmit={create}
            className={cardCls + ' grid grid-cols-1 md:grid-cols-4 gap-3 items-end'}
          >
            <div>
              <label className={labelCls}>Display Name *</label>
              <input
                className={inputCls}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. LED Hall A"
                required
              />
            </div>
            <div>
              <label className={labelCls}>Display Mode</label>
              <select
                className={inputCls}
                value={form.mode}
                onChange={(e) =>
                  setForm({ ...form, mode: e.target.value as ScoreboardDisplay['mode'] })
                }
              >
                {MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Match (single mode)</label>
              <select
                className={inputCls}
                value={form.matchId}
                onChange={(e) => setForm({ ...form, matchId: e.target.value })}
                disabled={form.mode !== 'single'}
              >
                <option value="">Auto (first live)</option>
                {matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    #{m.matchNumber} {m.sideALabel} vs {m.sideBLabel}
                  </option>
                ))}
              </select>
            </div>
            <button className={btnPrimary} type="submit">
              <HiOutlineTv className="w-4 h-4" /> Create Display
            </button>
          </form>

          {displays.length === 0 ? (
            <EmptyState message="No displays yet. Create one and open its URL fullscreen on the TV." />
          ) : (
            displays.map((d) => (
              <div key={d.id} className={cardCls + ' flex flex-col gap-3'}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-white font-semibold">{d.name}</h3>
                    <p className="text-xs text-dark-text-tertiary">
                      Mode: {MODES.find((m) => m.value === d.mode)?.label ?? d.mode} ·{' '}
                      {d.isActive ? 'Active' : 'Inactive'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      className={btnGhost + ' !py-1.5 text-xs'}
                      onClick={() => {
                        void navigator.clipboard?.writeText(publicUrl(d.token));
                        setNotice('Public URL copied to clipboard.');
                      }}
                    >
                      <HiOutlineClipboard className="w-4 h-4" /> Copy URL
                    </button>
                    <a
                      className={btnGhost + ' !py-1.5 text-xs'}
                      href={publicUrl(d.token)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <HiOutlineArrowTopRightOnSquare className="w-4 h-4" /> Open TV View
                    </a>
                    <button
                      className={btnGhost + ' !py-1.5 text-xs'}
                      onClick={() => toggleActive(d)}
                    >
                      {d.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                    <button className={btnGhost + ' !py-1.5 text-xs'} onClick={() => regen(d)}>
                      <HiOutlineKey className="w-4 h-4" /> New Token
                    </button>
                    <button className={btnDanger + ' !py-1.5 text-xs'} onClick={() => remove(d)}>
                      Delete
                    </button>
                  </div>
                </div>
                <code className="block rounded-lg bg-dark-surface-tertiary border border-dark-border px-3 py-2 text-xs text-primary-300 break-all">
                  {publicUrl(d.token)}
                </code>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
