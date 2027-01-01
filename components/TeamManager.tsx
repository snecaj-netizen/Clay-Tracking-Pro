import React, { useState, useMemo } from 'react';
import { SocietyEvent, Discipline, normalizeDiscipline } from '../types';
import SocietySearch from './SocietySearch';
import ShooterSearch from './ShooterSearch';
import { useUI } from '../contexts/UIContext';
import { useLanguage } from '../contexts/LanguageContext';
import { resolveCategoryForDiscipline } from '../ratingUtils';

interface TeamManagerProps {
  event: SocietyEvent;
  results: any[];
  users: any[];
  teams: any[];
  token: string;
  onTeamsUpdate: () => void;
  readOnly?: boolean;
  currentUser?: any;
  allSocieties?: any[];
}

const TeamManager: React.FC<TeamManagerProps> = ({ event, results, users, teams, token, onTeamsUpdate, readOnly, currentUser, allSocieties = [] }) => {
  const { t } = useLanguage();
  const { triggerConfirm, triggerToast } = useUI();
  const [isCreating, setIsCreating] = useState(false);
  const [editingTeamId, setEditingTeamId] = useState<number | null>(null);
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('ALL');
  const [formData, setFormData] = useState({
    name: '',
    society: '',
    type: '',
    memberIds: [] as string[]
  });

  const [filterSociety] = useState<string>('');

  React.useEffect(() => {
    if (isCreating && !editingTeamId && currentUser?.role === 'society' && currentUser?.society) {
      setFormData(prev => ({ ...prev, society: currentUser.society }));
    }
  }, [isCreating, editingTeamId, currentUser]);

  const sortedAndGroupedTeams = useMemo(() => {
    const teamsWithTotals = teams.map(team => {
      const teamMembers = (team.member_ids || []).map((id: string | number) => {
        const result = results.find(r => String(r.user_id) === String(id));
        const shootOffVal = result?.shoot_off !== undefined && result?.shoot_off !== null ? parseInt(String(result.shoot_off), 10) : 0;
        return {
          totalscore: result?.totalscore || 0,
          shoot_off: isNaN(shootOffVal) ? 0 : shootOffVal
        };
      });
      const totalScore = teamMembers.reduce((sum: number, m: any) => sum + (m.totalscore || 0), 0);
      const totalShootOff = teamMembers.reduce((sum: number, m: any) => sum + (m.shoot_off || 0), 0);
      return { ...team, totalScore, totalShootOff };
    });

    const isGroupA = (type: string) => {
      if (!type) return false;
      if (type === 'SP_A' || type === 'PC_A') return true;
      const t = type.toUpperCase();
      return t.includes('(A)') || t.includes('_A') || t === 'A' || t.endsWith(' A');
    };
    const isGroupB = (type: string) => {
      if (!type) return false;
      if (type === 'SP_B' || type === 'PC_B') return true;
      const t = type.toUpperCase();
      return t.includes('(B)') || t.includes('_B') || t === 'B' || t.endsWith(' B');
    };
    const isHunter = (type: string) => {
      if (!type) return false;
      const t = type.toUpperCase();
      return t === 'CACCIATORI' || t.includes('CACCIATOR');
    };
    const isLibera = (type: string) => {
      if (!type) return false;
      const t = type.toUpperCase();
      return t === 'SQUADRA_TIRATORI' || t.includes('TIRATORI');
    };

    const sortFunc = (a: any, b: any) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return b.totalShootOff - a.totalShootOff;
    };

    const groupA = teamsWithTotals.filter(t => !isHunter(t.type || t.team_type) && !isLibera(t.type || t.team_type) && isGroupA(t.type || t.team_type)).sort(sortFunc);
    const groupB = teamsWithTotals.filter(t => !isHunter(t.type || t.team_type) && !isLibera(t.type || t.team_type) && isGroupB(t.type || t.team_type)).sort(sortFunc);
    const hunters = teamsWithTotals.filter(t => isHunter(t.type || t.team_type)).sort(sortFunc);
    const libera = teamsWithTotals.filter(t => isLibera(t.type || t.team_type)).sort(sortFunc);

    // Collect all unique custom team types
    const customTypeNames = Array.from(new Set(
      teamsWithTotals
        .map(t => (t.type || t.team_type || '').trim())
        .filter(t => t && !isHunter(t) && !isLibera(t) && !isGroupA(t) && !isGroupB(t) && t !== 'PC_A' && t !== 'PC_B' && t !== 'SP_A' && t !== 'SP_B' && t !== 'TAV_FITAV')
    )).sort();

    const customTypeGroups: { [key: string]: typeof teamsWithTotals } = {};
    customTypeNames.forEach(cType => {
      let list = teamsWithTotals.filter(t => (t.type || t.team_type || '').trim() === cType).sort(sortFunc);
      if (filterSociety) {
        list = list.filter(t => t.society === filterSociety);
      }
      customTypeGroups[cType] = list;
    });

    const all = teamsWithTotals.sort(sortFunc);

    // Filter by society if selected
    let filteredA = groupA;
    let filteredB = groupB;
    let filteredHunters = hunters;
    let filteredLibera = libera;
    let filteredAll = all;

    if (filterSociety) {
      filteredA = groupA.filter(t => t.society === filterSociety);
      filteredB = groupB.filter(t => t.society === filterSociety);
      filteredHunters = hunters.filter(t => t.society === filterSociety);
      filteredLibera = libera.filter(t => t.society === filterSociety);
      filteredAll = all.filter(t => t.society === filterSociety);
    }

    let result = [];
    if (selectedTypeFilter === 'A') result = filteredA;
    else if (selectedTypeFilter === 'B') result = filteredB;
    else if (selectedTypeFilter === 'CA') result = filteredHunters;
    else if (selectedTypeFilter === 'LIBERA') result = filteredLibera;
    else if (customTypeGroups[selectedTypeFilter]) result = customTypeGroups[selectedTypeFilter];
    else result = filteredAll;

    return { 
      groupA: filteredA, 
      groupB: filteredB, 
      hunters: filteredHunters, 
      libera: filteredLibera, 
      customTypeGroups,
      customTypeNames,
      filtered: result 
    };
  }, [teams, results, filterSociety, selectedTypeFilter]);

  const hasFinalSeries = useMemo(() => {
    return sortedAndGroupedTeams.filtered.some(team => {
      return (team.member_ids || []).some((id: string | number) => {
        const result = results.find(r => String(r.user_id) === String(id));
        return result?.scores && result.scores[4] !== undefined && result.scores[4] !== null && result.scores[4] !== '' && Number(result.scores[4]) > 0;
      });
    });
  }, [sortedAndGroupedTeams.filtered, results]);

  const societies = useMemo(() => {
    const socs = new Set<string>();
    results.forEach(r => {
      const s = r.society_at_time || r.society;
      if (s) socs.add(s);
    });
    return Array.from(socs).sort();
  }, [results]);

  const teamTypes = useMemo(() => {
    const list: Array<{ id: string; name: string; size: number }> = [];
    const normDisc = normalizeDiscipline(event.discipline);
    if (normDisc === Discipline.PC) {
      list.push(
        { id: 'PC_A', name: t('team_section_a_name') || 'Settore A (PC)', size: 3 },
        { id: 'PC_B', name: t('team_section_b_name') || 'Settore B (PC)', size: 3 }
      );
    } else if (normDisc === Discipline.SP || normDisc === Discipline.CK || normDisc === Discipline.DCK) {
      list.push(
        { id: 'SP_A', name: t('team_cat_a_name') || 'Tipologia A', size: 6 },
        { id: 'SP_B', name: t('team_qual_b_name') || 'Tipologia B', size: 3 }
      );
    } else {
      list.push(
        { id: 'TAV_FITAV', name: 'Squadra Tesserati', size: 3 }
      );
    }
    list.push(
      { id: 'Regioni', name: 'Rappresentativa Regionale', size: 99 },
      { id: 'CACCIATORI', name: 'Squadre Cacciatori', size: 99 },
      { id: 'SQUADRA_TIRATORI', name: 'Squadra Tiratori (Mista/Libera)', size: 99 } // No limit, using 99 as a placeholder for "no limit"
    );

    // Also include any custom types already used in existing teams
    const existingCustomTypes = new Set<string>();
    teams.forEach(t => {
      const tVal = (t.type || t.team_type || '').trim();
      if (tVal && !list.some(item => item.id.toLowerCase() === tVal.toLowerCase())) {
        existingCustomTypes.add(tVal);
      }
    });

    existingCustomTypes.forEach(cType => {
      list.push({ id: cType, name: cType, size: 99 });
    });

    return list;
  }, [event.discipline, t, teams]);

  const availableShooters = useMemo(() => {
    // If it's a SQUADRA_LIBERA or Regioni (or custom without strict society), don't filter strictly by society
    const typeUpper = (formData.type || '').toUpperCase();
    const isCrossSociety = typeUpper === 'SQUADRA_TIRATORI' || typeUpper === 'REGIONI' || typeUpper.includes('REGION') || !formData.society;
    
    const registeredUserIds = new Set(results.map(r => String(r.user_id)));
    
    // Get all users belonging to the selected society (if not CrossSociety)
    return users.filter(u => {
      if (!registeredUserIds.has(String(u.id))) return false;
      
      if (!isCrossSociety && formData.society) {
        const s = (u.society || '').toLowerCase().trim();
        const formSoc = (formData.society || '').toLowerCase().trim();
        if (s !== formSoc) return false;
      }
      
      // Check if the user is already in a team for this event
      const isUserInAnotherTeam = teams.some(t => String(t.id) !== String(editingTeamId) && (t.member_ids || []).some((mId: any) => String(mId) === String(u.id)));
      if (isUserInAnotherTeam) {
        return false;
      }
      
      return true;
    });
  }, [users, results, formData.society, formData.type, editingTeamId, teams]);

  const mappedShooters = useMemo(() => availableShooters.map(s => ({
    ...s,
    name: s.name || s.user_name,
    surname: s.surname || s.user_surname
  })), [availableShooters]);

  const validateTeam = () => {
    if (!formData.name || !formData.type) return t('fill_required_fields');
    if (formData.memberIds.length < 1) {
      return 'La squadra deve avere almeno un partecipante';
    }

    const members = formData.memberIds.map(id => users.find(u => String(u.id) === String(id))).filter(Boolean);
    
    const getCat = (m: any) => {
      const userResult = results.find(r => String(r.user_id) === String(m.id));
      const cat = (userResult?.category_at_time && userResult.category_at_time !== 'N/D')
        ? userResult.category_at_time
        : resolveCategoryForDiscipline(m, event.discipline);
      return (cat || '').toLowerCase().trim();
    };
    const getQual = (m: any) => {
      const userResult = results.find(r => String(r.user_id) === String(m.id));
      return (userResult?.qualification_at_time || m.qualification || '').toLowerCase().trim();
    };

    const countCat = (cats: string[]) => members.filter(m => cats.some(c => getCat(m).includes(c))).length;
    const countCatEccellenza = () => members.filter(m => {
      const cat = getCat(m);
      return cat === 'e' || cat.includes('eccellenza');
    }).length;
    const countQual = (quals: string[]) => members.filter(m => quals.some(q => getQual(m).includes(q))).length;

    if (formData.type === 'PC_A') {
      const ecc = countCatEccellenza();
      if (ecc > 1) return t('max_ecc_reached');
    } else if (formData.type === 'PC_B') {
      const ecc = countCatEccellenza();
      const prima = countCat(['prima', '1', '1°', '1a', '1^', '1*']);
      const seconda = countCat(['seconda', '2', '2°', '2a', '2^', '2*']);
      if (ecc > 0 || prima > 0) return t('no_ecc_prima_allowed');
      if (seconda > 2) return t('max_seconda_reached');
    } else if (formData.type === 'SP_A') {
      const ecc = countCatEccellenza();
      const prima = countCat(['prima', '1', '1°', '1a', '1^', '1*']);
      if (ecc > 1) return t('max_ecc_reached');
      if (ecc + prima > 3) return t('max_ecc_prima_three_reached');
    } else if (formData.type === 'SP_B') {
      const senJun = countQual(['senior', 'junior']);
      if (senJun > 2) return t('max_sen_jun_reached');
    }

    return null;
  };

  const handleSave = async () => {
    const error = validateTeam();
    if (error) {
      if (triggerToast) triggerToast(error, 'error');
      else alert(error);
      return;
    }

    try {
      const url = editingTeamId 
        ? `/api/events/${event.id}/teams/${editingTeamId}`
        : `/api/events/${event.id}/teams`;
      
      const method = editingTeamId ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          ...formData,
          member_ids: formData.memberIds
        })
      });

      if (res.ok) {
        if (triggerToast) triggerToast('Squadra salvata con successo', 'success');
        setIsCreating(false);
        setEditingTeamId(null);
        setFormData({ name: '', society: '', type: '', memberIds: [] });
        onTeamsUpdate();
      } else {
        const data = await res.json();
        if (triggerToast) triggerToast(data.error || 'Errore nel salvataggio', 'error');
      }
    } catch (err) {
      console.error(err);
      if (triggerToast) triggerToast('Errore di rete', 'error');
    }
  };

  const handleDelete = async (teamId: number) => {
    if (triggerConfirm) {
      triggerConfirm(
        'Elimina Squadra',
        'Sei sicuro di voler eliminare questa squadra?',
        async () => {
          try {
            const res = await fetch(`/api/events/${event.id}/teams/${teamId}`, {
              method: 'DELETE',
              headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
              if (triggerToast) triggerToast('Squadra eliminata', 'success');
              onTeamsUpdate();
            }
          } catch (err) {
            console.error(err);
          }
        },
        'Elimina',
        'danger'
      );
    }
  };

  const handleSendTeam = async (teamId: number) => {
    try {
      const res = await fetch(`/api/events/${event.id}/teams/${teamId}/send`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (res.ok) {
        if (triggerToast) triggerToast(t('team_sent_success'), 'success');
        onTeamsUpdate();
      } else {
        const data = await res.json();
        if (triggerToast) triggerToast(data.error || 'Errore nell\'invio', 'error');
      }
    } catch (err) {
      console.error(err);
      if (triggerToast) triggerToast('Errore di rete', 'error');
    }
  };



  if (teamTypes.length === 0) {
    return (
      <div className="text-center py-12 text-neutral-500 dark:text-neutral-400">
        <i className="fas fa-users-slash text-4xl mb-3 opacity-50"></i>
        <p>La gestione squadre non è disponibile per questa disciplina.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {!isCreating && !editingTeamId && (
        <div className="flex justify-end">
          <button
            onClick={() => setIsCreating(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-[#ffffff] font-bold text-sm transition-all"
          >
            <i className="fas fa-plus"></i>
            {t('new_team_label')}
          </button>
        </div>
      )}

      {(isCreating || editingTeamId) && !readOnly && (
        <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6">
          <h3 className="text-lg font-bold text-neutral-900 dark:text-[#ffffff] mb-4">
            {editingTeamId ? t('edit_team_title') : t('new_team_title')}
          </h3>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <div>
              <label className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-widest mb-2">{t('team_name_label')}</label>
              <input
                type="text"
                value={formData.name}
                onChange={e => setFormData({...formData, name: e.target.value})}
                className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none"
                placeholder={t('team_name_placeholder')}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-widest mb-2">{t('society')}</label>
              {currentUser?.role === 'society' ? (
                <input 
                  type="text" 
                  readOnly 
                  value={formData.society} 
                  className="w-full bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-600 dark:text-neutral-400 opacity-75 cursor-not-allowed outline-none" 
                />
              ) : (
                <SocietySearch
                  value={formData.society}
                  onChange={(val) => setFormData({...formData, society: val, memberIds: []})}
                  societies={allSocieties.length > 0 ? allSocieties : societies.map(s => ({ name: s, id: s }))}
                  placeholder="Seleziona Società (Opzionale)"
                  className="w-full"
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-widest mb-2">{t('team_type_label')}</label>
              <div className="space-y-2">
                <input
                  type="text"
                  value={formData.type}
                  onChange={e => {
                    const val = e.target.value;
                    const targetSoc = val.toUpperCase() === 'CACCIATORI' ? 'Cacciatori' : (currentUser?.role === 'society' ? (currentUser.society || '') : (formData.society === 'Cacciatori' ? '' : formData.society));
                    setFormData({...formData, type: val, society: targetSoc});
                  }}
                  placeholder="Es. Settore A, Veterani, Trofeo..."
                  className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2 text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none"
                />
                <div className="flex flex-wrap gap-1">
                  {teamTypes.map(t => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        const targetSoc = t.id === 'CACCIATORI' ? 'Cacciatori' : (currentUser?.role === 'society' ? (currentUser.society || '') : (formData.society === 'Cacciatori' ? '' : formData.society));
                        setFormData({...formData, type: t.id, society: targetSoc, memberIds: []});
                      }}
                      className={`text-[9px] font-bold px-2 py-1 rounded-lg border transition-all ${formData.type === t.id ? 'bg-orange-600 border-orange-500 text-[#ffffff]' : 'bg-neutral-100 dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'}`}
                    >
                      {t.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="mb-6">
            {formData.type === 'SP_A' && (
              <div className="mb-4 p-3 bg-blue-500/10 border border-blue-500/25 rounded-lg flex gap-3 text-sm text-blue-700 dark:text-blue-200">
                <i className="fas fa-info-circle mt-0.5 text-blue-500 dark:text-blue-400"></i>
                <p>
                  <strong>{t('composition_note_title')}</strong> {t('composition_note_body')}
                </p>
              </div>
            )}
            <label className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-widest mb-2">
              Seleziona Membri Squadra ({formData.memberIds.length} selezionati)
            </label>
            <ShooterSearch 
              value={formData.memberIds}
              onChange={(val) => {
                if (Array.isArray(val)) {
                  setFormData({ ...formData, memberIds: val });
                }
              }}
              shooters={mappedShooters}
              useId={true}
              multiple={true}
              discipline={event.discipline}
              placeholder={t('search_select_shooters_placeholder')}
              className="w-full"
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-neutral-200 dark:border-neutral-800">
            <button
              onClick={() => {
                setIsCreating(false);
                setEditingTeamId(null);
                setFormData({ name: '', society: '', type: '', memberIds: [] });
              }}
              className="px-4 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold text-sm transition-all"
            >
              {t('cancel')}
            </button>
            <button
              onClick={handleSave}
              className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-[#ffffff] font-bold text-sm transition-all"
            >
              {t('save_team_label')}
            </button>
          </div>
        </div>
      )}

      {!isCreating && (
        <div className="flex flex-wrap gap-2 mb-6">
          <button
            onClick={() => setSelectedTypeFilter('ALL')}
            className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${selectedTypeFilter === 'ALL' ? 'bg-orange-600 border-orange-600 text-[#ffffff]' : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'}`}
          >
            {t('all_teams')}
          </button>
          {sortedAndGroupedTeams.groupA.length > 0 && (
            <button
              onClick={() => setSelectedTypeFilter('A')}
              className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${selectedTypeFilter === 'A' ? 'bg-orange-600 border-orange-600 text-[#ffffff]' : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'}`}
            >
              {t('squads_a')}
            </button>
          )}
          {sortedAndGroupedTeams.groupB.length > 0 && (
            <button
              onClick={() => setSelectedTypeFilter('B')}
              className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${selectedTypeFilter === 'B' ? 'bg-orange-600 border-orange-600 text-[#ffffff]' : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'}`}
            >
              {t('squads_b')}
            </button>
          )}
          {sortedAndGroupedTeams.hunters.length > 0 && (
            <button
              onClick={() => setSelectedTypeFilter('CA')}
              className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${selectedTypeFilter === 'CA' ? 'bg-orange-600 border-orange-600 text-[#ffffff]' : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'}`}
            >
              Squadre Cacciatori (CA)
            </button>
          )}
          {sortedAndGroupedTeams.libera.length > 0 && (
            <button
              onClick={() => setSelectedTypeFilter('LIBERA')}
              className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${selectedTypeFilter === 'LIBERA' ? 'bg-orange-600 border-orange-600 text-[#ffffff]' : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'}`}
            >
              Squadra Tiratori
            </button>
          )}
          {sortedAndGroupedTeams.customTypeNames.map(cName => {
            const count = sortedAndGroupedTeams.customTypeGroups[cName]?.length || 0;
            if (count === 0) return null;
            return (
              <button
                key={cName}
                onClick={() => setSelectedTypeFilter(cName)}
                className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${selectedTypeFilter === cName ? 'bg-orange-600 border-orange-600 text-[#ffffff]' : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700'}`}
              >
                {cName} ({count})
              </button>
            );
          })}
        </div>
      )}

      <div className="space-y-8">
        {!isCreating && sortedAndGroupedTeams.filtered.length > 0 && (
          <div className="overflow-x-auto bg-[#ffffff] dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800">
            <table className="w-full text-left border-collapse min-w-[700px]">
              <thead>
                <tr className="bg-neutral-50 dark:bg-neutral-950 border-b border-neutral-200 dark:border-neutral-800 text-[9px] uppercase font-black tracking-widest text-neutral-500 dark:text-neutral-400">
                  <th className="py-2.5 px-3 w-10">Pos</th>
                  <th className="py-2.5 px-3 w-28">Sq</th>
                  <th className="py-2.5 px-3">Nominativo</th>
                  <th className="py-2.5 px-3">Tessera</th>
                  <th className="py-2.5 px-3">Cat</th>
                  <th className="py-2.5 px-3">Qual</th>
                  <th className="py-2.5 px-3 text-center">S. 1</th>
                  <th className="py-2.5 px-3 text-center">S. 2</th>
                  <th className="py-2.5 px-3 text-center">S. 3</th>
                  <th className="py-2.5 px-3 text-center">S. 4</th>
                  {hasFinalSeries && <th className="py-2.5 px-3 text-center">S. Fin.</th>}
                  <th className="py-2.5 px-3 text-right">Tot</th>
                  <th className="py-2.5 px-3 text-right">Sp.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {sortedAndGroupedTeams.filtered.map((team, tIdx) => {
                  const teamMembers = (team.member_ids || []).map((id: string | number) => {
                    const result = results.find(r => String(r.user_id) === String(id));
                    const user = users.find(u => String(u.id) === String(id));
                    const teamMember = (team.members || []).find((m: any) => String(m.id) === String(id));
                    return {
                      id: id,
                      user_id: id,
                      user_name: result?.user_name || user?.name || teamMember?.first_name || 'Sconosciuto',
                      user_surname: result?.user_surname || user?.surname || teamMember?.last_name || '',
                      society: result?.society_at_time || result?.society || user?.society || '',
                      category: (result?.category_at_time && result.category_at_time !== 'N/D')
                        ? result.category_at_time
                        : ((user || teamMember)
                          ? resolveCategoryForDiscipline(user || teamMember, event.discipline)
                          : (teamMember?.category || 'N/D')),
                      qualification: result?.qualification_at_time || user?.qualification || teamMember?.qualification || '',
                      shooter_code: result?.shooter_code || user?.shooter_code || '',
                      totalscore: result?.totalscore || 0,
                      scores: result?.scores || [],
                      shoot_off: result?.shoot_off || ''
                    };
                  }).sort((a: any, b: any) => b.totalscore - a.totalscore);

                  const teamShootOffTotal = teamMembers.reduce((sum: number, m: any) => {
                    const val = m.shoot_off !== undefined && m.shoot_off !== null ? parseInt(String(m.shoot_off), 10) : 0;
                    return sum + (isNaN(val) ? 0 : val);
                  }, 0);

                  return (
                    <React.Fragment key={team.id}>
                      {teamMembers.map((m: any, mIdx: number) => (
                        <tr key={`${team.id}-m-${m.id}`} className="group hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors">
                          <td className="py-2 px-3 border-r border-neutral-200 dark:border-neutral-800">
                            {mIdx === 0 && (
                              <div className="flex flex-col items-center">
                                <span className={`w-7 h-7 rounded-full flex items-center justify-center font-black text-xs transition-all ${tIdx < 3 ? 'bg-orange-600 text-[#ffffff]' : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'}`}>
                                  {tIdx + 1}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 font-black text-[11px] text-blue-600 dark:text-blue-400 uppercase tracking-widest border-r border-neutral-200 dark:border-neutral-800">
                            {mIdx === 0 && (
                              <>
                                <div className="flex items-center gap-1.5">
                                  <span className="font-bold">{team.name}</span>
                                  {(team.type || team.team_type) && (() => {
                                    const typeVal = team.type || team.team_type || '';
                                    let displayType = typeVal;
                                    if (typeVal === 'A' || typeVal.includes('(A)') || typeVal.includes('_A')) displayType = 'A';
                                    else if (typeVal === 'B' || typeVal.includes('(B)') || typeVal.includes('_B')) displayType = 'B';
                                    return <span className="text-[8px] font-black uppercase tracking-widest text-[#c2410c] dark:text-[#fb923c] bg-orange-500/10 border border-orange-500/20 px-1.5 py-0.5 rounded-full">{displayType}</span>;
                                  })()}
                                </div>
                              </>
                            )}
                          </td>
                          <td className="py-2 px-3 font-bold text-neutral-900 dark:text-neutral-200 uppercase text-[11px]">
                            <div>
                              <span>{m.user_surname} {m.user_name}</span>
                              {m.society && m.society.toLowerCase().trim() !== (team.name || '').toLowerCase().trim() && (
                                <div className="text-[9px] font-normal text-neutral-500 dark:text-neutral-400 capitalize tracking-normal">
                                  {m.society}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-[9px] font-mono text-neutral-500 dark:text-neutral-400 uppercase">
                            {m.shooter_code}
                          </td>
                          <td className="py-2 px-3 text-[9px] font-black text-neutral-600 dark:text-neutral-400 uppercase">
                            {m.category}
                          </td>
                          <td className="py-2 px-3 text-[9px] font-black text-neutral-600 dark:text-neutral-400 uppercase">
                            {m.qualification}
                          </td>
                          {[0, 1, 2, 3, 4].map(sIdx => {
                            if (sIdx === 4 && !hasFinalSeries) return null;
                            return (
                              <td key={sIdx} className={`py-2 px-3 text-center tabular-nums text-xs ${m.scores[sIdx] === 25 ? 'text-red-500 font-black' : 'text-neutral-600 dark:text-neutral-400'}`}>
                                {m.scores[sIdx] !== undefined ? m.scores[sIdx] : '--'}
                              </td>
                            );
                          })}
                          <td className="py-2 px-3 text-right font-black text-neutral-900 dark:text-[#ffffff] tabular-nums text-xs">
                            {m.totalscore}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums text-neutral-500 dark:text-neutral-400 text-[11px]">
                            {m.shoot_off}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-emerald-500/10 border-b-2 border-emerald-500/30">
                        <td className="py-2 px-3 border-r border-emerald-500/20"></td>
                        <td className="py-2 px-3 border-r border-emerald-500/20"></td>
                        <td colSpan={4} className="py-2 px-3 text-[9px] font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-[0.2em]">{team.name} - TOTAL</td>
                        {[0, 1, 2, 3].map(sIdx => {
                          const seriesSum = teamMembers.reduce((sum: number, m: any) => sum + (m.scores[sIdx] || 0), 0);
                          return (
                            <td key={sIdx} className="py-2 px-3 text-center font-black text-emerald-700 dark:text-emerald-400 tabular-nums text-xs">
                              {seriesSum || '--'}
                            </td>
                          )
                        })}
                        {hasFinalSeries && (
                          <td className="py-2 px-3 text-center font-black text-emerald-700 dark:text-emerald-400 tabular-nums text-xs">
                            {teamMembers.reduce((sum: number, m: any) => sum + (m.scores[4] || 0), 0) || '0'}
                          </td>
                        )}
                        <td className="py-2 px-3 text-right font-black text-[#ffffff] bg-emerald-600">
                          <div className="flex flex-col items-end justify-center">
                            <span className="text-base tabular-nums">{team.totalScore}</span>
                            {teamShootOffTotal > 0 && (
                              <span className="text-[9px] text-amber-200 font-black leading-none mt-0.5 uppercase tracking-wider">
                                (Barrage: {teamShootOffTotal})
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right bg-emerald-600 font-black text-[#ffffff] tabular-nums text-xs">
                          {teamShootOffTotal > 0 ? teamShootOffTotal : '-'}
                        </td>
                      </tr>
                      {!readOnly && (
                         <tr className="bg-neutral-50 dark:bg-neutral-950/60">
                           <td colSpan={hasFinalSeries ? 13 : 12} className="py-2 px-3 text-right border-b border-neutral-200 dark:border-neutral-800">
                              <div className="flex justify-end gap-3 items-center">
                                {team.is_sent ? (
                                  <span className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500/10 rounded-lg">
                                    <i className="fas fa-check-circle"></i> {t('team_confirmed_sent')}
                                  </span>
                                ) : (
                                  <button
                                    onClick={() => handleSendTeam(team.id)}
                                    className="px-4 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-[#ffffff] font-black text-[10px] uppercase tracking-widest transition-all"
                                  >
                                    {t('send_team_btn')}
                                  </button>
                                )}
                                <button
                                  onClick={() => {
                                    setFormData({
                                      name: team.name,
                                      society: team.society,
                                      type: team.type || '',
                                      memberIds: teamMembers.map((m: any) => m.user_id)
                                    });
                                    setEditingTeamId(team.id);
                                    setIsCreating(true);
                                  }}
                                  className="w-8 h-8 rounded-lg bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] hover:bg-neutral-300 dark:hover:bg-neutral-700 flex items-center justify-center transition-all"
                                >
                                  <i className="fas fa-edit text-xs"></i>
                                </button>
                                <button
                                  onClick={() => handleDelete(team.id)}
                                  className="w-8 h-8 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-[#ffffff] flex items-center justify-center transition-all"
                                >
                                  <i className="fas fa-trash text-xs"></i>
                                </button>
                              </div>
                           </td>
                         </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {teams.length === 0 && !isCreating && (
          <div className="col-span-full text-center py-16 bg-[#ffffff] dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 border-dashed">
            <div className="w-20 h-20 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center mx-auto mb-6">
              <i className="fas fa-users text-3xl text-neutral-400 dark:text-neutral-500"></i>
            </div>
            <h4 className="text-lg font-black text-neutral-700 dark:text-neutral-300 uppercase tracking-widest">{t('no_teams_registered')}</h4>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-2">{t('add_first_team_desc')}</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default TeamManager;
