import { useCallback, useEffect, useState } from 'react';
import { HiOutlinePlus, HiOutlineTrash } from 'react-icons/hi2';
import {
  competitionApi,
  type CompetitionTeam,
  type CompetitionParticipant,
} from '@/api/competition';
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
  cardCls,
  thCls,
  tdCls,
  ImportFromFile,
  pickField,
} from './shared';

export default function TeamsParticipantsPage() {
  const { competitions } = useCompetitions();
  const { competitionId, setCompetitionId } = useSelectedCompetition();
  const [teams, setTeams] = useState<CompetitionTeam[]>([]);
  const [participants, setParticipants] = useState<CompetitionParticipant[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'teams' | 'participants'>('teams');

  const [teamForm, setTeamForm] = useState({ name: '', department: '', captainName: '' });
  const [pForm, setPForm] = useState({ name: '', department: '', gender: '', teamId: '' });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!competitionId) return;
    setLoading(true);
    try {
      const [t, p] = await Promise.all([
        competitionApi.teams.list(competitionId),
        competitionApi.participants.list(competitionId),
      ]);
      setTeams(t.data ?? []);
      setParticipants(p.data ?? []);
      setError('');
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load teams/participants');
    } finally {
      setLoading(false);
    }
  }, [competitionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const addTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!competitionId) return;
    setSaving(true);
    try {
      await competitionApi.teams.create(competitionId, {
        name: teamForm.name,
        department: teamForm.department || undefined,
        captainName: teamForm.captainName || undefined,
      });
      setTeamForm({ name: '', department: '', captainName: '' });
      await load();
    } catch (err: any) {
      setError(err?.message ?? 'Failed to add team');
    } finally {
      setSaving(false);
    }
  };

  const addParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!competitionId) return;
    setSaving(true);
    try {
      await competitionApi.participants.create(competitionId, {
        name: pForm.name,
        department: pForm.department || undefined,
        gender: pForm.gender || undefined,
        teamId: pForm.teamId || null,
      });
      setPForm({ name: '', department: '', gender: '', teamId: '' });
      await load();
    } catch (err: any) {
      setError(err?.message ?? 'Failed to add participant');
    } finally {
      setSaving(false);
    }
  };

  const removeTeam = async (id: string) => {
    if (!competitionId || !window.confirm('Delete this team?')) return;
    await competitionApi.teams
      .remove(competitionId, id)
      .catch((e) => setError(e?.message ?? 'Delete failed'));
    await load();
  };

  const removeParticipant = async (id: string) => {
    if (!competitionId || !window.confirm('Delete this participant?')) return;
    await competitionApi.participants
      .remove(competitionId, id)
      .catch((e) => setError(e?.message ?? 'Delete failed'));
    await load();
  };

  const assignTeam = async (participantId: string, teamId: string) => {
    if (!competitionId) return;
    await competitionApi.participants
      .update(competitionId, participantId, { teamId: teamId || null })
      .catch((e) => setError(e?.message ?? 'Assign failed'));
    await load();
  };

  return (
    <div>
      <PageHeader
        title="Teams & Participants"
        subtitle="Register teams, assign members/departments, and manage individual participants"
      >
        <CompetitionPicker
          competitions={competitions}
          value={competitionId}
          onChange={setCompetitionId}
        />
      </PageHeader>

      <ErrorBanner error={error} />

      {!competitionId ? (
        <EmptyState message="Select a competition first (create one under Competition Events)." />
      ) : loading ? (
        <div className="text-center py-20 text-dark-text-tertiary">Loading…</div>
      ) : (
        <>
          <div className="flex gap-2 mb-4">
            <button
              className={tab === 'teams' ? btnPrimary : btnGhost}
              onClick={() => setTab('teams')}
            >
              Teams ({teams.length})
            </button>
            <button
              className={tab === 'participants' ? btnPrimary : btnGhost}
              onClick={() => setTab('participants')}
            >
              Participants ({participants.length})
            </button>
          </div>

          {tab === 'teams' && (
            <>
              <form
                onSubmit={addTeam}
                className={cardCls + ' mb-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-end'}
              >
                <div>
                  <label className={labelCls}>Team Name *</label>
                  <input
                    className={inputCls}
                    value={teamForm.name}
                    onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className={labelCls}>Department</label>
                  <input
                    className={inputCls}
                    value={teamForm.department}
                    onChange={(e) => setTeamForm({ ...teamForm, department: e.target.value })}
                  />
                </div>
                <div>
                  <label className={labelCls}>Captain</label>
                  <input
                    className={inputCls}
                    value={teamForm.captainName}
                    onChange={(e) => setTeamForm({ ...teamForm, captainName: e.target.value })}
                  />
                </div>
                <button className={btnPrimary} disabled={saving}>
                  <HiOutlinePlus className="w-4 h-4" /> Add Team
                </button>
              </form>

              <ImportFromFile
                title="Import Teams (Excel/CSV)"
                description="Kolom: name (wajib), department, captainName. Tim yang sudah ada dilewati otomatis."
                templateCsv={
                  'name,department,captainName\nAlpha,Operasi,Budi Santoso\nBeta,Finance,Siti Rahayu\n'
                }
                templateFileName="template-teams.csv"
                parseRow={(r) => {
                  const name = pickField(r, ['name', 'team', 'teamname', 'nama', 'tim']);
                  if (!name) return { data: {}, error: 'name kosong' };
                  return {
                    data: {
                      name,
                      department: pickField(r, ['department', 'dept', 'divisi']) || undefined,
                      captainName: pickField(r, ['captainname', 'captain', 'kapten']) || undefined,
                    },
                  };
                }}
                onImport={async (rows) =>
                  (await competitionApi.teams.import(competitionId!, rows)).data
                }
                onDone={load}
              />

              <div className={cardCls + ' !p-0 overflow-x-auto'}>
                <table className="w-full">
                  <thead className="border-b border-dark-border">
                    <tr>
                      <th className={thCls}>Team</th>
                      <th className={thCls}>Department</th>
                      <th className={thCls}>Captain</th>
                      <th className={thCls}>Members</th>
                      <th className={thCls}>Status</th>
                      <th className={thCls} />
                    </tr>
                  </thead>
                  <tbody>
                    {teams.map((t) => (
                      <tr key={t.id} className="border-b border-dark-border/50">
                        <td className={tdCls + ' text-white font-medium'}>{t.name}</td>
                        <td className={tdCls}>{t.department ?? '—'}</td>
                        <td className={tdCls}>{t.captainName ?? '—'}</td>
                        <td className={tdCls}>
                          {t._count?.participants ??
                            participants.filter((p) => p.teamId === t.id).length}
                        </td>
                        <td className={tdCls}>{t.status}</td>
                        <td className={tdCls}>
                          <button
                            className="text-danger-400 hover:text-danger-300"
                            onClick={() => removeTeam(t.id)}
                          >
                            <HiOutlineTrash className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {teams.length === 0 && (
                      <tr>
                        <td className={tdCls} colSpan={6}>
                          No teams yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {tab === 'participants' && (
            <>
              <form
                onSubmit={addParticipant}
                className={cardCls + ' mb-4 grid grid-cols-1 md:grid-cols-5 gap-3 items-end'}
              >
                <div>
                  <label className={labelCls}>Name *</label>
                  <input
                    className={inputCls}
                    value={pForm.name}
                    onChange={(e) => setPForm({ ...pForm, name: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className={labelCls}>Department</label>
                  <input
                    className={inputCls}
                    value={pForm.department}
                    onChange={(e) => setPForm({ ...pForm, department: e.target.value })}
                  />
                </div>
                <div>
                  <label className={labelCls}>Gender</label>
                  <select
                    className={inputCls}
                    value={pForm.gender}
                    onChange={(e) => setPForm({ ...pForm, gender: e.target.value })}
                  >
                    <option value="">—</option>
                    <option value="M">Male</option>
                    <option value="F">Female</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Team (optional)</label>
                  <select
                    className={inputCls}
                    value={pForm.teamId}
                    onChange={(e) => setPForm({ ...pForm, teamId: e.target.value })}
                  >
                    <option value="">Individual / unassigned</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button className={btnPrimary} disabled={saving}>
                  <HiOutlinePlus className="w-4 h-4" /> Add Participant
                </button>
              </form>

              <ImportFromFile
                title="Import Participants (Excel/CSV)"
                description="Kolom: name (wajib), department, gender, team. Nama tim yang belum ada akan dibuat otomatis."
                templateCsv={
                  'name,department,gender,team\nBudi Santoso,Operasi,M,Alpha\nSiti Rahayu,Finance,F,Beta\n'
                }
                templateFileName="template-participants.csv"
                parseRow={(r) => {
                  const name = pickField(r, ['name', 'nama', 'participant', 'player', 'peserta']);
                  if (!name) return { data: {}, error: 'name kosong' };
                  return {
                    data: {
                      name,
                      department: pickField(r, ['department', 'dept', 'divisi']) || undefined,
                      gender:
                        pickField(r, ['gender', 'sex', 'jeniskelamin', 'kelamin']) || undefined,
                      teamName: pickField(r, ['team', 'teamname', 'tim']) || undefined,
                    },
                  };
                }}
                onImport={async (rows) =>
                  (await competitionApi.participants.import(competitionId!, rows)).data
                }
                onDone={load}
              />

              <div className={cardCls + ' !p-0 overflow-x-auto'}>
                <table className="w-full">
                  <thead className="border-b border-dark-border">
                    <tr>
                      <th className={thCls}>Participant</th>
                      <th className={thCls}>Department</th>
                      <th className={thCls}>Team</th>
                      <th className={thCls}>Status</th>
                      <th className={thCls} />
                    </tr>
                  </thead>
                  <tbody>
                    {participants.map((p) => (
                      <tr key={p.id} className="border-b border-dark-border/50">
                        <td className={tdCls + ' text-white font-medium'}>{p.name}</td>
                        <td className={tdCls}>{p.department ?? '—'}</td>
                        <td className={tdCls}>
                          <select
                            className="rounded-lg bg-dark-surface-tertiary border border-dark-border px-2 py-1 text-xs text-white"
                            value={p.teamId ?? ''}
                            onChange={(e) => assignTeam(p.id, e.target.value)}
                          >
                            <option value="">— Unassigned —</option>
                            {teams.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className={tdCls}>{p.status}</td>
                        <td className={tdCls}>
                          <button
                            className="text-danger-400 hover:text-danger-300"
                            onClick={() => removeParticipant(p.id)}
                          >
                            <HiOutlineTrash className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {participants.length === 0 && (
                      <tr>
                        <td className={tdCls} colSpan={5}>
                          No participants yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
