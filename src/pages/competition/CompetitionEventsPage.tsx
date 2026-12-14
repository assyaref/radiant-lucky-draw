import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { HiOutlinePlus } from 'react-icons/hi2';
import {
  competitionApi,
  type CompetitionData,
  type DashboardSummary,
  type SportType,
} from '@/api/competition';
import {
  PageHeader,
  ErrorBanner,
  EmptyState,
  SPORT_LABELS,
  statusBadge,
  inputCls,
  labelCls,
  btnPrimary,
  btnGhost,
  cardCls,
  useSelectedCompetition,
} from './shared';

import { HiOutlineTrash } from 'react-icons/hi2';

const PRESETS: Record<SportType, string> = {
  futsal: JSON.stringify(
    {
      futsal: {
        halves: 2,
        halfDurationMin: 20,
        breakDurationMin: 5,
        extraTimeMin: 5,
        penaltyShootout: true,
        allowDraw: false,
        maxFoulsPerHalf: 5,
      },
      leaguePoints: { win: 3, draw: 1, loss: 0 },
      rankingCriteria: ['points', 'wins', 'goalDifference', 'goalsFor'],
    },
    null,
    2,
  ),
  table_tennis: JSON.stringify(
    {
      tableTennis: { bestOf: 5, pointsPerGame: 11, serviceEveryPoints: 2 },
      rankingCriteria: ['wins', 'setsDifference', 'pointDifference'],
    },
    null,
    2,
  ),
  badminton: JSON.stringify(
    {
      badminton: {
        bestOf: 3,
        pointsPerGame: 21,
        cap: 30,
        changeEndsAt: 11,
        changeEndsDecidingOnly: true,
      },
      rankingCriteria: ['wins', 'setsDifference', 'pointDifference'],
    },
    null,
    2,
  ),
  custom: JSON.stringify(
    {
      custom: {
        mode: 'points',
        pointsPerEvent: 1,
        targetScore: 0,
        winMargin: 1,
        allowDraw: true,
        penaltyPoints: 1,
        bonusPoints: 1,
      },
      leaguePoints: { win: 3, draw: 1, loss: 0 },
      rankingCriteria: ['points', 'wins', 'pointDifference'],
    },
    null,
    2,
  ),
};

interface FormState {
  name: string;
  description: string;
  sportType: SportType;
  category: string;
  format: string;
  mode: 'team' | 'individual';
  status: string;
  competitionDate: string;
  venue: string;
  numCourts: number;
  logoUrl: string;
  bannerUrl: string;
  rulesText: string;
}

const emptyForm = (sport: SportType = 'futsal'): FormState => ({
  name: '',
  description: '',
  sportType: sport,
  category: 'general',
  format: 'single_elimination',
  mode: 'team',
  status: 'draft',
  competitionDate: '',
  venue: '',
  numCourts: 1,
  logoUrl: '',
  bannerUrl: '',
  rulesText: PRESETS[sport],
});

export default function CompetitionEventsPage() {
  const navigate = useNavigate();
  const { setCompetitionId } = useSelectedCompetition();
  const [competitions, setCompetitions] = useState<CompetitionData[]>([]);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, sum] = await Promise.all([
        competitionApi.list({ limit: 200 }),
        competitionApi.dashboard().catch(() => null),
      ]);
      setCompetitions(list.data ?? []);
      setSummary(sum?.data ?? null);
      setError('');
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load competitions');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const set = (patch: Partial<FormState>) => {
    setForm((f) => {
      const next = { ...f, ...patch };
      if (patch.sportType && patch.sportType !== f.sportType && !editingId) {
        next.rulesText = PRESETS[patch.sportType];
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let rules: Record<string, any> = {};
    if (form.rulesText.trim()) {
      try {
        rules = JSON.parse(form.rulesText);
      } catch {
        setError('Scoring rules JSON is invalid');
        return;
      }
    }
    const payload: Partial<CompetitionData> = {
      name: form.name,
      description: form.description || undefined,
      sportType: form.sportType,
      category: form.category,
      format: form.format,
      mode: form.mode,
      status: form.status,
      competitionDate: form.competitionDate || null,
      venue: form.venue || undefined,
      numCourts: Number(form.numCourts),
      logoUrl: form.logoUrl || undefined,
      bannerUrl: form.bannerUrl || undefined,
      rules,
    };
    setSaving(true);
    try {
      if (editingId) {
        await competitionApi.update(editingId, payload);
      } else {
        const res = await competitionApi.create(payload);
        if (res.data?.id) setCompetitionId(res.data.id);
      }
      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm());
      await load();
    } catch (err: any) {
      setError(err?.message ?? 'Failed to save competition');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (c: CompetitionData) => {
    setEditingId(c.id);
    setForm({
      name: c.name,
      description: c.description ?? '',
      sportType: c.sportType,
      category: c.category ?? 'general',
      format: c.format ?? 'single_elimination',
      mode: c.mode ?? 'team',
      status: c.status ?? 'draft',
      competitionDate: c.competitionDate ? c.competitionDate.slice(0, 10) : '',
      venue: c.venue ?? '',
      numCourts: c.numCourts ?? 1,
      logoUrl: c.logoUrl ?? '',
      bannerUrl: c.bannerUrl ?? '',
      rulesText: JSON.stringify(c.rules ?? {}, null, 2),
    });
    setShowForm(true);
  };

  const handleDelete = async (id: string) => {
    if (
      !window.confirm(
        'Delete this competition? Its teams and matches will be hidden (soft delete).',
      )
    )
      return;
    try {
      await competitionApi.remove(id);
      await load();
    } catch (err: any) {
      setError(err?.message ?? 'Failed to delete');
    }
  };

  const openSection = (c: CompetitionData, section: string) => {
    setCompetitionId(c.id);
    navigate(`/operator/competition/${section}?competitionId=${c.id}`);
  };

  const stats = summary
    ? [
        { label: 'Competitions', value: summary.totalCompetitions },
        { label: 'Teams', value: summary.totalTeams },
        { label: 'Participants', value: summary.totalParticipants },
        { label: 'Live Matches', value: summary.liveMatches },
        { label: 'Completed', value: summary.completedMatches },
        { label: 'Upcoming', value: summary.upcomingMatches },
      ]
    : [];

  return (
    <div>
      <PageHeader
        title="Competition Events"
        subtitle="Create and configure futsal, table tennis, badminton, and custom competitions"
      >
        <button
          className={btnPrimary}
          onClick={() => {
            setEditingId(null);
            setForm(emptyForm());
            setShowForm(true);
          }}
        >
          <HiOutlinePlus className="w-4 h-4" /> New Competition
        </button>
      </PageHeader>

      <ErrorBanner error={error} />

      {stats.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-5">
          {stats.map((s) => (
            <div key={s.label} className={cardCls + ' !p-4'}>
              <p className="text-2xl font-bold text-white">{s.value}</p>
              <p className="text-[11px] uppercase tracking-wider text-dark-text-tertiary">
                {s.label}
              </p>
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <div className="text-center py-20 text-dark-text-tertiary">Loading competitions...</div>
      ) : competitions.length === 0 ? (
        <EmptyState message="No competitions yet. Create your first competition event." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {competitions.map((c, i) => (
            <motion.div
              key={c.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              className="rounded-xl border border-dark-border bg-dark-surface-secondary overflow-hidden"
            >
              {c.bannerUrl && <img src={c.bannerUrl} alt="" className="h-28 w-full object-cover" />}
              <div className="p-5">
                <div className="flex items-start justify-between gap-2 mb-1">
                  <h3 className="text-white font-semibold text-lg truncate">{c.name}</h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 ${statusBadge(c.status)}`}
                  >
                    {c.status}
                  </span>
                </div>
                <p className="text-dark-text-tertiary text-xs mb-3">
                  {SPORT_LABELS[c.sportType] ?? c.sportType} · {c.format?.replace(/_/g, ' ')} ·{' '}
                  {c.mode} · {c.category}
                </p>
                {c.description && (
                  <p className="text-dark-text-secondary text-sm mb-3 line-clamp-2">
                    {c.description}
                  </p>
                )}
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-dark-text-tertiary mb-4">
                  <span>🏟 {c.venue ?? '—'}</span>
                  <span>📅 {c.competitionDate ? c.competitionDate.slice(0, 10) : '—'}</span>
                  <span>👥 {c._count?.teams ?? c._counts?.teams ?? 0} teams</span>
                  <span>🎮 {c._count?.matches ?? c._counts?.matches ?? 0} matches</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    className={btnGhost + ' !py-1.5 text-xs'}
                    onClick={() => openSection(c, 'teams')}
                  >
                    Teams & Participants
                  </button>
                  <button
                    className={btnGhost + ' !py-1.5 text-xs'}
                    onClick={() => openSection(c, 'matches')}
                  >
                    Matches
                  </button>
                  <button
                    className={btnGhost + ' !py-1.5 text-xs'}
                    onClick={() => openSection(c, 'score')}
                  >
                    Score
                  </button>
                  <button
                    className={btnGhost + ' !py-1.5 text-xs'}
                    onClick={() => openSection(c, 'leaderboard')}
                  >
                    Leaderboard
                  </button>
                </div>
              </div>
              <div className="flex border-t border-dark-border">
                <button
                  onClick={() => handleEdit(c)}
                  className="flex-1 py-2.5 text-sm text-dark-text-secondary hover:text-white hover:bg-dark-surface-tertiary transition-colors"
                >
                  Edit
                </button>
                <button
                  onClick={() => handleDelete(c.id)}
                  className="flex-1 py-2.5 text-sm text-danger-400 hover:text-danger-300 hover:bg-danger-500/10 transition-colors flex items-center justify-center gap-1 border-l border-dark-border"
                >
                  <HiOutlineTrash className="w-4 h-4" /> Delete
                </button>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      <AnimatePresence>
        {showForm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto"
            onClick={() => setShowForm(false)}
          >
            <motion.form
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-2xl rounded-2xl border border-dark-border bg-dark-surface-secondary p-6 shadow-2xl my-8"
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSubmit}
            >
              <h2 className="text-lg font-semibold text-white mb-4">
                {editingId ? 'Edit Competition' : 'New Competition'}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className={labelCls}>Competition Name *</label>
                  <input
                    className={inputCls}
                    value={form.name}
                    onChange={(e) => set({ name: e.target.value })}
                    required
                    placeholder="e.g. Radiant Cup 2026 — Futsal"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className={labelCls}>Description</label>
                  <textarea
                    className={inputCls}
                    rows={2}
                    value={form.description}
                    onChange={(e) => set({ description: e.target.value })}
                  />
                </div>
                <div>
                  <label className={labelCls}>Sport Type</label>
                  <select
                    className={inputCls}
                    value={form.sportType}
                    onChange={(e) => set({ sportType: e.target.value as SportType })}
                  >
                    <option value="futsal">Futsal</option>
                    <option value="table_tennis">Table Tennis</option>
                    <option value="badminton">Badminton</option>
                    <option value="custom">Custom Game</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Format</label>
                  <select
                    className={inputCls}
                    value={form.format}
                    onChange={(e) => set({ format: e.target.value })}
                  >
                    <option value="single_elimination">Single Elimination</option>
                    <option value="double_elimination">Double Elimination</option>
                    <option value="round_robin">Round Robin</option>
                    <option value="group_stage">Group Stage</option>
                    <option value="knockout">Knockout</option>
                    <option value="friendly">Friendly Match</option>
                    <option value="custom">Custom Format</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Category</label>
                  <input
                    className={inputCls}
                    value={form.category}
                    onChange={(e) => set({ category: e.target.value })}
                    placeholder="e.g. internal, department"
                  />
                </div>
                <div>
                  <label className={labelCls}>Mode</label>
                  <select
                    className={inputCls}
                    value={form.mode}
                    onChange={(e) => set({ mode: e.target.value as 'team' | 'individual' })}
                  >
                    <option value="team">Team</option>
                    <option value="individual">Individual</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Event Date</label>
                  <input
                    type="date"
                    className={inputCls}
                    value={form.competitionDate}
                    onChange={(e) => set({ competitionDate: e.target.value })}
                  />
                </div>
                <div>
                  <label className={labelCls}>Venue</label>
                  <input
                    className={inputCls}
                    value={form.venue}
                    onChange={(e) => set({ venue: e.target.value })}
                    placeholder="Venue / hall"
                  />
                </div>
                <div>
                  <label className={labelCls}>Number of Courts</label>
                  <input
                    type="number"
                    min={1}
                    max={64}
                    className={inputCls}
                    value={form.numCourts}
                    onChange={(e) => set({ numCourts: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <label className={labelCls}>Status</label>
                  <select
                    className={inputCls}
                    value={form.status}
                    onChange={(e) => set({ status: e.target.value })}
                  >
                    <option value="draft">Draft</option>
                    <option value="registration">Registration</option>
                    <option value="ongoing">Ongoing</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Logo URL</label>
                  <input
                    className={inputCls}
                    value={form.logoUrl}
                    onChange={(e) => set({ logoUrl: e.target.value })}
                    placeholder="https://…"
                  />
                </div>
                <div>
                  <label className={labelCls}>Banner URL</label>
                  <input
                    className={inputCls}
                    value={form.bannerUrl}
                    onChange={(e) => set({ bannerUrl: e.target.value })}
                    placeholder="https://…"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className={labelCls}>Scoring Configuration (JSON rules)</label>
                  <textarea
                    className={inputCls + ' font-mono text-xs'}
                    rows={7}
                    value={form.rulesText}
                    onChange={(e) => set({ rulesText: e.target.value })}
                  />
                  <p className="text-[11px] text-dark-text-tertiary mt-1">
                    Custom games: set <span className="font-mono">custom.mode</span> to points /
                    rounds / timer / judge, plus targetScore, winMargin, penaltyPoints, bonusPoints,
                    maxScore as needed — no code changes required.
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2 mt-6">
                <button type="button" className={btnGhost} onClick={() => setShowForm(false)}>
                  Cancel
                </button>
                <button type="submit" className={btnPrimary} disabled={saving}>
                  {saving ? 'Saving…' : editingId ? 'Save Changes' : 'Create Competition'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
