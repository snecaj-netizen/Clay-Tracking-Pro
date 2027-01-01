import React, { useState, useMemo, useCallback } from 'react';
import SocietySearch from '../SocietySearch';
import { useAdmin } from '../../contexts/AdminContext';
import { useUI } from '../../contexts/UIContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { Discipline, getDisciplineAcronym, normalizeDiscipline } from '../../types';

interface TeamManagementProps {
  currentUser: any;
  token: string;
  fetchAllResults: () => void;
}

interface TeamAccordionRowProps {
  team: any;
  isExpanded: boolean;
  onToggleExpand: () => void;
  editingScore: any;
  onSetEditingScore: (score: any) => void;
  onUpdateScore: (teamId: number, userId: number, score: number) => void;
  onSetSelectedTeamForSheet: (team: any, action?: 'print' | 'download') => void;
  onEditTeam: (team: any) => void;
  onDeleteTeam: (id: number) => void;
  onSendTeam?: (id: number) => void;
  onWithdrawTeam?: (id: number) => void;
  canPrintDownload: boolean;
  canSendWithdraw: boolean;
}

const getTeamTypeBadgeLabel = (type?: string) => {
  if (!type) return '';
  if (type === 'A' || type.includes('(A)') || type.includes('_A')) return 'Squadra A';
  if (type === 'B' || type.includes('(B)') || type.includes('_B')) return 'Squadra B';
  return type;
};

const extractYear = (dateStr?: string | null): string => {
  if (!dateStr) return '';
  const trimmed = String(dateStr).trim();
  const isoMatch = /^(\d{4})/.exec(trimmed);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(trimmed);
  return isNaN(parsed.getTime()) ? '' : String(parsed.getFullYear());
};

const formatDateShort = (dateStr?: string | null): string => {
  if (!dateStr) return '';
  const parsed = new Date(dateStr);
  if (isNaN(parsed.getTime())) return String(dateStr);
  return parsed.toLocaleDateString('it-IT');
};

// Nested Level 2 Accordion: Squadra -> Risultati per ogni tiratore
const TeamAccordionRow = React.memo(({
  team,
  isExpanded,
  onToggleExpand,
  editingScore,
  onSetEditingScore,
  onUpdateScore,
  onSetSelectedTeamForSheet,
  onEditTeam,
  onDeleteTeam,
  onSendTeam,
  onWithdrawTeam,
  canPrintDownload,
  canSendWithdraw,
}: TeamAccordionRowProps) => {
  const { t } = useLanguage();
  const validMembers = useMemo(
    () => (Array.isArray(team.members) ? team.members.filter((m: any) => m && m.id != null) : []),
    [team.members]
  );

  const teamTotalScore = useMemo(
    () => validMembers.reduce((acc: number, m: any) => acc + (Number(m.score) || 0), 0),
    [validMembers]
  );
  const targetsPerShooter = Number(team.targets) || 100;
  const maxTeamTargets = targetsPerShooter * (Number(team.size) || validMembers.length || 3);
  const typeLabel = getTeamTypeBadgeLabel(team.type);

  return (
    <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden transition-colors">
      {/* Squadra Header (Click to expand/collapse shooters) */}
      <div
        role="button"
        tabIndex={0}
        onClick={onToggleExpand}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggleExpand();
          }
        }}
        aria-expanded={isExpanded}
        className="w-full px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors cursor-pointer select-none"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-transform ${
              isExpanded
                ? 'bg-orange-600 text-[#ffffff]'
                : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400'
            }`}
          >
            <i className={`fas fa-chevron-${isExpanded ? 'down' : 'right'} text-[10px]`}></i>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold text-neutral-900 dark:text-[#ffffff] truncate">
                {team.name}
              </span>
              {typeLabel && (
                <span className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                  · {typeLabel}
                </span>
              )}
              {team.is_sent && (
                <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  · <i className="fas fa-check-circle text-[11px]"></i> {t('team_confirmed_sent')}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
              {team.society && <span className="font-medium truncate">{team.society}</span>}
              {team.society && <span aria-hidden="true">·</span>}
              <span className="tabular-nums">
                {validMembers.length}/{team.size || validMembers.length} tiratori
              </span>
            </div>
          </div>
        </div>

        {/* Score Summary & Action Controls */}
        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pl-10 sm:pl-0">
          <div className="text-left sm:text-right tabular-nums">
            <span className="text-base font-bold text-neutral-900 dark:text-[#ffffff]">
              {teamTotalScore}
            </span>
            <span className="text-xs text-neutral-500 dark:text-neutral-400 ml-1">
              / {maxTeamTargets}
            </span>
          </div>

          <div
            className="flex items-center gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            {canPrintDownload && (
              <>
                <button
                  type="button"
                  onClick={() => onSetSelectedTeamForSheet(team, 'print')}
                  className="w-8 h-8 rounded-lg bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center hover:bg-blue-600 hover:text-[#ffffff] transition-colors"
                  title={t('print_score_sheet')}
                >
                  <i className="fas fa-print text-[11px]"></i>
                </button>
                <button
                  type="button"
                  onClick={() => onSetSelectedTeamForSheet(team, 'download')}
                  className="w-8 h-8 rounded-lg bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center hover:bg-emerald-600 hover:text-[#ffffff] transition-colors"
                  title={t('download_score_sheet')}
                >
                  <i className="fas fa-file-download text-[11px]"></i>
                </button>
              </>
            )}

            {canSendWithdraw && onWithdrawTeam && team.is_sent && (
              <button
                type="button"
                onClick={() => onWithdrawTeam(team.id)}
                className="px-2.5 h-8 rounded-lg bg-red-600 text-[#ffffff] flex items-center justify-center hover:bg-red-500 transition-colors text-[11px] font-semibold whitespace-nowrap"
                title={t('withdraw_team_btn')}
              >
                {t('withdraw_team_btn')}
              </button>
            )}

            {canSendWithdraw && onSendTeam && !team.is_sent && team.event_id && (
              <button
                type="button"
                onClick={() => onSendTeam(team.id)}
                className="px-2.5 h-8 rounded-lg bg-orange-600 text-[#ffffff] flex items-center justify-center hover:bg-orange-500 transition-colors text-[11px] font-semibold whitespace-nowrap gap-1.5"
                title={t('send_team_btn')}
              >
                <i className="fas fa-paper-plane text-[10px]"></i>
                <span>{t('send_team_btn')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onEditTeam(team)}
              className="w-8 h-8 rounded-lg bg-orange-600/10 text-orange-600 dark:text-orange-400 flex items-center justify-center hover:bg-orange-600 hover:text-[#ffffff] transition-colors"
              title={t('edit') || 'Modifica'}
            >
              <i className="fas fa-edit text-[11px]"></i>
            </button>

            <button
              type="button"
              onClick={() => onDeleteTeam(team.id)}
              className="w-8 h-8 rounded-lg bg-red-600/10 text-red-600 dark:text-red-400 flex items-center justify-center hover:bg-red-600 hover:text-[#ffffff] transition-colors"
              title={t('delete') || 'Elimina'}
            >
              <i className="fas fa-trash-alt text-[11px]"></i>
            </button>
          </div>
        </div>
      </div>

      {/* Shooter Results Breakdown (Expanded) */}
      {isExpanded && (
        <div className="border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-950/60 p-2.5 sm:p-4 space-y-2">
          {validMembers.length > 0 ? (
            <>
              <div className="divide-y divide-neutral-200 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-[#ffffff] dark:bg-neutral-900 overflow-hidden">
                {validMembers.map((member: any) => (
                  <div
                    key={member.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-xs font-bold text-orange-600 dark:text-orange-400 shrink-0">
                        {member.surname?.[0] || ''}{member.name?.[0] || ''}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-neutral-900 dark:text-[#ffffff] truncate">
                            {member.surname} {member.name}
                          </span>
                          {member.rte_score && (
                            <span
                              className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 tabular-nums"
                              title={t('rte_rating_projection')}
                            >
                              · RTE {(parseFloat(member.rte_score) * 4).toFixed(1)}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          {member.category || 'N/A'} / {member.qualification || 'N/A'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center shrink-0">
                      {editingScore?.teamId === team.id && editingScore?.userId === member.id ? (
                        <input
                          type="number"
                          autoFocus
                          placeholder="0"
                          defaultValue={member.score === 0 ? '' : (member.score || '')}
                          onBlur={(e) => onUpdateScore(team.id, member.id, Number(e.target.value) || 0)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              onUpdateScore(team.id, member.id, Number((e.target as HTMLInputElement).value) || 0);
                            }
                            if (e.key === 'Escape') onSetEditingScore(null);
                          }}
                          className="w-16 bg-[#ffffff] dark:bg-neutral-950 border border-orange-500 rounded-lg px-2 py-1 text-xs font-bold text-neutral-900 dark:text-[#ffffff] text-center outline-none tabular-nums"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onSetEditingScore({ teamId: team.id, userId: member.id, score: member.score || 0 })
                          }
                          className="flex items-baseline gap-1 px-2.5 py-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors tabular-nums"
                          title="Clicca per modificare il punteggio"
                        >
                          <span className="text-sm font-bold text-orange-600 dark:text-orange-400">
                            {member.score || 0}
                          </span>
                          <span className="text-xs text-neutral-500 dark:text-neutral-400">
                            / {targetsPerShooter}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-2 px-1">
                <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                  {t('team_total')}
                </span>
                <div className="flex items-baseline gap-1 tabular-nums">
                  <span className="text-lg font-bold text-neutral-900 dark:text-[#ffffff]">
                    {teamTotalScore}
                  </span>
                  <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    / {maxTeamTargets}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <div className="text-xs text-neutral-500 dark:text-neutral-400 py-3 text-center">
              Nessun tiratore associato a questa squadra.
            </div>
          )}
        </div>
      )}
    </div>
  );
});

const TeamManagement: React.FC<TeamManagementProps> = ({
  currentUser, token, fetchAllResults
}) => {
  const { triggerConfirm, triggerToast } = useUI();
  const { t } = useLanguage();
  const {
    societies, teamStats, teams, events, loading, backgroundLoading,
    showTeamForm, setShowTeamForm, newTeamName, setNewTeamName, newTeamSize, setNewTeamSize, newTeamEventId, setNewTeamEventId,
    newTeamCompetitionName, setNewTeamCompetitionName, newTeamDiscipline, setNewTeamDiscipline, newTeamSociety, setNewTeamSociety,
    newTeamLocation, setNewTeamLocation, newTeamDate, setNewTeamDate, newTeamTargets, setNewTeamTargets,
    newTeamType, setNewTeamType,
    selectedShooterIds, setSelectedShooterIds, editingTeam, setEditingTeam, editingScore, setEditingScore,
    allUsers: shooters, setSelectedTeamForSheet, setSelectedTeamSheetAction, filterDiscipline: statsFilterDiscipline, setFilterDiscipline: setStatsFilterDiscipline, fetchTeams, fetchTeamStats
  } = useAdmin();

  const [teamSubTab, setTeamSubTab] = useState<'list' | 'stats'>('list');
  const [shooterSearch, setShooterSearch] = useState('');
  const [pickerDiscipline, setPickerDiscipline] = useState('');

  // List View Filters
  const [filterYear, setFilterYear] = useState('');
  const [filterRaceKey, setFilterRaceKey] = useState('');
  const [filterSocietyName, setFilterSocietyName] = useState('');

  // Nested Accordion State — Default ALL CLOSED
  const [expandedRaceKeys, setExpandedRaceKeys] = useState<Record<string, boolean>>({});
  const [expandedTeamIds, setExpandedTeamIds] = useState<Record<number, boolean>>({});

  const toggleRaceAccordion = useCallback((raceKey: string) => {
    setExpandedRaceKeys((prev) => ({ ...prev, [raceKey]: !prev[raceKey] }));
  }, []);

  const toggleTeamAccordion = useCallback((teamId: number) => {
    setExpandedTeamIds((prev) => ({ ...prev, [teamId]: !prev[teamId] }));
  }, []);

  // Helper to resolve canonical race info per team
  const getTeamRaceInfo = useCallback((team: any) => {
    const matchedEvent = team.event_id
      ? events.find((ev) => String(ev.id) === String(team.event_id))
      : undefined;
    const raceTitle = matchedEvent?.name || team.competition_name || 'Gara senza titolo';
    const raceDate = matchedEvent?.start_date || team.date || '';
    const raceYear = extractYear(raceDate);
    const raceDiscipline = getDisciplineAcronym(matchedEvent?.discipline || team.discipline || '');
    const raceLocation = matchedEvent?.location || team.location || '';
    const raceKey = team.event_id
      ? `event:${team.event_id}`
      : `name:${String(raceTitle).trim().toLowerCase()}__${String(raceDate).slice(0, 10)}`;
    return { raceKey, raceTitle, raceDate, raceYear, raceDiscipline, raceLocation };
  }, [events]);

  // Filter Option Lists (Year & Race)
  const availableYears = useMemo(() => {
    const yearsSet = new Set<string>();
    teams.forEach((team) => {
      if (currentUser?.role === 'admin' && filterSocietyName && team.society !== filterSocietyName) {
        return;
      }
      const { raceYear } = getTeamRaceInfo(team);
      if (raceYear) yearsSet.add(raceYear);
    });
    return Array.from(yearsSet).sort((a, b) => Number(b) - Number(a));
  }, [teams, currentUser?.role, filterSocietyName, getTeamRaceInfo]);

  const availableRaces = useMemo(() => {
    const map = new Map<string, { key: string; label: string; date: string }>();
    teams.forEach((team) => {
      if (currentUser?.role === 'admin' && filterSocietyName && team.society !== filterSocietyName) {
        return;
      }
      const info = getTeamRaceInfo(team);
      if (filterYear && info.raceYear !== filterYear) return;
      if (!map.has(info.raceKey)) {
        const dateSuffix = info.raceDate ? ` (${formatDateShort(info.raceDate)})` : '';
        map.set(info.raceKey, {
          key: info.raceKey,
          label: `${info.raceTitle}${dateSuffix}`,
          date: info.raceDate,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => {
      const tA = a.date ? new Date(a.date).getTime() : 0;
      const tB = b.date ? new Date(b.date).getTime() : 0;
      return tB - tA;
    });
  }, [teams, currentUser?.role, filterSocietyName, filterYear, getTeamRaceInfo]);

  // Filtered Teams
  const filteredTeams = useMemo(() => {
    return teams.filter((team) => {
      if (currentUser?.role === 'admin' && filterSocietyName && team.society !== filterSocietyName) {
        return false;
      }
      const info = getTeamRaceInfo(team);
      if (filterYear && info.raceYear !== filterYear) return false;
      if (filterRaceKey && info.raceKey !== filterRaceKey) return false;
      return true;
    });
  }, [teams, currentUser?.role, filterSocietyName, filterYear, filterRaceKey, getTeamRaceInfo]);

  // Grouped by Race for Accordion
  const groupedRaces = useMemo(() => {
    const groupsMap = new Map<string, {
      raceKey: string;
      raceTitle: string;
      raceDate: string;
      raceYear: string;
      raceDiscipline: string;
      raceLocation: string;
      teams: any[];
    }>();

    filteredTeams.forEach((team) => {
      const info = getTeamRaceInfo(team);
      const existing = groupsMap.get(info.raceKey);
      if (existing) {
        existing.teams.push(team);
      } else {
        groupsMap.set(info.raceKey, {
          ...info,
          teams: [team],
        });
      }
    });

    const groups = Array.from(groupsMap.values());
    groups.forEach((group) => {
      group.teams.sort((a, b) => {
        const scoreA = (Array.isArray(a.members) ? a.members : []).reduce(
          (acc: number, m: any) => acc + (Number(m?.score) || 0),
          0
        );
        const scoreB = (Array.isArray(b.members) ? b.members : []).reduce(
          (acc: number, m: any) => acc + (Number(m?.score) || 0),
          0
        );
        if (scoreB !== scoreA) return scoreB - scoreA;
        return String(a.name || '').localeCompare(String(b.name || ''));
      });
    });

    return groups.sort((a, b) => {
      const tA = a.raceDate ? new Date(a.raceDate).getTime() : 0;
      const tB = b.raceDate ? new Date(b.raceDate).getTime() : 0;
      if (tB !== tA) return tB - tA;
      return a.raceTitle.localeCompare(b.raceTitle);
    });
  }, [filteredTeams, getTeamRaceInfo]);

  const hasActiveFilters = Boolean(filterYear || filterRaceKey || filterSocietyName);

  const filteredTeamStats = useMemo(() => {
    let filtered = teamStats.filter(s => normalizeDiscipline(s.discipline) !== Discipline.MB);
    if (statsFilterDiscipline) {
      const targetNorm = normalizeDiscipline(statsFilterDiscipline);
      filtered = filtered.filter(s => normalizeDiscipline(s.discipline) === targetNorm);
    }
    return [...filtered].sort((a, b) => {
      const isDoppiettoA = normalizeDiscipline(a.discipline) === Discipline.DCK;
      const isDoppiettoB = normalizeDiscipline(b.discipline) === Discipline.DCK;
      
      const multA = isDoppiettoA ? 2 : 4;
      const multB = isDoppiettoB ? 2 : 4;
      
      const rteA = a.avg_score ? parseFloat(a.avg_score) * multA : 0;
      const rteB = b.avg_score ? parseFloat(b.avg_score) * multB : 0;
      return rteB - rteA;
    });
  }, [teamStats, statsFilterDiscipline]);

  const statsDisciplines = useMemo(() => {
    return Array.from(new Set(teamStats.map(s => getDisciplineAcronym(s.discipline))))
      .filter(d => d && d !== Discipline.TRAINING && d !== 'Allenamento / Pratica' && d !== Discipline.MB)
      .sort();
  }, [teamStats]);

  const handleEditTeam = useCallback((team: any) => {
    setEditingTeam(team);
    setNewTeamName(team.name);
    setNewTeamSize(team.size);
    setNewTeamEventId(team.event_id);
    setNewTeamCompetitionName(team.competition_name);
    setNewTeamDiscipline(getDisciplineAcronym(team.discipline));
    setNewTeamSociety(team.society);
    setNewTeamLocation(team.location);
    setNewTeamDate(team.date);
    setNewTeamTargets(team.targets);
    setNewTeamType(team.type || '');
    const validMembers = Array.isArray(team.members) ? team.members.filter((m: any) => m && m.id != null) : [];
    setSelectedShooterIds(validMembers.map((m: any) => m.id));
    setShowTeamForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [setEditingTeam, setNewTeamName, setNewTeamSize, setNewTeamEventId, setNewTeamCompetitionName, setNewTeamDiscipline, setNewTeamSociety, setNewTeamLocation, setNewTeamDate, setNewTeamTargets, setSelectedShooterIds, setShowTeamForm, setNewTeamType]);

  const handleOpenNewTeamForm = useCallback(() => {
    setEditingTeam(null);
    setNewTeamName('');
    setNewTeamSize(3);
    setNewTeamEventId(null);
    setNewTeamCompetitionName('');
    setNewTeamDiscipline('');
    setNewTeamSociety(currentUser?.role === 'society' ? currentUser?.society || '' : '');
    setNewTeamLocation('');
    setNewTeamDate(new Date().toISOString().split('T')[0]);
    setNewTeamTargets(100);
    setNewTeamType('A');
    setSelectedShooterIds([]);
    setShowTeamForm(true);
  }, [setEditingTeam, setNewTeamName, setNewTeamSize, setNewTeamEventId, setNewTeamCompetitionName, setNewTeamDiscipline, setNewTeamSociety, setNewTeamLocation, setNewTeamDate, setNewTeamTargets, setSelectedShooterIds, setShowTeamForm, currentUser, setNewTeamType]);

  const pickerDisciplines = useMemo(() => {
    return Array.from(new Set(events.map((e: any) => getDisciplineAcronym(e.discipline)).filter(Boolean))).sort();
  }, [events]);

  const filteredEvents = useMemo(() => {
    let sorted = [...events].sort((a, b) => {
      const dateA = new Date(a.start_date || (a as any).date || 0);
      const dateB = new Date(b.start_date || (b as any).date || 0);
      const now = new Date();
      
      const isPastA = dateA < now;
      const isPastB = dateB < now;
      
      if (isPastA && !isPastB) return 1;
      if (!isPastA && isPastB) return -1;
      
      return dateA.getTime() - dateB.getTime();
    });

    if (pickerDiscipline) {
      const targetNorm = normalizeDiscipline(pickerDiscipline);
      sorted = sorted.filter(e => normalizeDiscipline(e.discipline) === targetNorm);
    }
    return sorted;
  }, [events, pickerDiscipline]);

  const filteredShooters = useMemo(() => {
    let list = shooters;
    
    if (newTeamSociety) {
      list = list.filter(s => {
        const sSoc = (s.society || '').toString().trim().toLowerCase();
        const tSoc = newTeamSociety.toString().trim().toLowerCase();
        return sSoc === tSoc;
      });
    }
    
    if (!shooterSearch) return list;
    const term = shooterSearch.toLowerCase();
    return list.filter(s => 
      s.name.toLowerCase().includes(term) || 
      s.surname.toLowerCase().includes(term) ||
      (s.shooter_code && s.shooter_code.toLowerCase().includes(term))
    );
  }, [shooters, shooterSearch, newTeamSociety]);

  const handleSetSelectedTeamForSheet = (team: any, action?: 'print' | 'download') => {
    setSelectedTeamSheetAction(action || null);
    setSelectedTeamForSheet(team);
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedShooterIds.length !== newTeamSize) {
      triggerToast?.(t('select_exactly_shooters').replace('{{count}}', String(newTeamSize)), 'error');
      return;
    }

    const endpoint = editingTeam ? `/api/teams/${editingTeam.id}` : '/api/teams';
    const method = editingTeam ? 'PUT' : 'POST';

    try {
      const res = await fetch(endpoint, {
        method,
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}` 
        },
        body: JSON.stringify({
          name: newTeamName,
          size: newTeamSize || 6,
          event_id: newTeamEventId,
          competition_name: newTeamCompetitionName,
          discipline: newTeamDiscipline,
          society: newTeamSociety,
          location: newTeamLocation,
          date: newTeamDate,
          targets: newTeamTargets,
          type: newTeamType || 'A',
          memberIds: selectedShooterIds
        }),
      });

      if (!res.ok) throw new Error(t('save_error_msg'));
      
      setShowTeamForm(false);
      setEditingTeam(null);
      setNewTeamName('');
      setSelectedShooterIds([]);
      fetchTeams();
      fetchTeamStats();
      fetchAllResults();
      triggerToast?.(t('team_saved_success'), 'success');
    } catch (err: any) {
      triggerToast?.(err.message, 'error');
    }
  };

  const handleDeleteTeam = (id: number) => {
    triggerConfirm(
      t('delete_team_title'),
      t('confirm_delete_team'),
      async () => {
        try {
          const res = await fetch(`/api/teams/${id}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (!res.ok) throw new Error(t('delete_error'));
          fetchTeams();
          fetchTeamStats();
          triggerToast?.(t('team_deleted_success'), 'success');
        } catch (err: any) {
          triggerToast?.(err.message, 'error');
        }
      },
      t('delete'),
      'danger'
    );
  };

  const handleUpdateScore = async (teamId: number, userId: number, score: number) => {
    try {
      const res = await fetch(`/api/teams/${teamId}/members/${userId}/score`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}` 
        },
        body: JSON.stringify({ score }),
      });

      if (!res.ok) throw new Error(t('update_error_msg'));
      
      setEditingScore(null);
      fetchTeams(undefined, true);
      fetchTeamStats();
    } catch (err: any) {
      triggerToast?.(err.message, 'error');
    }
  };

  const handleSendTeam = async (teamId: number) => {
    const team = teams.find(t => t.id === teamId);
    if (!team || !team.event_id) {
       triggerToast?.('Squadra non inviabile (manca associazione a gara)', 'error');
       return;
    }

    triggerConfirm(
      t('send_team_btn'),
      t('confirm_send_team_message'),
      async () => {
        try {
          const res = await fetch(`/api/events/${team.event_id}/teams/${teamId}/send`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${token}`
            }
          });
          if (res.ok) {
            triggerToast?.(t('team_sent_success'), 'success');
            fetchTeams();
          } else {
            const data = await res.json();
            triggerToast?.(data.error || 'Errore nell\'invio', 'error');
          }
        } catch (err) {
          console.error(err);
          triggerToast?.('Errore di rete', 'error');
        }
      },
      t('confirm_btn'),
      'primary'
    );
  };

  const handleWithdrawTeam = async (teamId: number) => {
    const team = teams.find(t => t.id === teamId);
    if (!team || !team.event_id) {
       triggerToast?.('Squadra non ritirabile', 'error');
       return;
    }

    triggerConfirm(
      t('withdraw_team_btn'),
      t('confirm_withdraw_team_message'),
      async () => {
        try {
          const res = await fetch(`/api/events/${team.event_id}/teams/${teamId}/withdraw`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${token}`
            }
          });
          if (res.ok) {
            triggerToast?.(t('team_withdrawn_success'), 'success');
            fetchTeams();
          } else {
            const data = await res.json();
            triggerToast?.(data.error || 'Errore nel ritiro', 'error');
          }
        } catch (err) {
          console.error(err);
          triggerToast?.('Errore di rete', 'error');
        }
      },
      t('confirm_btn'),
      'danger'
    );
  };

  const [showEventPicker, setShowEventPicker] = useState(false);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 w-full">
          <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-orange-600/15 dark:bg-orange-600/20 text-orange-600 dark:text-orange-500 flex items-center justify-center text-lg shrink-0">
              <i className="fas fa-users-cog"></i>
            </div>
            <span>{t('squads')}</span>
            {(loading || backgroundLoading) && (
              <i className="fas fa-circle-notch fa-spin text-orange-500 text-xs"></i>
            )}
          </h2>
          <div className="grid grid-cols-2 sm:flex w-full sm:w-auto bg-neutral-100 dark:bg-neutral-900/60 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 max-w-full">
            <button
              type="button"
              onClick={() => setTeamSubTab('list')}
              className={`px-3.5 sm:px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all text-center whitespace-nowrap ${
                teamSubTab === 'list'
                  ? 'bg-orange-600 text-[#ffffff] shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-500'
              }`}
            >
              {t('list_view_label')}
            </button>
            <button
              type="button"
              onClick={() => setTeamSubTab('stats')}
              className={`px-3.5 sm:px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all text-center whitespace-nowrap ${
                teamSubTab === 'stats'
                  ? 'bg-orange-600 text-[#ffffff] shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-500'
              }`}
            >
              {t('stats_label')}
            </button>
          </div>
        </div>
      </div>

      {teamSubTab === 'stats' ? (
        <div className="space-y-6 animate-in fade-in duration-500">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 bg-neutral-50 dark:bg-neutral-950/50 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-orange-600/15 border border-orange-500/20 flex items-center justify-center text-orange-600 dark:text-orange-400 shrink-0">
                <i className="fas fa-trophy"></i>
              </div>
              <div>
                <h3 className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">{t('team_ranking_title')}</h3>
                <div className="flex items-center gap-2 group relative">
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">{t('technical_rating_excellence')}</span>
                  <i className="fas fa-info-circle text-xs text-neutral-400 dark:text-neutral-600 cursor-help hover:text-orange-500 transition-colors"></i>
                  <div className="absolute top-full left-0 mt-2 w-72 p-4 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl scale-0 group-hover:scale-100 transition-all origin-top-left z-[100] text-xs font-medium text-neutral-600 dark:text-neutral-400 leading-relaxed">
                    {t('rte_desc')}
                  </div>
                </div>
              </div>
            </div>
            <div className="space-y-1.5 min-w-[200px]">
              <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 flex items-center gap-2">
                <i className="fas fa-crosshairs text-orange-500"></i>
                {t('discipline_label')}
              </label>
              <div className="relative group">
                <select
                  value={statsFilterDiscipline}
                  onChange={(e) => setStatsFilterDiscipline(e.target.value)}
                  className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3.5 py-2 text-xs font-semibold text-neutral-900 dark:text-[#ffffff] outline-none focus:border-orange-500 transition-colors appearance-none cursor-pointer pr-8"
                >
                  <option value="">{t('all_disciplines')}</option>
                  {statsDisciplines.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
                <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-400 dark:text-neutral-500">
                  <i className="fas fa-chevron-down text-[10px]"></i>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2">
            {filteredTeamStats.map((stat, idx) => (
              <div key={`${stat.user_id || stat.id || idx}-${stat.discipline}`} className="bg-neutral-50 dark:bg-neutral-950/50 border border-neutral-200 dark:border-neutral-800/70 rounded-xl p-3.5 flex items-center justify-between group hover:border-orange-500/30 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 tabular-nums ${idx === 0 ? 'bg-amber-500 text-neutral-950' : idx === 1 ? 'bg-neutral-300 text-neutral-950' : idx === 2 ? 'bg-orange-700 text-[#ffffff]' : 'bg-[#ffffff] dark:bg-neutral-900 text-neutral-500 border border-neutral-200 dark:border-neutral-800'}`}>
                    {idx + 1}
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-neutral-900 dark:text-[#ffffff] truncate">
                      {stat.surname} {stat.name}
                    </h4>
                    <div className="flex items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                      <span>{getDisciplineAcronym(stat.discipline)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{stat.category} / {stat.qualification}</span>
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <div className="flex items-baseline justify-end gap-1">
                    <span className="text-base font-bold text-orange-600 dark:text-orange-400">
                      {(() => {
                        const isDoppietto = normalizeDiscipline(stat.discipline) === Discipline.DCK;
                        const multiplier = isDoppietto ? 2 : 4;
                        return (parseFloat(stat.avg_score) * multiplier).toFixed(2);
                      })()}
                    </span>
                    <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">RTE</span>
                  </div>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">{stat.total_competitions} {t('races_plural')}</p>
                </div>
              </div>
            ))}
            {filteredTeamStats.length === 0 && (
              <div className="py-12 text-center text-neutral-500 dark:text-neutral-400 text-sm">{t('no_stats_available')}</div>
            )}
          </div>
        </div>
      ) : (
        <div className="animate-in fade-in duration-500">
          {showTeamForm ? (
            <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 mb-6 animate-in zoom-in-95 duration-300">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-lg font-bold text-neutral-900 dark:text-[#ffffff] tracking-tight">
                  {editingTeam ? t('edit_team_title') : t('new_team_title')}
                </h3>
                <button
                  type="button"
                  onClick={() => { setShowTeamForm(false); setEditingTeam(null); }}
                  className="text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] transition-colors"
                >
                  <i className="fas fa-times"></i>
                </button>
              </div>

              <form onSubmit={handleCreateTeam} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 block mb-1.5">{t('team_name_label')}</label>
                    <input
                      type="text"
                      required
                      value={newTeamName}
                      onChange={e => setNewTeamName(e.target.value)}
                      className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-colors"
                      placeholder={t('team_name_placeholder')}
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 block mb-1.5">{t('team_size_label')}</label>
                    <select
                      value={(newTeamType || 'A') + '_' + (newTeamSize || 6)}
                      onChange={e => {
                        const [type, size] = e.target.value.split('_');
                        setNewTeamType(type);
                        setNewTeamSize(Number(size) as any);
                      }}
                      className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-colors appearance-none"
                    >
                      <option value={"A_6"}>{t('team_cat_a_name')}</option>
                      <option value={"B_3"}>{t('team_qual_b_name')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 block mb-1.5">{t('specific_competition')}</label>
                    <button
                      type="button"
                      onClick={() => setShowEventPicker(true)}
                      className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm text-left hover:border-orange-600 transition-colors flex justify-between items-center"
                    >
                      <span className="truncate">
                        {newTeamEventId ? events.find(ev => String(ev.id) === String(newTeamEventId))?.name || newTeamCompetitionName : 'Seleziona Gara'}
                      </span>
                      <i className="fas fa-chevron-right text-xs text-neutral-400"></i>
                    </button>
                  </div>
                  {newTeamEventId && (
                    <>
                      <div>
                        <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 block mb-1.5">{t('competition_name_label')}</label>
                        <input
                          type="text"
                          required
                          value={newTeamCompetitionName}
                          onChange={e => setNewTeamCompetitionName(e.target.value)}
                          className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-colors"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 block mb-1.5">{t('discipline')}</label>
                        <div className="relative">
                          <select
                            required
                            value={newTeamDiscipline ? getDisciplineAcronym(newTeamDiscipline) : ''}
                            onChange={e => setNewTeamDiscipline(e.target.value)}
                            className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 pr-9 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-colors appearance-none cursor-pointer"
                          >
                            <option value="">{t('select_dot') || 'Seleziona...'}</option>
                            {Object.values(Discipline)
                              .filter(d => d !== Discipline.TRAINING)
                              .map(d => (
                                <option key={d} value={d}>{d}</option>
                              ))}
                          </select>
                          <i className="fas fa-chevron-down absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none text-xs"></i>
                        </div>
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 block mb-1.5">{t('society_tav_label')}</label>
                        <SocietySearch
                          value={newTeamSociety}
                          onChange={setNewTeamSociety}
                          societies={societies}
                          placeholder={t('select_dot')}
                          disabled={currentUser?.role === 'society'}
                          className="bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-[#ffffff]"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 block mb-1.5">{t('date')}</label>
                        <input
                          type="date"
                          required
                          value={newTeamDate}
                          onChange={e => setNewTeamDate(e.target.value)}
                          className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-colors"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 block mb-1.5">{t('targets_total_label')}</label>
                        <input
                          type="number"
                          required
                          placeholder="0"
                          value={newTeamTargets === 0 ? '' : newTeamTargets}
                          onChange={e => setNewTeamTargets(e.target.value === '' ? 0 : Number(e.target.value) || 0)}
                          className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-600 outline-none transition-colors tabular-nums"
                        />
                      </div>
                    </>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2 gap-3 flex-wrap">
                    <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
                      {t('select_shooters_label').replace('{{current}}', String(selectedShooterIds.length)).replace('{{total}}', String(newTeamSize))}
                    </label>
                    <div className="relative flex items-center">
                      <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 text-xs"></i>
                      <input
                        type="text"
                        placeholder={t('search_shooter_placeholder')}
                        value={shooterSearch}
                        onChange={e => setShooterSearch(e.target.value)}
                        className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg pl-8 pr-8 py-1.5 text-xs text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none transition-colors w-52"
                      />
                      {shooterSearch && (
                        <button
                          type="button"
                          onClick={() => setShooterSearch('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-[#ffffff]"
                        >
                          <i className="fas fa-times text-xs"></i>
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[300px] overflow-y-auto p-2 bg-[#ffffff] dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 custom-scrollbar">
                    {filteredShooters.map(s => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setSelectedShooterIds(prev =>
                            prev.includes(s.id) ? prev.filter(id => id !== s.id) : (prev.length < newTeamSize ? [...prev, s.id] : prev)
                          );
                        }}
                        className={`flex items-center gap-3 p-3 rounded-xl border transition-colors text-left ${selectedShooterIds.includes(s.id) ? 'bg-orange-600/15 border-orange-500 text-neutral-900 dark:text-[#ffffff]' : 'bg-neutral-50 dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'}`}
                      >
                        <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${selectedShooterIds.includes(s.id) ? 'bg-orange-600 text-[#ffffff]' : 'bg-neutral-200 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400'}`}>
                          {s.surname?.[0] || ''}{s.name?.[0] || ''}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold truncate">{s.surname} {s.name}</p>
                          <p className="text-[11px] opacity-75 truncate">{s.category} / {s.qualification}</p>
                        </div>
                        {selectedShooterIds.includes(s.id) && <i className="fas fa-check-circle text-orange-500"></i>}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end gap-3">
                  <button type="button" onClick={() => { setShowTeamForm(false); setEditingTeam(null); }} className="px-5 py-2 rounded-xl text-xs font-bold bg-neutral-200 dark:bg-neutral-800 text-neutral-800 dark:text-[#ffffff] hover:bg-neutral-300 dark:hover:bg-neutral-700 transition-colors">{t('cancel_label')}</button>
                  <button type="submit" className="px-5 py-2 rounded-xl text-xs font-bold bg-orange-600 text-[#ffffff] hover:bg-orange-500 transition-colors">
                    {editingTeam ? t('save_changes') : t('create_team')}
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Filter Bar: Anno, Gara, Società (for Admin) */}
              <div className="bg-neutral-50 dark:bg-neutral-950/40 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 space-y-4">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-orange-600/15 border border-orange-500/20 flex items-center justify-center text-orange-600 dark:text-orange-400 shrink-0">
                      <i className="fas fa-filter text-xs"></i>
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">Filtra Squadre</h3>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        Seleziona anno, gara{currentUser?.role === 'admin' ? ' o società' : ''} per restringere l&apos;elenco.
                      </p>
                    </div>
                  </div>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterYear('');
                        setFilterRaceKey('');
                        setFilterSocietyName('');
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-orange-600 dark:text-orange-400 hover:bg-orange-600/10 transition-colors whitespace-nowrap"
                    >
                      Azzera filtri
                    </button>
                  )}
                </div>

                <div className={`grid grid-cols-1 sm:grid-cols-2 ${currentUser?.role === 'admin' ? 'lg:grid-cols-3' : ''} gap-3`}>
                  {/* Filtro Anno */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 flex items-center gap-1.5 ml-0.5">
                      <i className="fas fa-calendar text-orange-500 text-[11px]"></i>
                      <span>Anno</span>
                    </label>
                    <div className="relative">
                      <select
                        value={filterYear}
                        onChange={(e) => {
                          setFilterYear(e.target.value);
                          setFilterRaceKey('');
                        }}
                        className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3.5 py-2 text-xs font-semibold text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-colors appearance-none cursor-pointer pr-8"
                      >
                        <option value="">Tutti gli anni</option>
                        {availableYears.map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))}
                      </select>
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-400 dark:text-neutral-500">
                        <i className="fas fa-chevron-down text-[10px]"></i>
                      </div>
                    </div>
                  </div>

                  {/* Filtro Gara */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 flex items-center gap-1.5 ml-0.5">
                      <i className="fas fa-trophy text-orange-500 text-[11px]"></i>
                      <span>Gara</span>
                    </label>
                    <div className="relative">
                      <select
                        value={filterRaceKey}
                        onChange={(e) => setFilterRaceKey(e.target.value)}
                        className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3.5 py-2 text-xs font-semibold text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-colors appearance-none cursor-pointer pr-8"
                      >
                        <option value="">Tutte le gare</option>
                        {availableRaces.map((r) => (
                          <option key={r.key} value={r.key}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-400 dark:text-neutral-500">
                        <i className="fas fa-chevron-down text-[10px]"></i>
                      </div>
                    </div>
                  </div>

                  {/* Filtro Società (Admin) */}
                  {currentUser?.role === 'admin' && (
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 flex items-center gap-1.5 ml-0.5">
                        <i className="fas fa-building text-orange-500 text-[11px]"></i>
                        <span>{t('society_label') || 'Società'}</span>
                      </label>
                      <SocietySearch
                        value={filterSocietyName}
                        onChange={(val) => {
                          setFilterSocietyName(val);
                          setFilterRaceKey('');
                        }}
                        societies={societies}
                        placeholder={t('all_societies') || 'Tutte le Società'}
                        className="bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 focus:border-orange-500 text-xs font-semibold text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Nested Race -> Team -> Shooter Accordion List */}
              {groupedRaces.length > 0 ? (
                <div className="space-y-3">
                  {groupedRaces.map((group) => {
                    const isRaceOpen = Boolean(expandedRaceKeys[group.raceKey]);
                    const formattedDate = formatDateShort(group.raceDate);
                    return (
                      <div
                        key={group.raceKey}
                        className="border border-neutral-200 dark:border-neutral-800 rounded-2xl bg-neutral-50/70 dark:bg-neutral-950/50 overflow-hidden transition-colors"
                      >
                        {/* Level 1 Header: Gara */}
                        <button
                          type="button"
                          onClick={() => toggleRaceAccordion(group.raceKey)}
                          aria-expanded={isRaceOpen}
                          className="w-full px-4 sm:px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-neutral-100/70 dark:hover:bg-neutral-900/60 transition-colors"
                        >
                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            <div
                              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                                isRaceOpen
                                  ? 'bg-orange-600 text-[#ffffff]'
                                  : 'bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400'
                              }`}
                            >
                              <i className={`fas fa-chevron-${isRaceOpen ? 'down' : 'right'} text-xs`}></i>
                            </div>
                            <div className="min-w-0 flex-1">
                              <h3 className="text-sm sm:text-base font-bold text-neutral-900 dark:text-[#ffffff] truncate">
                                {group.raceTitle}
                              </h3>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                                {formattedDate && <span className="tabular-nums">{formattedDate}</span>}
                                {formattedDate && group.raceDiscipline && <span aria-hidden="true">·</span>}
                                {group.raceDiscipline && <span>{group.raceDiscipline}</span>}
                                {(formattedDate || group.raceDiscipline) && group.raceLocation && (
                                  <span aria-hidden="true">·</span>
                                )}
                                {group.raceLocation && <span>{group.raceLocation}</span>}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 tabular-nums">
                            <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                              {group.teams.length} {group.teams.length === 1 ? 'squadra' : 'squadre'}
                            </span>
                          </div>
                        </button>

                        {/* Level 1 Body: Squadre list */}
                        {isRaceOpen && (
                          <div className="px-4 sm:px-5 pb-4 pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-2.5">
                            {group.teams.map((team) => (
                              <TeamAccordionRow
                                key={team.id}
                                team={team}
                                isExpanded={Boolean(expandedTeamIds[team.id])}
                                onToggleExpand={() => toggleTeamAccordion(team.id)}
                                editingScore={editingScore}
                                onSetEditingScore={setEditingScore}
                                onUpdateScore={handleUpdateScore}
                                onSetSelectedTeamForSheet={handleSetSelectedTeamForSheet}
                                onEditTeam={handleEditTeam}
                                onDeleteTeam={handleDeleteTeam}
                                onSendTeam={handleSendTeam}
                                onWithdrawTeam={handleWithdrawTeam}
                                canPrintDownload={currentUser?.role === 'admin'}
                                canSendWithdraw={currentUser?.role === 'society' || currentUser?.role === 'admin'}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-16 text-center bg-neutral-50 dark:bg-neutral-950/30 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-800">
                  <i className="fas fa-users text-3xl text-neutral-400 dark:text-neutral-700 mb-3"></i>
                  <p className="text-neutral-600 dark:text-neutral-400 font-semibold text-sm">
                    {hasActiveFilters
                      ? 'Nessuna squadra trovata con i filtri selezionati.'
                      : t('no_teams_created')}
                  </p>
                  {hasActiveFilters ? (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterYear('');
                        setFilterRaceKey('');
                        setFilterSocietyName('');
                      }}
                      className="mt-3 text-orange-600 dark:text-orange-400 font-bold text-xs hover:underline"
                    >
                      Azzera filtri
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleOpenNewTeamForm}
                      className="mt-3 text-orange-600 dark:text-orange-400 font-bold text-xs hover:underline"
                    >
                      {t('create_first_team')}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Event Picker Modal */}
      {showEventPicker && (
        <div className="fixed inset-0 z-[2000] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300">
            <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-[#ffffff] tracking-tight">Seleziona Gara</h3>
              <button
                type="button"
                onClick={() => setShowEventPicker(false)}
                className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] transition-colors flex items-center justify-center"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>
            <div className="p-4 border-b border-neutral-200 dark:border-neutral-800">
              <select
                value={pickerDiscipline}
                onChange={(e) => setPickerDiscipline(e.target.value)}
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-xs font-semibold text-neutral-900 dark:text-[#ffffff] outline-none focus:border-orange-500 transition-colors appearance-none cursor-pointer"
              >
                <option value="">{t('all_disciplines')}</option>
                {pickerDisciplines.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div className="p-4 max-h-[60vh] overflow-y-auto space-y-2">
              {filteredEvents.map((ev: any) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => {
                    setNewTeamEventId(ev.id);
                    setNewTeamCompetitionName(ev.name);
                    setNewTeamDiscipline(getDisciplineAcronym(ev.discipline));
                    setNewTeamLocation(ev.location);
                    setNewTeamDate(ev.start_date ? ev.start_date.split('T')[0] : new Date().toISOString().split('T')[0]);
                    setShowEventPicker(false);
                  }}
                  className={`w-full p-4 rounded-2xl border text-left transition-colors ${String(newTeamEventId) === String(ev.id) ? 'bg-orange-600/15 border-orange-500 text-neutral-900 dark:text-[#ffffff]' : 'bg-neutral-50 dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'}`}
                >
                  <div className="font-bold text-sm tracking-tight mb-1">{ev.name}</div>
                  <div className="flex items-center flex-wrap gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                    <span>{getDisciplineAcronym(ev.discipline)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{ev.location}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {new Date(ev.start_date).toLocaleDateString('it-IT')}
                      {ev.end_date && ev.end_date !== ev.start_date && ` - ${new Date(ev.end_date).toLocaleDateString('it-IT')}`}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TeamManagement;
