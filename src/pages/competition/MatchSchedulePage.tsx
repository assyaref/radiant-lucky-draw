import { useCallback, useEffect, useMemo, useState } from 'react';
import { HiOutlinePlus, HiOutlineTrash } from 'react-icons/hi2';
import {
  competitionApi,
  type CompetitionCourt,
  type CompetitionMatch,
  type CompetitionParticipant,
  type CompetitionTeam,
} from '@/api/competition';
import {
  PageHeader,
  ErrorBanner,
  EmptyState,
  CompetitionPicker,
  useCompetitions,
  useSelectedCompetition,
  statusBadge,
  inputCls,
  labelCls,
  btnPrimary,
  btnGhost,
  cardCls,
  ImportFromFile,
  pickField,
} from './shared';

export default function MatchSchedulePage() {
  const { competitions } = useCompetitions();
  const { competitionId, setCompetitionId } = useSelectedCompetition();
  const competition = competitions.find((c) => c.id === competitionId) ?? null;
  const isTeam = competition?.mode !== 'individual';

  const [courts, setCourts] = useState<CompetitionCourt[]>([]);
  const [teams, setTeams] = useState<CompetitionTeam[]>([]);
  const [participants, setParticipants] = useState<CompetitionParticipant[]>([]);
  const [matches, setMatches] = useState<CompetitionMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [courtName, setCourtName] = useState('');
  const [form, setForm] = useState({
    sideAId: '',
    sideBId: '',
    courtId: '',
    round: 1,
    bracketLabel: '',
    scheduledAt: '',
  });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const load = useCallback(async () => {
    if (!competitionId) return;
    setLoading(true);
    try {
      const [c, t, p, m] = await Promise.all([
        competitionApi.courts.list(competitionId),
        competitionApi.teams.list(competitionId),
        competitionApi.participants.list(competitionId),
        competitionApi.matches.listByCompetition(competitionId, { limit: 200 }),
      ]);
      setCourts(c.data ?? []);
      setTeams(t.data ?? []);
      setParticipants(p.data ?? []);
      setMatches(m.data ?? []);
      setError('');
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load schedule');
    } finally {
      setLoading(false);
    }
  }, [competitionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const sides = isTeam ? teams : participants;

  const addCourt = async () => {
    if (!competitionId || !courtName.trim()) return;
    await competitionApi.courts
      .create(competitionId, { name: courtName.trim(), sortOrder: courts.length + 1 })
      .catch((e) => setError(e?.message ?? 'Failed to add court'));
    setCourtName('');
    await load();
  };

  const removeCourt = async (id: string) => {
    if (!competitionId) return;
    await competitionApi.courts
      .remove(competitionId, id)
      .catch((e) => setError(e?.message ?? 'Delete failed'));
    await load();
  };

  const createMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!competitionId || !form.sideAId || !form.sideBId) return;
    try {
      await competitionApi.matches.create(competitionId, {
        round: Number(form.round),
        bracketLabel: form.bracketLabel || undefined,
        courtId: form.courtId || null,
        scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : null,
        ...(isTeam
          ? { teamAId: form.sideAId, teamBId: form.sideBId }
          : { participantAId: form.sideAId, participantBId: form.sideBId }),
      });
      setNotice('Match created.');
      await load();
    } catch (err: any) {
      setError(err?.message ?? 'Failed to create match');
    }
  };

  const generate = async (format: 'single_elimination' | 'round_robin') => {
    if (!competitionId) return;
    const label = format === 'single_elimination' ? 'single elimination' : 'round robin';
    if (
      matches.length > 0 &&
      !window.confirm(`Generate ${label} fixtures? Existing matches will be replaced (force).`)
    )
      return;
    try {
      const res = await competitionApi.matches.generateFixtures(
        competitionId,
        format,
        matches.length > 0,
      );
      setNotice(`Generated ${res.data.generated} ${label} matches.`);
      await load();
    } catch (err: any) {
      setError(err?.message ?? 'Failed to generate fixtures');
    }
  };

  const filtered = useMemo(
    () =>
      matches.filter(
        (m) =>
          (!statusFilter || m.status === statusFilter) &&
          (!search ||
            `${m.sideALabel} ${m.sideBLabel}`.toLowerCase().includes(search.toLowerCase())),
      ),
    [matches, search, statusFilter],
  );

  const grouped = useMemo(() => {
    const map = new Map<number, CompetitionMatch[]>();
    for (const m of filtered) {
      const list = map.get(m.round) ?? [];
      list.push(m);
      map.set(m.round, list);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [filtered]);

  return (
    <div>
      <PageHeader title="Match Schedule" subtitle="Courts, fixtures, brackets and kick-off times">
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
          <div className={cardCls}>
            <h3 className="text-white font-semibold mb-3">Courts / Tables</h3>
            <div className="flex flex-wrap gap-2 mb-3">
              {courts.map((c) => (
                <span
                  key={c.id}
                  className="inline-flex items-center gap-2 rounded-full border border-dark-border bg-dark-surface-tertiary px-3 py-1 text-xs text-white"
                >
                  {c.name}
                  <button
                    className="text-danger-400 hover:text-danger-300"
                    onClick={() => removeCourt(c.id)}
                  >
                    <HiOutlineTrash className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
              {courts.length === 0 && (
                <span className="text-sm text-dark-text-tertiary">
                  No courts yet — the competition default courts were created with it.
                </span>
              )}
            </div>
            <div className="flex gap-2 max-w-md">
              <input
                className={inputCls}
                placeholder="New court name"
                value={courtName}
                onChange={(e) => setCourtName(e.target.value)}
              />
              <button className={btnGhost} onClick={addCourt}>
                Add
              </button>
            </div>
          </div>

          <div className={cardCls}>
            <h3 className="text-white font-semibold mb-3">Generate Fixtures</h3>
            <div className="flex flex-wrap gap-2">
              <button className={btnPrimary} onClick={() => generate('single_elimination')}>
                Single Elimination Bracket
              </button>
              <button className={btnGhost} onClick={() => generate('round_robin')}>
                Round Robin
              </button>
              <span className="text-xs text-dark-text-tertiary self-center">
                Uses registered {isTeam ? 'teams' : 'participants'} in order (
                {isTeam ? teams.length : participants.length}). Winners auto-advance through the
                bracket.
              </span>
            </div>
          </div>

          <form
            onSubmit={createMatch}
            className={cardCls + ' grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-3 items-end'}
          >
            <div>
              <label className={labelCls}>Side A *</label>
              <select
                className={inputCls}
                value={form.sideAId}
                onChange={(e) => setForm({ ...form, sideAId: e.target.value })}
                required
              >
                <option value="">Select</option>
                {sides.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Side B *</label>
              <select
                className={inputCls}
                value={form.sideBId}
                onChange={(e) => setForm({ ...form, sideBId: e.target.value })}
                required
              >
                <option value="">Select</option>
                {sides.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Court</label>
              <select
                className={inputCls}
                value={form.courtId}
                onChange={(e) => setForm({ ...form, courtId: e.target.value })}
              >
                <option value="">—</option>
                {courts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Round</label>
              <input
                type="number"
                min={1}
                className={inputCls}
                value={form.round}
                onChange={(e) => setForm({ ...form, round: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className={labelCls}>Label</label>
              <input
                className={inputCls}
                value={form.bracketLabel}
                onChange={(e) => setForm({ ...form, bracketLabel: e.target.value })}
                placeholder="e.g. Semifinal"
              />
            </div>
            <div>
              <label className={labelCls}>Start Time</label>
              <input
                type="datetime-local"
                className={inputCls}
                value={form.scheduledAt}
                onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })}
              />
            </div>
            <button className={btnPrimary + ' md:col-span-3 xl:col-span-1'} type="submit">
              <HiOutlinePlus className="w-4 h-4" /> Create Match
            </button>
          </form>

          <ImportFromFile
            title="Import Matches (Excel/CSV)"
            description="Kolom: sideA & sideB (wajib — nama tim/peserta), round, matchNumber, court, scheduledAt (ISO), label. Tim yang belum ada akan dibuat otomatis."
            templateCsv={
              'sideA,sideB,round,matchNumber,court,scheduledAt,label\nAlpha,Beta,1,1,Court 1,2026-12-20T09:00,Semifinal\nGamma,Delta,1,2,Court 1,2026-12-20T10:00,Semifinal\n'
            }
            templateFileName="template-matches.csv"
            parseRow={(r) => {
              const sideA = pickField(r, ['sidea', 'teama', 'home', 'team1', 'tima']);
              const sideB = pickField(r, ['sideb', 'teamb', 'away', 'team2', 'timb']);
              if (!sideA || !sideB) return { data: {}, error: 'sideA/sideB kosong' };
              const roundRaw = pickField(r, ['round', 'ronde', 'babak']);
              const numRaw = pickField(r, ['matchnumber', 'matchno', 'nomor']);
              return {
                data: {
                  sideA,
                  sideB,
                  round: roundRaw ? Number(roundRaw) : undefined,
                  matchNumber: numRaw ? Number(numRaw) : undefined,
                  courtName: pickField(r, ['court', 'courtname', 'lapangan', 'field']) || undefined,
                  scheduledAt:
                    pickField(r, ['scheduledat', 'scheduled', 'jadwal', 'waktu', 'datetime']) ||
                    undefined,
                  bracketLabel: pickField(r, ['label', 'bracketlabel', 'keterangan']) || undefined,
                },
              };
            }}
            onImport={async (rows) =>
              (await competitionApi.matches.import(competitionId!, rows)).data
            }
            onDone={load}
          />

          <div className="flex flex-wrap gap-2">
            <input
              className={inputCls + ' !w-64'}
              placeholder="Search teams…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className={inputCls + ' !w-44'}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              {['scheduled', 'ready', 'live', 'paused', 'finished', 'cancelled'].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {grouped.length === 0 ? (
            <EmptyState message="No matches yet — generate fixtures or create a match manually." />
          ) : (
            grouped.map(([round, ms]) => (
              <div key={round} className={cardCls + ' !p-0 overflow-hidden'}>
                <div className="px-4 py-3 border-b border-dark-border flex items-center justify-between">
                  <h3 className="text-white font-semibold">Round {round}</h3>
                  <span className="text-xs text-dark-text-tertiary">{ms.length} matches</span>
                </div>
                <div className="divide-y divide-dark-border/60">
                  {ms.map((m) => (
                    <div key={m.id} className="px-4 py-3 flex flex-wrap items-center gap-3">
                      <span className="text-xs text-dark-text-tertiary w-16">#{m.matchNumber}</span>
                      <span className="text-sm text-white font-medium flex-1 min-w-[160px]">
                        {m.sideALabel} <span className="text-dark-text-tertiary">vs</span>{' '}
                        {m.sideBLabel}
                      </span>
                      <span className="text-sm text-dark-text-secondary">
                        {m.setsA > 0 || m.setsB > 0 ? `${m.setsA}–${m.setsB} · ` : ''}
                        {m.scoreA}–{m.scoreB}
                      </span>
                      <span className="text-xs text-dark-text-tertiary">{m.courtName ?? '—'}</span>
                      <span className="text-xs text-dark-text-tertiary">
                        {m.scheduledAt ? new Date(m.scheduledAt).toLocaleString() : '—'}
                      </span>
                      {m.bracketLabel && (
                        <span className="text-xs text-dark-text-tertiary">{m.bracketLabel}</span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${statusBadge(m.status)}`}
                      >
                        {m.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
