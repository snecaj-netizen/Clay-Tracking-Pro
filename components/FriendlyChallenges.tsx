import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import ShooterSearch from './ShooterSearch';
import SocietySearch from './SocietySearch';
import { useUI } from '../contexts/UIContext';
import { Discipline, getDisciplineAcronym, normalizeDiscipline } from '../types';
import { resolveCategoryForDiscipline, formatCategoryDisplay } from '../ratingUtils';

interface FriendlyChallengesProps {
  user: any;
  token: string;
  societies: any[];
}

interface ChallengingShooter {
  id?: number | string; // user id or random string
  name: string;
  category: string;
  qualification: string;
  scores: number[]; // e.g. [22] or empty
  hit_misses: number[][]; // target by target: 1 = hit, 0 = miss. Array of rounds, e.g. [ [1,0,1,1,...] ]
}

interface FriendlyChallenge {
  id: string;
  creator_id: number;
  name: string;
  discipline: string;
  location: string;
  group_by_category: boolean;
  shooters: ChallengingShooter[];
  status: 'ongoing' | 'completed';
  created_at: string;
}

const DISCIPLINES = [
  Discipline.FO,
  Discipline.CK,
  Discipline.SP,
  Discipline.SK,
  Discipline.FU,
  Discipline.EL,
  Discipline.TC,
];

const CATEGORIES = ['E', '1*', '2*', '3*', 'CACC', 'AMA', 'N/D'];

const formatFriendlyDisciplineCategory = (
  shooterObj: any,
  targetDiscipline: string | Discipline,
  fallback = 'N/D'
): string => {
  if (!shooterObj) return fallback;
  const resolved = resolveCategoryForDiscipline(shooterObj, targetDiscipline);
  return formatCategoryDisplay(resolved, fallback);
};

const getFriendlySeriesLayout = (disciplineStr: string) => {
  const norm = normalizeDiscipline(disciplineStr);
  if (norm === Discipline.FO) {
    return { name: 'Pedana', groups: [5, 5, 5, 5, 5] };
  }
  if (norm === Discipline.CK) {
    return { name: 'Piazzola', groups: [5, 5, 5, 5, 5] };
  }
  if (norm === Discipline.SP) {
    return { name: 'Piazzola', groups: [9, 9, 7] };
  }
  if (norm === Discipline.SK || norm === Discipline.SK_ISSF) {
    return { name: 'Stazione', groups: [3, 3, 3, 3, 3, 3, 3, 4] };
  }
  if (norm === Discipline.FU) {
    return { name: 'Pedana', groups: [5, 5, 5, 5, 5] };
  }
  if (norm === Discipline.EL) {
    return { name: 'Serie', groups: [12, 13] }; // 25 targets partitioned as 12 and 13
  }
  if (norm === Discipline.TC) {
    return { name: 'Pedana', groups: [5, 5, 5, 5] }; // TC can have 20 targets
  }
  return { name: 'Pedana', groups: [5, 5, 5, 5, 5] };
};

const FriendlyChallenges: React.FC<FriendlyChallengesProps> = ({ user, token, societies }) => {
  const { triggerToast, triggerConfirm } = useUI();
  const [challenges, setChallenges] = useState<FriendlyChallenge[]>([]);
  const [shootersList, setShootersList] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [viewState, setViewState] = useState<'list' | 'create' | 'shoot' | 'results'>('list');
  const [resultsRoundFilter, setResultsRoundFilter] = useState<number | 'global'>('global');

  // Active state
  const [selectedChallenge, setSelectedChallenge] = useState<FriendlyChallenge | null>(null);
  const [editingChallengeId, setEditingChallengeId] = useState<string | null>(null);
  const [isProvisionalStanding, setIsProvisionalStanding] = useState(false);
  const [useCategoryGrouping, setUseCategoryGrouping] = useState(false);
  
  // Inline additions during challenge
  const [isAddingShooterInline, setIsAddingShooterInline] = useState(false);
  const [inlineSearchValue, setInlineSearchValue] = useState<any[]>([]);
  const [inlineManualName, setInlineManualName] = useState('');
  const [inlineManualCategory, setInlineManualCategory] = useState('N/D');
  
  // Create state
  const [challengeName, setChallengeName] = useState('');
  const [discipline, setDiscipline] = useState<string>(Discipline.FO);
  const [location, setLocation] = useState('');
  const [groupByCategory, setGroupByCategory] = useState(false);
  const [selectedShooters, setSelectedShooters] = useState<ChallengingShooter[]>([]);
  
  // Custom manual manual shooter entry state
  const [searchShootersValue, setSearchShootersValue] = useState<any[]>([]);
  const [manualShooterName, setManualShooterName] = useState('');
  const [manualShooterCategory, setManualShooterCategory] = useState('N/D');

  // Real-time shooting state
  const [activeShooterIdx, setActiveShooterIdx] = useState(0);
  const [activeRoundIdx, setActiveRoundIdx] = useState(0);
  const [activeTargetIdx, setActiveTargetIdx] = useState(0);
  const [manualInputVal, setManualInputVal] = useState<string | null>(null);
  const [isSavingChallenge, setIsSavingChallenge] = useState(false);

  const navigateToViewState = (newState: 'list' | 'create' | 'shoot' | 'results', replace: boolean = false) => {
    const currentHistState = window.history.state || {};

    if (newState === 'list') {
      setViewState('list');
      setSelectedChallenge(null);
      window.history.replaceState({ ...currentHistState, challengeViewState: undefined }, '');
      return;
    }

    if (newState === viewState) return;

    const updatedState = {
      ...currentHistState,
      challengeViewState: newState
    };
    if (replace) {
      window.history.replaceState(updatedState, '');
    } else {
      window.history.pushState(updatedState, '');
    }
    setViewState(newState);
  };

  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      if (event.state && event.state.view === 'le-tue-gare') {
        const challengeState = event.state.challengeViewState || 'list';
        setViewState(challengeState);
      } else {
        setViewState('list');
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  // Load challenges and registered shooters
  const loadChallenges = async () => {
    setIsLoading(true);
    try {
      const headers = { 'Authorization': `Bearer ${token}` };
      const res = await fetch('/api/friendly-challenges', { headers });
      if (res.ok) {
        const data = await res.json();
        // Parse shooters standard JSON
        const parsed = data.map((c: any) => {
          let shooters = typeof c.shooters === 'string' ? JSON.parse(c.shooters) : c.shooters;
          if (Array.isArray(shooters)) {
            shooters = shooters.map((s: any) => {
              let hm = s.hit_misses || [];
              if (Array.isArray(hm)) {
                // If any round is null/undefined, replace it with a clean array of -1
                hm = hm.map((row: any) => (Array.isArray(row) ? row : Array(25).fill(-1)));
              } else {
                hm = [Array(25).fill(-1)];
              }
              return {
                ...s,
                scores: Array.isArray(s.scores) ? s.scores : [0],
                hit_misses: hm
              };
            });
          }
          return {
            ...c,
            shooters
          };
        });
        setChallenges(parsed);
        
        // Also update selectedChallenge if it is currently open, so it doesn't have stale/broken values!
        if (selectedChallenge) {
          const currentUpdated = parsed.find((c: any) => c.id === selectedChallenge.id);
          if (currentUpdated) {
            setSelectedChallenge(currentUpdated);
            setUseCategoryGrouping(currentUpdated.group_by_category || false);
          }
        }
      }
    } catch (err) {
      console.error('Error loading challenges:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const loadShootersList = async () => {
    try {
      const headers = { 'Authorization': `Bearer ${token}` };
      const res = await fetch('/api/shooters-list', { headers });
      if (res.ok) {
        const data = await res.json();
        setShootersList(data);
      }
    } catch (err) {
      console.error('Error loading shooters list:', err);
    }
  };

  useEffect(() => {
    loadChallenges();
    loadShootersList();
  }, [token]);

  const findShooterProfile = (shooterId: number | string | undefined, shooterName?: string) => {
    if (shooterId !== undefined && shooterId !== null) {
      if (String(shooterId).startsWith('manual_')) return null;
      const fromList = shootersList.find(s => String(s.id) === String(shooterId));
      if (fromList) return fromList;
      if (user && String(user.id) === String(shooterId)) return user;
    }
    if (shooterName) {
      const normName = shooterName.trim().toLowerCase();
      const fromList = shootersList.find(
        s =>
          `${s.surname || ''} ${s.name || ''}`.trim().toLowerCase() === normName ||
          `${s.name || ''} ${s.surname || ''}`.trim().toLowerCase() === normName
      );
      if (fromList) return fromList;
      if (user) {
        const u1 = `${user.surname || ''} ${user.name || ''}`.trim().toLowerCase();
        const u2 = `${user.name || ''} ${user.surname || ''}`.trim().toLowerCase();
        if (normName === u1 || normName === u2) return user;
      }
    }
    return null;
  };

  const getEffectiveShooterCategory = (
    shooter: ChallengingShooter,
    targetDiscipline: string | Discipline
  ): string => {
    if (shooter.id && String(shooter.id).startsWith('manual_')) {
      return formatCategoryDisplay(shooter.category, 'N/D');
    }
    const profile = findShooterProfile(shooter.id, shooter.name);
    if (profile) {
      return formatFriendlyDisciplineCategory(profile, targetDiscipline, 'N/D');
    }
    return formatCategoryDisplay(shooter.category, 'N/D');
  };

  // Sync creator as default selected shooter on mount
  useEffect(() => {
    if (user && selectedShooters.length === 0) {
      setSelectedShooters([
        {
          id: user.id,
          name: `${user.surname} ${user.name}`,
          category: formatFriendlyDisciplineCategory(user, discipline),
          qualification: user.qualification || '',
          scores: [0],
          hit_misses: [Array(25).fill(0)]
        }
      ]);
    }
  }, [user]);

  // Recalculate registered shooters' categories whenever discipline or shootersList changes
  useEffect(() => {
    setSelectedShooters(prev => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next = prev.map(s => {
        if (s.id && String(s.id).startsWith('manual_')) return s;
        const profile = findShooterProfile(s.id, s.name);
        if (!profile) return s;
        const resolvedCat = formatFriendlyDisciplineCategory(profile, discipline, 'N/D');
        if (resolvedCat !== s.category) {
          changed = true;
          return { ...s, category: resolvedCat };
        }
        return s;
      });
      return changed ? next : prev;
    });
  }, [discipline, shootersList, user]);

  const handleStartEditChallenge = (c: FriendlyChallenge, e: React.MouseEvent) => {
    e.stopPropagation();
    const normDisc = normalizeDiscipline(c.discipline) || Discipline.FO;
    setEditingChallengeId(c.id);
    setChallengeName(c.name);
    setDiscipline(normDisc);
    setLocation(c.location || '');
    setGroupByCategory(c.group_by_category || false);
    setSelectedShooters(
      (c.shooters || []).map(s => ({
        ...s,
        category: getEffectiveShooterCategory(s, normDisc),
      }))
    );
    setSearchShootersValue([]);
    navigateToViewState('create');
  };

  const handleCancelEditOrCreate = () => {
    setEditingChallengeId(null);
    setChallengeName('');
    setLocation('');
    setGroupByCategory(false);
    setSearchShootersValue([]);
    if (user) {
      setSelectedShooters([
        {
          id: user.id,
          name: `${user.surname} ${user.name}`,
          category: formatFriendlyDisciplineCategory(user, discipline),
          qualification: user.qualification || '',
          scores: [0],
          hit_misses: [Array(25).fill(0)]
        }
      ]);
    } else {
      setSelectedShooters([]);
    }
    navigateToViewState('list');
  };

  const handleAddShooterInline = async () => {
    if (!selectedChallenge) return;
    
    let newShooter: ChallengingShooter | null = null;
    
    if (inlineSearchValue && inlineSearchValue.length > 0) {
      const sVal = inlineSearchValue[0];
      const sObj = shootersList.find(s => s.id === sVal || `${s.surname} ${s.name}` === sVal);
      if (sObj) {
        const exists = selectedChallenge.shooters.some(sh => String(sh.id) === String(sObj.id));
        if (exists) {
          triggerToast('Questo tiratore è già presente in pedana', 'info');
          return;
        }
        newShooter = {
          id: sObj.id,
          name: `${sObj.surname} ${sObj.name}`,
          category: formatFriendlyDisciplineCategory(sObj, selectedChallenge.discipline),
          qualification: sObj.qualification || '',
          scores: [],
          hit_misses: []
        };
      }
    } else if (inlineManualName.trim()) {
      newShooter = {
        id: 'manual_' + Math.random().toString(36).substr(2, 5),
        name: inlineManualName.trim(),
        category: inlineManualCategory,
        qualification: '',
        scores: [],
        hit_misses: []
      };
    } else {
      triggerToast('Seleziona un tesserato o inserisci un nome', 'info');
      return;
    }

    if (newShooter) {
      const challengeCopy = {
        ...selectedChallenge,
        shooters: [
          ...selectedChallenge.shooters,
          newShooter
        ]
      };
      
      const maxRounds = selectedChallenge.shooters[0]?.hit_misses?.length || 1;
      challengeCopy.shooters.forEach(s => {
        if (!s.scores) s.scores = [];
        if (!s.hit_misses) s.hit_misses = [];
        while (s.hit_misses.length < maxRounds) {
          s.hit_misses.push(Array(25).fill(-1));
        }
        while (s.scores.length < maxRounds) {
          s.scores.push(0);
        }
      });
      
      try {
        await handleUpdateChallengeOnServer(challengeCopy);
        setSelectedChallenge(challengeCopy);
        triggerToast(`${newShooter.name} aggiunto alla pedana con successo! 🎯`, 'success');
        
        setIsAddingShooterInline(false);
        setInlineSearchValue([]);
        setInlineManualName('');
        setInlineManualCategory('N/D');
      } catch {
        triggerToast('Errore durante l\'aggiunta del tiratore', 'error');
      }
    }
  };

  const handleCreateChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challengeName.trim()) {
      triggerToast('Inserisci un nome per la sfida', 'info');
      return;
    }
    if (selectedShooters.length === 0) {
      triggerToast('Aggiungi almeno un tiratore', 'info');
      return;
    }

    if (editingChallengeId) {
      const maxRounds = selectedShooters.find(s => s.hit_misses && s.hit_misses.length > 0)?.hit_misses?.length || 1;
      const mappedShooters = selectedShooters.map(s => {
        if (s.hit_misses && s.hit_misses.length > 0) {
          const newHM = [...s.hit_misses];
          while (newHM.length < maxRounds) {
            newHM.push(Array(25).fill(-1));
          }
          const newScores = [...(s.scores || [])];
          while (newScores.length < maxRounds) {
            newScores.push(0);
          }
          return {
            ...s,
            scores: newScores,
            hit_misses: newHM
          };
        }
        return {
          ...s,
          scores: Array(maxRounds).fill(0),
          hit_misses: Array(maxRounds).fill(null).map(() => Array(25).fill(-1))
        };
      });

      const payload = {
        name: challengeName,
        discipline,
        location: location || 'Campo Privato',
        group_by_category: groupByCategory,
        shooters: mappedShooters.map(s => ({
          ...s,
          category: getEffectiveShooterCategory(s, discipline),
        })),
      };

      try {
        const headers = {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        };
        const res = await fetch(`/api/friendly-challenges/${editingChallengeId}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify(payload)
        });

        if (res.ok) {
          triggerToast('Sfida modificata con successo! 💾', 'success');
          setEditingChallengeId(null);
          setChallengeName('');
          setLocation('');
          setGroupByCategory(false);
          setSearchShootersValue([]);
          loadChallenges();
          navigateToViewState('list');
        } else {
          triggerToast('Errore durante la modifica della sfida', 'error');
        }
      } catch (err) {
        console.error(err);
        triggerToast('Errore di connessione', 'error');
      }
      return;
    }

    const payload = {
      name: challengeName,
      discipline,
      location: location || 'Campo Privato',
      group_by_category: groupByCategory,
      shooters: selectedShooters.map(s => ({
        ...s,
        category: getEffectiveShooterCategory(s, discipline),
        scores: [0],
        hit_misses: [Array(25).fill(-1)]
      })),
      status: 'ongoing'
    };

    try {
      const headers = {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      };
      const res = await fetch('/api/friendly-challenges', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        const result = await res.json();
        const newChallengeObj: FriendlyChallenge = {
          ...payload,
          id: result.id,
          creator_id: user.id,
          shooters: payload.shooters as any,
          status: 'ongoing',
          created_at: new Date().toISOString()
        };
        setSelectedChallenge(newChallengeObj);
        setActiveRoundIdx(0);
        setActiveShooterIdx(0);
        setActiveTargetIdx(0);
        navigateToViewState('shoot', true);
        triggerToast('Sfida creata con successo! Inizia a sparare 🎯', 'success');
        
        setChallengeName('');
        setLocation('');
        setGroupByCategory(false);
        setSearchShootersValue([]);
        setSelectedShooters([
          {
            id: user.id,
            name: `${user.surname} ${user.name}`,
            category: formatFriendlyDisciplineCategory(user, discipline),
            qualification: user.qualification || '',
            scores: [0],
            hit_misses: [Array(25).fill(0)]
          }
        ]);
        loadChallenges();
      } else {
        triggerToast('Errore durante la creazione della sfida', 'error');
      }
    } catch (err) {
      console.error(err);
      triggerToast('Errore nel network', 'error');
    }
  };

  const handleUpdateChallengeOnServer = async (updatedChallenge: FriendlyChallenge) => {
    try {
      const headers = {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      };
      await fetch(`/api/friendly-challenges/${updatedChallenge.id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          name: updatedChallenge.name,
          discipline: updatedChallenge.discipline,
          location: updatedChallenge.location,
          group_by_category: updatedChallenge.group_by_category,
          shooters: updatedChallenge.shooters,
          status: updatedChallenge.status
        })
      });
    } catch (err) {
      console.error('Error auto-syncing challenge results:', err);
    }
  };

  const handleDeleteChallenge = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    triggerConfirm(
      'Elimina Sfida',
      'Sei sicuro di voler eliminare questa sfida? Tutti i risultati andranno persi.',
      async () => {
        try {
          const headers = { 'Authorization': `Bearer ${token}` };
          const res = await fetch(`/api/friendly-challenges/${id}`, {
            method: 'DELETE',
            headers
          });
          if (res.ok) {
            triggerToast('Sfida eliminata con successo', 'success');
            loadChallenges();
          } else {
            triggerToast('Errore nell\'eliminazione della sfida', 'error');
          }
        } catch (err) {
          console.error(err);
          triggerToast('Errore di connessione', 'error');
        }
      }
    );
  };

  // Add registered shooter from selection
  const handleShooterSelectChange = (val: any) => {
    setSearchShootersValue(val);
    if (!Array.isArray(val)) return;

    // Convert values into ChallengingShooter format
    const newShooters = val.map(v => {
      // Find shooter in list
      const sObj = shootersList.find(s => s.id === v || `${s.surname} ${s.name}` === v);
      if (sObj) {
        return {
          id: sObj.id,
          name: `${sObj.surname} ${sObj.name}`,
          category: formatFriendlyDisciplineCategory(sObj, discipline),
          qualification: sObj.qualification || '',
          scores: [0],
          hit_misses: [Array(25).fill(0)]
        };
      }
      return null;
    }).filter(Boolean) as ChallengingShooter[];

    // Ensure we always have creator
    const hasCreator = newShooters.some(s => s.id === user.id);
    const creatorObj: ChallengingShooter = {
      id: user.id,
      name: `${user.surname} ${user.name}`,
      category: formatFriendlyDisciplineCategory(user, discipline),
      qualification: user.qualification || '',
      scores: [0],
      hit_misses: [Array(25).fill(0)]
    };

    setSelectedShooters(hasCreator ? newShooters : [creatorObj, ...newShooters]);
  };

  // Add custom manual shooter
  const handleAddManualShooter = () => {
    if (!manualShooterName.trim()) {
      triggerToast('Inserisci un nome valido', 'info');
      return;
    }
    const exists = selectedShooters.some(s => s.name.toLowerCase() === manualShooterName.trim().toLowerCase());
    if (exists) {
      triggerToast('Tiratore già aggiunto alla sfida', 'info');
      return;
    }

    const newShooter: ChallengingShooter = {
      id: 'manual_' + Math.random().toString(36).substr(2, 5),
      name: manualShooterName.trim(),
      category: manualShooterCategory,
      qualification: '',
      scores: [0],
      hit_misses: [Array(25).fill(0)]
    };

    setSelectedShooters([...selectedShooters, newShooter]);
    setManualShooterName('');
    triggerToast(`${manualShooterName} aggiunto!`, 'success');
  };

  const handleRemoveShooter = (index: number) => {
    if (selectedShooters[index].id === user.id) {
      triggerToast('Non puoi rimuovere te stesso dall\'elenco', 'info');
      return;
    }
    const filtered = selectedShooters.filter((_, i) => i !== index);
    setSelectedShooters(filtered);
  };

  // Add a new series (round) to the active challenge
  const handleAddNewRound = () => {
    if (!selectedChallenge) return;
    
    // Deep clone challenge to avoid mutating React state directly
    const challengeCopy = {
      ...selectedChallenge,
      shooters: selectedChallenge.shooters.map(s => ({
        ...s,
        scores: [...(s.scores || [])],
        hit_misses: (s.hit_misses || []).map(row => row ? [...row] : Array(25).fill(-1))
      }))
    };
    
    challengeCopy.shooters.forEach(s => {
      // Ensure properly filled to avoid sparse/null gaps before adding
      while (s.hit_misses.length < challengeCopy.shooters[0].hit_misses.length) {
        s.hit_misses.push(Array(25).fill(-1));
      }
      while (s.scores.length < challengeCopy.shooters[0].hit_misses.length) {
        s.scores.push(0);
      }
      
      s.scores.push(0);
      s.hit_misses.push(Array(25).fill(-1));
    });

    const newRoundIdx = challengeCopy.shooters[0].hit_misses.length - 1;
    setSelectedChallenge(challengeCopy);
    setActiveRoundIdx(newRoundIdx);
    setActiveShooterIdx(0);
    setActiveTargetIdx(0);
    
    handleUpdateChallengeOnServer(challengeCopy);
    triggerToast(`Nuova serie (${newRoundIdx + 1}) aggiunta! In bocca al lupo 🎯`, 'success');
  };

  // Handle a target shot hit/miss
  const handleTargetShot = (isHit: boolean) => {
    if (!selectedChallenge) return;

    // Deep clone challenge
    const challengeCopy = {
      ...selectedChallenge,
      shooters: selectedChallenge.shooters.map(s => ({
        ...s,
        scores: [...(s.scores || [])],
        hit_misses: (s.hit_misses || []).map(row => row ? [...row] : Array(25).fill(-1))
      }))
    };
    
    const shooter = challengeCopy.shooters[activeShooterIdx];
    
    // Ensure properly initialized round and target indices to prevent sparse array nulls
    while (shooter.hit_misses.length <= activeRoundIdx) {
      shooter.hit_misses.push(Array(25).fill(-1));
    }
    while (shooter.scores.length <= activeRoundIdx) {
      shooter.scores.push(0);
    }

    if (!shooter.hit_misses[activeRoundIdx]) {
      shooter.hit_misses[activeRoundIdx] = Array(25).fill(-1);
    }

    // Set score
    shooter.hit_misses[activeRoundIdx][activeTargetIdx] = isHit ? 1 : 0;
    
    // Recalculate total targets hit
    const hits = shooter.hit_misses[activeRoundIdx].filter(x => x === 1).length;
    shooter.scores[activeRoundIdx] = hits;

    setSelectedChallenge(challengeCopy);

    // Auto Advance logic
    if (activeTargetIdx < 24) {
      setActiveTargetIdx(activeTargetIdx + 1);
    } else {
      triggerToast(`Serie conclusa ! ${shooter.name} ha totalizzato ${hits} piattelli colpiti.`, 'success');
      // Loop back or cycle through shooters
      const totalShooters = challengeCopy.shooters.length;
      const nextIdx = (activeShooterIdx + 1) % totalShooters;
      setActiveShooterIdx(nextIdx);
      
      const nextShooter = challengeCopy.shooters[nextIdx];
      // Ensure next shooter is also properly initialized up to activeRoundIdx
      while (nextShooter.hit_misses.length <= activeRoundIdx) {
        nextShooter.hit_misses.push(Array(25).fill(-1));
      }
      while (nextShooter.scores.length <= activeRoundIdx) {
        nextShooter.scores.push(0);
      }
      const unshotIdx = nextShooter.hit_misses[activeRoundIdx]?.findIndex(x => x === -1);
      const firstUnshot = unshotIdx !== undefined && unshotIdx !== -1 ? unshotIdx : 0;
      setActiveTargetIdx(firstUnshot);
    }

    // Auto Sync on Server Background
    handleUpdateChallengeOnServer(challengeCopy);
  };

  // Toggle target at specific slot manually
  const handleToggleTargetSlot = (shooterIdx: number, targetIdx: number) => {
    if (!selectedChallenge) return;

    // Deep clone challenge
    const challengeCopy = {
      ...selectedChallenge,
      shooters: selectedChallenge.shooters.map(s => ({
        ...s,
        scores: [...(s.scores || [])],
        hit_misses: (s.hit_misses || []).map(row => row ? [...row] : Array(25).fill(-1))
      }))
    };
    
    const shooter = challengeCopy.shooters[shooterIdx];
    
    // Ensure properly initialized round and target indices
    while (shooter.hit_misses.length <= activeRoundIdx) {
      shooter.hit_misses.push(Array(25).fill(-1));
    }
    while (shooter.scores.length <= activeRoundIdx) {
      shooter.scores.push(0);
    }

    if (!shooter.hit_misses[activeRoundIdx]) {
      shooter.hit_misses[activeRoundIdx] = Array(25).fill(-1);
    }

    const currentVal = shooter.hit_misses[activeRoundIdx][targetIdx];
    let newVal = -1;
    if (currentVal === -1) newVal = 1; // Unshot -> Hit
    else if (currentVal === 1) newVal = 0; // Hit -> Miss
    else newVal = -1; // Miss -> Unshot

    shooter.hit_misses[activeRoundIdx][targetIdx] = newVal;
    
    // Recalculate hits
    const hits = shooter.hit_misses[activeRoundIdx].filter(x => x === 1).length;
    shooter.scores[activeRoundIdx] = hits;

    setSelectedChallenge(challengeCopy);
    handleUpdateChallengeOnServer(challengeCopy);
  };

  // Handle manual input of score for the active round
  const handleManualScoreInput = (shooterIdx: number, val: number) => {
    if (!selectedChallenge) return;

    // Deep clone challenge
    const challengeCopy = {
      ...selectedChallenge,
      shooters: selectedChallenge.shooters.map(s => ({
        ...s,
        scores: [...(s.scores || [])],
        hit_misses: (s.hit_misses || []).map(row => row ? [...row] : Array(25).fill(-1))
      }))
    };
    
    const shooter = challengeCopy.shooters[shooterIdx];
    
    // Ensure properly initialized round and target indices
    while (shooter.hit_misses.length <= activeRoundIdx) {
      shooter.hit_misses.push(Array(25).fill(-1));
    }
    while (shooter.scores.length <= activeRoundIdx) {
      shooter.scores.push(0);
    }

    if (!shooter.hit_misses[activeRoundIdx]) {
      shooter.hit_misses[activeRoundIdx] = Array(25).fill(-1);
    }

    const clampedVal = Math.max(0, Math.min(25, val));
    const missesCount = 25 - clampedVal;

    // Fill the array: misses (0s) at the beginning, followed by hits (1s)
    const newRow = Array(25);
    for (let i = 0; i < 25; i++) {
      if (i < missesCount) {
        newRow[i] = 0;
      } else {
        newRow[i] = 1;
      }
    }

    shooter.hit_misses[activeRoundIdx] = newRow;
    shooter.scores[activeRoundIdx] = clampedVal;

    setSelectedChallenge(challengeCopy);
    handleUpdateChallengeOnServer(challengeCopy);
  };

  // End dynamic friendly match
  const handleFinishChallenge = () => {
    if (!selectedChallenge) return;
    
    triggerConfirm(
      'Concludi Sfida',
      'Hai terminato di inserire i risultati e vuoi stilare la classifica finale?',
      async () => {
        const challengeCopy = { ...selectedChallenge };
        challengeCopy.status = 'completed';
        
        try {
          const headers = {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          };
          const res = await fetch(`/api/friendly-challenges/${challengeCopy.id}`, {
            method: 'PUT',
            headers,
            body: JSON.stringify({
              status: 'completed',
              shooters: challengeCopy.shooters
            })
          });

          if (res.ok) {
            setSelectedChallenge(challengeCopy);
            navigateToViewState('results', true);
            setResultsRoundFilter('global'); // default to global standings
            triggerToast('Sfida conclusa con successo! Classifica staccata 🏆', 'success');
            loadChallenges();
          } else {
            triggerToast('Errore nel salvare la fine della sfida', 'error');
          }
        } catch (err) {
          console.error(err);
          triggerToast('Errore di rete', 'error');
        }
      }
    );
  };

  // Sort and group standings with support for dynamic filtering
  const getSortedStandings = (roundIdx?: number | 'global') => {
    if (!selectedChallenge) return [];
    
    const filter = roundIdx ?? resultsRoundFilter;
    
    const list = selectedChallenge.shooters.map(s => {
      const effectiveCategory = getEffectiveShooterCategory(s, selectedChallenge.discipline);
      if (filter === 'global') {
        let totalHits = 0;
        let totalShot = 0;
        const h_m = s.hit_misses || [];
        h_m.forEach(round => {
          if (round && Array.isArray(round)) {
            totalHits += round.filter(x => x === 1).length;
            totalShot += round.filter(x => x !== -1).length;
          }
        });
        return {
          ...s,
          category: effectiveCategory,
          totalHits,
          totalShot
        };
      } else {
        const rIdx = Number(filter);
        const round = s.hit_misses ? s.hit_misses[rIdx] : null;
        const hitCount = (round && Array.isArray(round)) ? round.filter(x => x === 1).length : 0;
        const totalShot = (round && Array.isArray(round)) ? round.filter(x => x !== -1).length : 0;
        return {
          ...s,
          category: effectiveCategory,
          totalHits: hitCount,
          totalShot: totalShot
        };
      }
    });

    // Sort descending by hits, then by name
    return list.sort((a, b) => {
      if (b.totalHits !== a.totalHits) return b.totalHits - a.totalHits;
      return a.name.localeCompare(b.name);
    });
  };

  const groupedStandings = (roundIdx?: number | 'global') => {
    const sorted = getSortedStandings(roundIdx);
    if (!useCategoryGrouping) {
      return { 'Classifica Generale': sorted };
    }
    
    // Group by category
    const groups: Record<string, typeof sorted> = {};
    sorted.forEach(s => {
      const cat = formatCategoryDisplay(s.category, 'N/D');
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(s);
    });
    return groups;
  };

  const visibleChallenges = challenges.filter(c => {
    if (user?.role === 'admin') return true;
    if (c.creator_id === user?.id) return true;
    return c.shooters?.some(s => {
      if (s.id === user?.id) return true;
      const sName = s.name.toLowerCase().trim();
      const uFullName1 = `${user?.surname || ''} ${user?.name || ''}`.toLowerCase().trim();
      const uFullName2 = `${user?.name || ''} ${user?.surname || ''}`.toLowerCase().trim();
      return sName === uFullName1 || sName === uFullName2;
    });
  });

  return (
    <div className="space-y-4">
      {/* HEADER BAR */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#ffffff] dark:bg-neutral-900 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <div>
          <h3 className="text-base font-extrabold text-neutral-900 dark:text-[#ffffff] flex items-center gap-2">
            <i className="fas fa-user-friends text-orange-600 dark:text-orange-400"></i>
            Sfide tra Amici
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            Tieni traccia in tempo reale delle sfide con i tuoi amici.
          </p>
        </div>
        {viewState === 'list' && (
          <button
            onClick={() => navigateToViewState('create')}
            className="flex items-center justify-center gap-2 px-4 py-2.5 bg-orange-600 hover:bg-orange-500 text-white font-bold uppercase text-xs tracking-wider rounded-xl shadow-sm active:scale-95 transition"
          >
            <i className="fas fa-plus"></i>
            Crea Sfida
          </button>
        )}
        {viewState !== 'list' && (
          <button
            onClick={() => {
              if (viewState === 'shoot') {
                triggerConfirm(
                  'Abbandona Pedana',
                  'Vuoi tornare alle sfide? I risultati parziali sono salvati nel server.',
                  () => {
                    navigateToViewState('list');
                  }
                );
              } else {
                navigateToViewState('list');
              }
            }}
            className="flex items-center justify-center gap-2 px-3.5 py-2 bg-neutral-100 dark:bg-neutral-950 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 font-bold text-xs rounded-xl transition"
          >
            <i className="fas fa-arrow-left"></i>
            Torna all'elenco
          </button>
        )}
      </div>

      <AnimatePresence mode="wait">
        {/* VIEW 1: CHALLENGES LIST */}
        {viewState === 'list' && (
          <motion.div
            key="list"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="space-y-4"
          >
            {isLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="p-5 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl flex flex-col justify-between space-y-4 min-h-[140px]">
                    <div className="flex items-start justify-between">
                      <div className="space-y-2 w-full">
                        <div className="flex items-center gap-2">
                          <div className="h-4 w-1/2 bg-neutral-200 dark:bg-neutral-800 rounded"></div>
                          <div className="h-4 w-16 bg-neutral-200 dark:bg-neutral-800 rounded-full"></div>
                        </div>
                        <div className="h-3 w-1/3 bg-neutral-100 dark:bg-neutral-800/60 rounded"></div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between border-t border-neutral-200 dark:border-neutral-800 pt-3">
                      <div className="h-3.5 w-24 bg-neutral-200 dark:bg-neutral-800/60 rounded"></div>
                      <div className="h-4 w-10 bg-neutral-200 dark:bg-neutral-800/60 rounded"></div>
                    </div>
                  </div>
                ))}
              </div>
            ) : visibleChallenges.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-10 sm:p-12 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl text-center space-y-4">
                <div className="w-14 h-14 bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center rounded-2xl text-neutral-500 dark:text-neutral-400">
                  <i className="fas fa-bullseye text-2xl"></i>
                </div>
                <div>
                  <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">Nessuna sfida registrata</h4>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-sm mt-1">
                    Crea la tua prima sfida tra amici per iniziare a registrare i piattelli in tempo reale.
                  </p>
                </div>
                <button
                  onClick={() => navigateToViewState('create')}
                  className="px-4 py-2.5 bg-orange-600 hover:bg-orange-500 text-white text-xs uppercase font-bold tracking-wider rounded-xl transition active:scale-95"
                >
                  Nuova sfida in batteria
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {visibleChallenges.map((c) => {
                  const isOngoing = c.status === 'ongoing';
                  const totalShooters = c.shooters?.length || 0;
                  const isCreator = c.creator_id === user.id;

                  // Find highest overall scoreboard hits (Totale generale)
                  const topShooter = c.shooters ? [...c.shooters].sort((x, y) => {
                    const hitsX = x.hit_misses?.reduce((sum, round) => sum + (round?.filter(j => j === 1).length || 0), 0) || 0;
                    const hitsY = y.hit_misses?.reduce((sum, round) => sum + (round?.filter(j => j === 1).length || 0), 0) || 0;
                    return hitsY - hitsX;
                  })[0] : null;

                  const topShooterHits = topShooter ? topShooter.hit_misses?.reduce((sum, round) => sum + (round?.filter(j => j === 1).length || 0), 0) || 0 : 0;

                  return (
                    <div
                      key={c.id}
                      onClick={() => {
                        setSelectedChallenge(c);
                        setUseCategoryGrouping(c.group_by_category || false);
                        setActiveRoundIdx(0);
                        setActiveShooterIdx(0);
                        setActiveTargetIdx(0);
                        setResultsRoundFilter('global');
                        navigateToViewState(isOngoing ? 'shoot' : 'results');
                      }}
                      className="group p-5 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 dark:hover:border-orange-500/40 rounded-2xl cursor-pointer hover:shadow-md transition-all relative flex flex-col justify-between space-y-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-neutral-900 dark:text-[#ffffff] group-hover:text-orange-600 dark:group-hover:text-orange-400 transition line-clamp-1">{c.name}</span>
                            {isOngoing ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-400 px-2 py-0.5 rounded-full border border-orange-200 dark:border-orange-800/50">
                                <span className="w-1.5 h-1.5 rounded-full bg-orange-600 dark:bg-orange-400"></span>
                                In corso
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800/50">
                                <i className="fas fa-check text-[9px]"></i>
                                Conclusa
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5 truncate">
                            <span className="font-semibold text-neutral-700 dark:text-neutral-300">{getDisciplineAcronym(c.discipline)}</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{c.location}</span>
                          </p>
                        </div>
                        {isCreator && (
                          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                            <button
                              onClick={(e) => handleStartEditChallenge(c, e)}
                              className="p-2 text-neutral-400 dark:text-neutral-500 hover:text-orange-600 dark:hover:text-orange-400 transition rounded-lg hover:bg-orange-50 dark:hover:bg-orange-950/30"
                              title="Modifica sfida"
                            >
                              <i className="fas fa-edit text-xs"></i>
                            </button>
                            <button
                              onClick={(e) => handleDeleteChallenge(c.id, e)}
                              className="p-2 text-neutral-400 dark:text-neutral-500 hover:text-red-600 dark:hover:text-red-400 transition rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30"
                              title="Elimina sfida"
                            >
                              <i className="fas fa-trash-alt text-xs"></i>
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="bg-neutral-50 dark:bg-neutral-950/60 rounded-xl p-3 border border-neutral-200/80 dark:border-neutral-800 flex items-center justify-between text-xs tabular-nums">
                        <div className="space-y-0.5">
                          <p className="text-[10px] text-neutral-500 dark:text-neutral-400 uppercase tracking-wider font-bold">Membri batteria</p>
                          <p className="font-bold text-neutral-900 dark:text-neutral-200">{totalShooters} Tiratori</p>
                        </div>
                        {topShooter && (
                          <div className="text-right space-y-0.5 min-w-0">
                            <p className="text-[10px] text-neutral-500 dark:text-neutral-400 uppercase tracking-wider font-bold">
                              {isOngoing ? 'Miglior Punteggio' : 'Vincitore'}
                            </p>
                            <p className="font-bold text-orange-600 dark:text-orange-400 truncate max-w-[160px] sm:max-w-[200px]">
                              {topShooter.name} ({topShooterHits})
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 tabular-nums">
                        <span>{new Date(c.created_at).toLocaleDateString('it-IT')}</span>
                        <div className="flex items-center gap-1.5 text-orange-600 dark:text-orange-400 font-bold">
                          <span>{isOngoing ? 'Entra in pedana' : 'Vedi Classifica'}</span>
                          <i className="fas fa-arrow-right text-[10px]"></i>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}

        {/* VIEW 2: CREATE CHALLENGE */}
        {viewState === 'create' && (
          <motion.div
            key="create"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 shadow-sm relative"
          >
            <div className="border-b border-neutral-200 dark:border-neutral-800 pb-4 mb-5">
              <h4 className="text-sm font-extrabold text-neutral-900 dark:text-[#ffffff] uppercase tracking-wider">
                {editingChallengeId ? 'Modifica Batteria Sfida' : 'Nuova Batteria Sfida'}
              </h4>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                {editingChallengeId ? 'Aggiorna i dettagli e i tiratori presenti in pedana.' : 'Compila i dati e aggiungi i tiratori presenti in pedana.'}
              </p>
            </div>

            <form onSubmit={handleCreateChallenge} className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Nome Sfida */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Nome Sfida *</label>
                  <input
                    type="text"
                    required
                    value={challengeName}
                    onChange={(e) => setChallengeName(e.target.value)}
                    placeholder="Es: Sfida del Sabato, Trofeo del Prosciuttino, ..."
                    className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:border-orange-500 outline-none transition-all"
                  />
                </div>

                {/* Disciplina */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Disciplina</label>
                  <select
                    value={discipline}
                    onChange={(e) => setDiscipline(e.target.value)}
                    className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all"
                  >
                    {DISCIPLINES.map(d => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                {/* Campo/TAV */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Campo da Tiro (TAV)</label>
                  <SocietySearch
                    value={location}
                    onChange={(val) => setLocation(val)}
                    societies={societies || []}
                    placeholder="Cerca o inserisci una Società TAV..."
                    className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-500 outline-none transition-all"
                  />
                </div>

                {/* Raggruppa per Categoria */}
                <div className="flex items-center justify-between p-4 bg-neutral-50 dark:bg-neutral-950/60 rounded-2xl border border-neutral-200 dark:border-neutral-800 mt-1">
                  <div className="space-y-0.5 pr-3">
                    <p className="text-xs font-bold text-neutral-900 dark:text-neutral-200">Raggruppa per Categoria</p>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Organizza i podi e la finale in base alla categoria.</p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={groupByCategory}
                      onChange={(e) => setGroupByCategory(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-neutral-300 dark:bg-neutral-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-600"></div>
                  </label>
                </div>
              </div>

              {/* SEZIONE TIRATORI */}
              <div className="border-t border-neutral-200 dark:border-neutral-800 pt-5 space-y-4">
                <div>
                  <h5 className="text-xs font-extrabold text-neutral-900 dark:text-[#ffffff] uppercase tracking-wider">Tiratori in Batteria</h5>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">Inserisci i tesserati dell'app o aggiungi nomi a mano libera.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Ricerca Tesserati Registrati */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Cerca Tesserati Registrati</label>
                    <ShooterSearch
                      value={searchShootersValue}
                      onChange={handleShooterSelectChange}
                      shooters={shootersList}
                      multiple={true}
                      placeholder="Cerca amici registrati..."
                    />
                  </div>

                  {/* manual shooter manual addition */}
                  <div className="bg-neutral-50 dark:bg-neutral-950/60 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-3">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 block">Aggiungi Terzo a Mano Libera</label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={manualShooterName}
                        onChange={(e) => setManualShooterName(e.target.value)}
                        placeholder="Cognome Nome..."
                        className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3 py-2 text-xs text-neutral-900 dark:text-[#ffffff] outline-none focus:border-orange-500"
                      />
                      <select
                        value={manualShooterCategory}
                        onChange={(e) => setManualShooterCategory(e.target.value)}
                        className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-2.5 py-2 text-xs text-neutral-800 dark:text-neutral-200 outline-none focus:border-orange-500"
                      >
                        {CATEGORIES.map(cat => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddManualShooter}
                      className="w-full py-2 bg-[#ffffff] dark:bg-neutral-900 hover:bg-orange-50 dark:hover:bg-orange-950/30 text-orange-600 dark:text-orange-400 text-[11px] uppercase font-bold tracking-wider border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 rounded-xl transition"
                    >
                      <i className="fas fa-plus mr-1.5"></i> Aggiungi Tiratore Esterno
                    </button>
                  </div>
                </div>

                {/* Lista tiratori aggiunti */}
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 tabular-nums">Lista di Partenza ({selectedShooters.length})</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                    {selectedShooters.map((s, idx) => (
                      <div
                        key={idx}
                        className={`flex items-center justify-between p-3 rounded-xl border ${s.id === user.id ? 'bg-orange-50 dark:bg-orange-950/25 border-orange-200 dark:border-orange-800/50' : 'bg-neutral-50 dark:bg-neutral-950/60 border-neutral-200 dark:border-neutral-800'} text-xs font-bold`}
                      >
                        <div className="space-y-0.5 min-w-0">
                          <p className="text-neutral-900 dark:text-[#ffffff] font-bold truncate">{idx + 1}. {s.name}</p>
                          <p className="text-[10px] text-neutral-500 dark:text-neutral-400 uppercase font-semibold truncate">{getEffectiveShooterCategory(s, discipline)}</p>
                        </div>
                        {s.id !== user.id && (
                          <button
                            type="button"
                            onClick={() => handleRemoveShooter(idx)}
                            className="p-1.5 hover:bg-red-50 dark:hover:bg-red-950/30 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg transition shrink-0"
                          >
                            <i className="fas fa-times"></i>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Bottoni submit */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-neutral-200 dark:border-neutral-800">
                <button
                  type="button"
                  onClick={handleCancelEditOrCreate}
                  className="px-4 py-2.5 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl font-bold text-xs transition"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-2 px-5 py-2.5 bg-orange-600 hover:bg-orange-500 text-white text-xs uppercase font-bold tracking-wider rounded-xl transition shadow-sm active:scale-95"
                >
                  <i className={`fas ${editingChallengeId ? 'fa-save' : 'fa-play'} text-[11px]`}></i>
                  {editingChallengeId ? 'Salva Modifiche' : 'Inizia Sfida'}
                </button>
              </div>
            </form>
          </motion.div>
        )}

        {/* VIEW 3: LIVE SHOOTING SCORES */}
        {viewState === 'shoot' && selectedChallenge && (
          <motion.div
            key="shoot"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            className="space-y-4"
          >
            {/* Header sfida attiva */}
            <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase text-orange-600 dark:text-orange-400 tracking-wider flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-orange-600 dark:bg-orange-400"></span>
                  Gara Attiva in Pedana
                </p>
                <h4 className="text-base font-extrabold text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight mt-0.5">{selectedChallenge.name}</h4>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 flex items-center gap-1.5">
                  <span className="font-semibold text-neutral-700 dark:text-neutral-300">{getDisciplineAcronym(selectedChallenge.discipline)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedChallenge.location}</span>
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={async () => {
                    setIsSavingChallenge(true);
                    try {
                      await handleUpdateChallengeOnServer(selectedChallenge);
                      triggerToast('Serie salvata con successo sul server! 💾', 'success');
                    } catch {
                      triggerToast('Errore nel salvataggio dei dati', 'error');
                    } finally {
                      setIsSavingChallenge(false);
                    }
                  }}
                  disabled={isSavingChallenge}
                  className="w-full sm:w-auto px-4 py-2.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700 text-neutral-800 dark:text-neutral-100 font-bold uppercase text-[11px] tracking-wider rounded-xl transition flex items-center justify-center gap-1.5"
                >
                  {isSavingChallenge ? (
                    <i className="fas fa-spinner fa-spin text-orange-600 dark:text-orange-400"></i>
                  ) : (
                    <i className="fas fa-save text-orange-600 dark:text-orange-400"></i>
                  )}
                  {isSavingChallenge ? 'Salvataggio...' : 'Salva Serie'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsProvisionalStanding(true);
                    setResultsRoundFilter('global');
                    navigateToViewState('results');
                  }}
                  className="w-full sm:w-auto px-4 py-2.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700 text-neutral-800 dark:text-neutral-100 font-bold uppercase text-[11px] tracking-wider rounded-xl transition flex items-center justify-center gap-1.5"
                >
                  <i className="fas fa-chart-bar text-orange-600 dark:text-orange-400"></i> Classifica Provvisoria
                </button>
                <button
                  type="button"
                  onClick={handleFinishChallenge}
                  className="w-full sm:w-auto px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold uppercase text-[11px] tracking-wider rounded-xl transition shadow-sm flex items-center justify-center gap-1.5"
                >
                  <i className="fas fa-check"></i> Termina &amp; Classifica
                </button>
              </div>
            </div>

            {/* Series selector tabs */}
            <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
              <div className="flex flex-wrap gap-2 items-center">
                <span className="text-[11px] font-bold uppercase text-neutral-500 dark:text-neutral-400 tracking-wider mr-1">Seleziona Serie:</span>
                {selectedChallenge.shooters[0]?.hit_misses.map((_, rIdx) => (
                  <button
                    key={rIdx}
                    onClick={() => {
                      setActiveRoundIdx(rIdx);
                      setActiveTargetIdx(0);
                    }}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition border tabular-nums ${activeRoundIdx === rIdx ? 'bg-orange-600 border-orange-600 text-white shadow-sm' : 'bg-neutral-100 dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
                  >
                    Serie {rIdx + 1}
                  </button>
                ))}
              </div>
              <button
                onClick={handleAddNewRound}
                className="w-full sm:w-auto px-4 py-2.5 bg-neutral-50 dark:bg-neutral-950 hover:bg-orange-50 dark:hover:bg-orange-950/20 border border-dashed border-neutral-300 dark:border-neutral-700 text-orange-600 dark:text-orange-400 font-bold text-xs uppercase tracking-wider rounded-xl transition flex items-center justify-center gap-1.5"
              >
                <i className="fas fa-plus"></i> Inserisci Nuova Serie
              </button>
            </div>

            {/* SELECTION OF ACTIVE SHOOTER IN THE SQUAD BATTERY */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
              
              {/* BATTERY ROSTER */}
              <div className="lg:col-span-1 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 space-y-3">
                <h5 className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider border-b border-neutral-200 dark:border-neutral-800 pb-2">Lista tiratori in pedana</h5>
                <div className="space-y-2 max-h-[360px] overflow-y-auto custom-scrollbar">
                  {selectedChallenge.shooters.map((s, idx) => {
                    const isActive = idx === activeShooterIdx;
                    const hits = s.hit_misses[activeRoundIdx]?.filter(x => x === 1).length || 0;
                    const totalShot = s.hit_misses[activeRoundIdx]?.filter(x => x !== -1).length || 0;

                    return (
                      <button
                        key={idx}
                        onClick={() => {
                          setActiveShooterIdx(idx);
                          // Select the first un-shot target slot
                          const unshot = s.hit_misses[activeRoundIdx]?.findIndex(x => x === -1);
                          setActiveTargetIdx(unshot !== -1 ? unshot : 0);
                        }}
                        className={`w-full text-left p-3 rounded-xl border flex items-center justify-between transition-all ${isActive ? 'bg-orange-50 dark:bg-orange-950/25 border-orange-500 text-neutral-900 dark:text-[#ffffff] font-bold shadow-sm' : 'bg-neutral-50 dark:bg-neutral-950/60 border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 text-neutral-700 dark:text-neutral-300 font-semibold'}`}
                      >
                        <div className="space-y-0.5 min-w-0 pr-2">
                          <p className={`text-xs truncate ${isActive ? 'text-neutral-900 dark:text-[#ffffff] font-extrabold' : 'text-neutral-800 dark:text-neutral-200'}`}>
                            {idx + 1}. {s.name}
                          </p>
                          <p className="text-[10px] text-neutral-500 dark:text-neutral-400 uppercase font-semibold truncate">{getEffectiveShooterCategory(s, selectedChallenge.discipline)}</p>
                        </div>
                        <div className="text-right space-y-0.5 shrink-0 tabular-nums">
                          <p className="text-sm font-extrabold text-orange-600 dark:text-orange-400">{hits} <span className="text-[10px] text-neutral-500 dark:text-neutral-400 font-semibold">/ 25</span></p>
                          <p className="text-[10px] text-neutral-500 dark:text-neutral-400 font-semibold">{totalShot} spari</p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* INLINE ADD SHOOTER PANEL */}
                <div className="border-t border-neutral-200 dark:border-neutral-800 pt-3 mt-2">
                  {!isAddingShooterInline ? (
                    <button
                      type="button"
                      onClick={() => setIsAddingShooterInline(true)}
                      className="w-full py-2.5 bg-neutral-50 dark:bg-neutral-950 hover:bg-orange-50 dark:hover:bg-orange-950/20 text-orange-600 dark:text-orange-400 text-[11px] font-bold uppercase tracking-wider border border-dashed border-neutral-300 dark:border-neutral-700 rounded-xl transition flex items-center justify-center gap-1.5"
                    >
                      <i className="fas fa-user-plus text-xs"></i> Aggiungi Tiratore
                    </button>
                  ) : (
                    <div className="space-y-3 bg-neutral-50 dark:bg-neutral-950/60 p-3.5 rounded-2xl border border-neutral-200 dark:border-neutral-800">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase text-neutral-600 dark:text-neutral-400">Nuovo Tiratore in Pedana</span>
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddingShooterInline(false);
                            setInlineSearchValue([]);
                            setInlineManualName('');
                          }}
                          className="p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] transition"
                        >
                          <i className="fas fa-times text-xs"></i>
                        </button>
                      </div>

                      {/* Dropdown search */}
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Cerca Tesserato</label>
                        <ShooterSearch
                          value={inlineSearchValue}
                          onChange={(val) => {
                            setInlineSearchValue(val);
                            if (val && val.length > 0) {
                              setInlineManualName('');
                            }
                          }}
                          shooters={shootersList}
                          multiple={false}
                          placeholder="Seleziona un tesserato..."
                        />
                      </div>

                      <div className="text-center text-neutral-400 dark:text-neutral-500 text-[10px] font-bold">-- OPPURE INSERISCI A MANO --</div>

                      {/* Manual entries */}
                      <div className="space-y-2">
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Cognome Nome</label>
                          <input
                            type="text"
                            value={inlineManualName}
                            onChange={(e) => {
                              setInlineManualName(e.target.value);
                              if (e.target.value) {
                                setInlineSearchValue([]);
                              }
                            }}
                            placeholder="Cognome Nome..."
                            className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-2.5 py-2 text-xs text-neutral-900 dark:text-[#ffffff] outline-none focus:border-orange-500"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Categoria</label>
                          <select
                            value={inlineManualCategory}
                            onChange={(e) => setInlineManualCategory(e.target.value)}
                            className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl px-2.5 py-2 text-xs text-neutral-800 dark:text-neutral-200 outline-none focus:border-orange-500"
                          >
                            {CATEGORIES.map(cat => (
                              <option key={cat} value={cat}>{cat}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleAddShooterInline}
                        className="w-full py-2.5 bg-orange-600 hover:bg-orange-500 text-white text-[11px] uppercase font-bold tracking-wider rounded-xl transition shadow-sm"
                      >
                        Conferma Aggiunta
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* CURRENT ACTIVE SHOOTER CONTROLLER PANEL */}
              <div className="lg:col-span-2 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-6">
                
                {/* Active Info */}
                <div className="flex justify-between items-start border-b border-neutral-200 dark:border-neutral-800 pb-4 gap-3">
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">Tiratore Attivo</span>
                    <h5 className="text-base font-extrabold text-neutral-900 dark:text-[#ffffff] uppercase truncate">{selectedChallenge.shooters[activeShooterIdx].name}</h5>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 font-semibold uppercase mt-0.5">
                      Categoria: <span className="text-orange-600 dark:text-orange-400 font-bold">{getEffectiveShooterCategory(selectedChallenge.shooters[activeShooterIdx], selectedChallenge.discipline)}</span>
                    </p>
                  </div>
                  <div className="text-center bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 px-3 py-1.5 rounded-xl flex flex-col items-center justify-center shrink-0">
                    <span className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase block mb-0.5">Punteggio</span>
                    {(() => {
                      const currentScore = selectedChallenge.shooters[activeShooterIdx].hit_misses[activeRoundIdx]?.filter(x => x === 1).length || 0;
                      return (
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={manualInputVal !== null ? manualInputVal : currentScore}
                          onFocus={() => {
                            if (currentScore === 0) {
                              setManualInputVal('');
                            } else {
                              setManualInputVal(currentScore.toString());
                            }
                          }}
                          onChange={(e) => {
                            const valStr = e.target.value.replace(/[^0-9]/g, '');
                            setManualInputVal(valStr);
                            
                            if (valStr !== '') {
                              const valNum = parseInt(valStr, 10);
                              if (valNum >= 0 && valNum <= 25) {
                                handleManualScoreInput(activeShooterIdx, valNum);
                              }
                            } else {
                              handleManualScoreInput(activeShooterIdx, 0);
                            }
                          }}
                          onBlur={() => {
                            setManualInputVal(null);
                          }}
                          onClick={(e) => {
                            (e.target as HTMLInputElement).select();
                          }}
                          className="w-16 text-center bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg text-lg font-extrabold text-orange-600 dark:text-orange-400 tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                        />
                      );
                    })()}
                  </div>
                </div>

                {/* VISUAL ROUND MATRIX OF 25 TARGETS */}
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] font-bold uppercase text-neutral-500 dark:text-neutral-400 tracking-wider tabular-nums">Tabellone Piattelli ({activeRoundIdx + 1}° Serie)</p>
                    <p className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">Tocca un piattello per modificarlo</p>
                  </div>
                  
                  {/* Partitioned grid by disciplines layout */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {(() => {
                      const layoutInfo = getFriendlySeriesLayout(selectedChallenge.discipline);
                      let currentOffset = 0;
                      const targetGroupsList = layoutInfo.groups.map((size, groupIdx) => {
                        const groupTargets = Array.from({ length: size }).map((_, localIdx) => {
                          const globalIdx = currentOffset + localIdx;
                          return globalIdx;
                        }).filter(gIdx => gIdx < 25);
                        currentOffset += size;
                        return {
                          label: `${layoutInfo.name} ${groupIdx + 1}`,
                          targets: groupTargets
                        };
                      });

                      return targetGroupsList.map((group, groupIdx) => (
                        <div key={groupIdx} className="bg-neutral-50 dark:bg-neutral-950/60 p-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 space-y-2">
                          <p className="text-[10px] font-bold uppercase text-orange-600 dark:text-orange-400 tracking-wider">
                            {group.label}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {group.targets.map((idx) => {
                              const state = selectedChallenge.shooters[activeShooterIdx].hit_misses[activeRoundIdx]?.[idx] ?? -1;
                              const isTargetActive = idx === activeTargetIdx;

                              let bgClass = 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400';
                              if (state === 1) bgClass = 'bg-emerald-600 border-emerald-600 text-white shadow-sm';
                              if (state === 0) bgClass = 'bg-red-600 border-red-600 text-white shadow-sm';

                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => {
                                    setActiveTargetIdx(idx);
                                    handleToggleTargetSlot(activeShooterIdx, idx);
                                  }}
                                  className={`w-9 h-9 sm:w-10 sm:h-10 border rounded-xl flex flex-col items-center justify-center text-[11px] font-extrabold tabular-nums transition relative ${bgClass} ${isTargetActive ? 'ring-2 ring-orange-500 scale-105' : ''}`}
                                >
                                  <span>{idx + 1}</span>
                                  <span className="text-[7px] tracking-tight opacity-90 block leading-none">
                                    {state === 1 ? 'COLP' : state === 0 ? 'ZERO' : '-'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                </div>

                {/* ENTRY CONTROL BUTTONS */}
                <div className="space-y-3">
                  <p className="text-[11px] font-bold uppercase text-neutral-500 dark:text-neutral-400 tracking-wider text-center">Registra Piattello Istantaneo</p>
                  
                  <div className="grid grid-cols-2 gap-3 sm:gap-4">
                    {/* HIT BUTTON */}
                    <button
                      onClick={() => handleTargetShot(true)}
                      className="py-4 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-bold uppercase text-xs tracking-wider rounded-2xl transition shadow-sm flex flex-col items-center justify-center space-y-1"
                    >
                      <i className="fas fa-check-circle text-lg"></i>
                      <span>Colpito</span>
                    </button>

                    {/* MISS BUTTON */}
                    <button
                      onClick={() => handleTargetShot(false)}
                      className="py-4 bg-red-600 hover:bg-red-500 active:scale-95 text-white font-bold uppercase text-xs tracking-wider rounded-2xl transition shadow-sm flex flex-col items-center justify-center space-y-1"
                    >
                      <i className="fas fa-times-circle text-lg"></i>
                      <span>Zero</span>
                    </button>
                  </div>
                </div>

                {/* CYCLING BTNS */}
                <div className="flex items-center justify-between border-t border-neutral-200 dark:border-neutral-800 pt-4 text-xs font-bold gap-2">
                  <button
                    onClick={() => {
                      const totalShooters = selectedChallenge.shooters.length;
                      const nextIdx = (activeShooterIdx - 1 + totalShooters) % totalShooters;
                      setActiveShooterIdx(nextIdx);
                      
                      const targetShooter = selectedChallenge.shooters[nextIdx];
                      const unshotIdx = targetShooter.hit_misses[activeRoundIdx]?.findIndex(x => x === -1);
                      const firstUnshot = unshotIdx !== undefined && unshotIdx !== -1 ? unshotIdx : 0;
                      setActiveTargetIdx(firstUnshot);
                    }}
                    className="flex items-center gap-1.5 px-4 py-2.5 bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-xl transition text-neutral-700 dark:text-neutral-200"
                  >
                    <i className="fas fa-chevron-left text-[10px]"></i>
                    Precedente
                  </button>

                  <button
                    onClick={() => {
                      const totalShooters = selectedChallenge.shooters.length;
                      const nextIdx = (activeShooterIdx + 1) % totalShooters;
                      setActiveShooterIdx(nextIdx);
                      
                      const targetShooter = selectedChallenge.shooters[nextIdx];
                      const unshotIdx = targetShooter.hit_misses[activeRoundIdx]?.findIndex(x => x === -1);
                      const firstUnshot = unshotIdx !== undefined && unshotIdx !== -1 ? unshotIdx : 0;
                      setActiveTargetIdx(firstUnshot);
                    }}
                    className="flex items-center gap-1.5 px-4 py-2.5 bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-xl transition text-neutral-700 dark:text-neutral-200"
                  >
                    Prossimo
                    <i className="fas fa-chevron-right text-[10px]"></i>
                  </button>
                </div>
              </div>

            </div>
          </motion.div>
        )}

        {/* VIEW 4: RESULTS / STANDING PODIUM */}
        {viewState === 'results' && selectedChallenge && (
          <motion.div
            key="results"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            className="space-y-4"
          >
            {/* Header / Info bar */}
            <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="space-y-1">
                {isProvisionalStanding ? (
                  <span className="inline-flex items-center gap-1.5 text-[10px] uppercase font-bold tracking-wider text-orange-700 dark:text-orange-400 px-2.5 py-0.5 bg-orange-50 dark:bg-orange-950/40 rounded-full border border-orange-200 dark:border-orange-800/50">
                    <span className="w-1.5 h-1.5 rounded-full bg-orange-600 dark:bg-orange-400"></span>
                    Classifica Provvisoria
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[10px] uppercase font-bold tracking-wider text-emerald-700 dark:text-emerald-400 px-2.5 py-0.5 bg-emerald-50 dark:bg-emerald-950/40 rounded-full border border-emerald-200 dark:border-emerald-800/50">
                    <i className="fas fa-trophy text-[9px]"></i>
                    Partita Conclusa
                  </span>
                )}
                <h4 className="text-base font-extrabold text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight pt-0.5">{selectedChallenge.name}</h4>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 flex flex-wrap items-center gap-2 tabular-nums">
                  <span className="font-semibold text-neutral-700 dark:text-neutral-300">{getDisciplineAcronym(selectedChallenge.discipline)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedChallenge.location}</span>
                  <span aria-hidden="true">·</span>
                  <span>{new Date(selectedChallenge.created_at).toLocaleDateString('it-IT')}</span>
                </p>
              </div>
              
              {isProvisionalStanding ? (
                <button
                  onClick={() => {
                    setIsProvisionalStanding(false);
                    navigateToViewState('shoot');
                  }}
                  className="px-4 py-2.5 bg-orange-600 hover:bg-orange-500 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition flex items-center gap-1.5 shadow-sm"
                >
                  <i className="fas fa-arrow-left"></i> Torna alla Pedana
                </button>
              ) : (
                <button
                  onClick={() => {
                    triggerConfirm(
                      'Riapri Sfida',
                      'Sei sicuro di voler riaprire questa sfida per correggere dei punteggi?',
                      () => {
                        const copy = { ...selectedChallenge, status: 'ongoing' as const };
                        setSelectedChallenge(copy);
                        navigateToViewState('shoot');
                        handleUpdateChallengeOnServer(copy);
                      }
                    );
                  }}
                  className="px-4 py-2.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-orange-600 dark:text-orange-400 border border-neutral-200 dark:border-neutral-700 rounded-xl text-xs font-bold uppercase tracking-wider transition flex items-center gap-1.5"
                >
                  <i className="fas fa-redo text-[11px]"></i> Riapri Sfida
                </button>
              )}
            </div>

            {/* STANDINGS CARD */}
            <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-6">
              
              {/* Filter and toggle options */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Filter round results selection */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-neutral-50 dark:bg-neutral-950/60 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800">
                  <span className="text-[11px] font-bold uppercase text-neutral-500 dark:text-neutral-400 tracking-wider">Visualizza:</span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => setResultsRoundFilter('global')}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold uppercase tracking-wider transition border ${resultsRoundFilter === 'global' ? 'bg-orange-600 border-orange-600 text-white shadow-sm' : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
                    >
                      Totale Generale
                    </button>
                    {selectedChallenge.shooters[0]?.hit_misses.map((_, rIdx) => (
                      <button
                        key={rIdx}
                        onClick={() => setResultsRoundFilter(rIdx)}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold uppercase tracking-wider transition border tabular-nums ${resultsRoundFilter === rIdx ? 'bg-orange-600 border-orange-600 text-white shadow-sm' : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
                      >
                        Serie {rIdx + 1}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Grouping Toggle */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-neutral-50 dark:bg-neutral-950/60 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800">
                  <span className="text-[11px] font-bold uppercase text-neutral-500 dark:text-neutral-400 tracking-wider">Classifica:</span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setUseCategoryGrouping(false)}
                      className={`px-3.5 py-1.5 rounded-xl text-[11px] font-bold uppercase tracking-wider transition border ${!useCategoryGrouping ? 'bg-orange-600 border-orange-600 text-white shadow-sm' : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
                    >
                      Generale
                    </button>
                    <button
                      onClick={() => setUseCategoryGrouping(true)}
                      className={`px-3.5 py-1.5 rounded-xl text-[11px] font-bold uppercase tracking-wider transition border ${useCategoryGrouping ? 'bg-orange-600 border-orange-600 text-white shadow-sm' : 'bg-[#ffffff] dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
                    >
                      Per Categoria
                    </button>
                  </div>
                </div>
              </div>

              {/* Podium graphic for generic classification */}
              {!useCategoryGrouping && (
                <div className="flex flex-row justify-center items-end gap-2 sm:gap-5 py-6 sm:py-8 border-b border-neutral-200 dark:border-neutral-800 tabular-nums">
                  
                  {/* 2nd Place */}
                  {getSortedStandings()[1] && (
                    <div className="flex flex-col items-center order-1">
                      <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full border-2 border-neutral-400 dark:border-neutral-500 bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center font-extrabold text-sm sm:text-lg shadow-sm">
                        🥈
                      </div>
                      <p className="mt-2 text-[11px] sm:text-xs font-extrabold text-neutral-900 dark:text-[#ffffff] text-center truncate max-w-[85px] sm:max-w-[130px]">{getSortedStandings()[1].name}</p>
                      <p className="text-[10px] sm:text-xs font-bold text-orange-600 dark:text-orange-400">{getSortedStandings()[1].totalHits} pt</p>
                      <div className="w-20 sm:w-24 h-20 sm:h-24 bg-neutral-100 dark:bg-neutral-800/80 mt-2 rounded-t-xl border border-neutral-300 dark:border-neutral-700 flex items-center justify-center">
                        <span className="text-neutral-700 dark:text-neutral-200 font-extrabold text-xs sm:text-sm">2°</span>
                      </div>
                    </div>
                  )}

                  {/* 1st Place */}
                  {getSortedStandings()[0] && (
                    <div className="flex flex-col items-center order-2">
                      <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full border-2 border-amber-500 bg-amber-50 dark:bg-amber-950/50 flex items-center justify-center text-amber-600 dark:text-amber-400 font-extrabold text-lg sm:text-2xl shadow-sm">
                        🥇
                      </div>
                      <p className="mt-2 text-xs sm:text-sm font-extrabold text-neutral-900 dark:text-[#ffffff] text-center truncate max-w-[100px] sm:max-w-[150px]">{getSortedStandings()[0].name}</p>
                      <p className="text-xs font-extrabold text-orange-600 dark:text-orange-400">{getSortedStandings()[0].totalHits} pt</p>
                      <div className="w-24 sm:w-28 h-28 sm:h-32 bg-amber-50 dark:bg-amber-950/35 border border-amber-400 dark:border-amber-600/50 mt-2 rounded-t-xl flex items-center justify-center">
                        <span className="text-amber-700 dark:text-amber-400 font-extrabold text-xs sm:text-sm">1° Vincitore</span>
                      </div>
                    </div>
                  )}

                  {/* 3rd Place */}
                  {getSortedStandings()[2] && (
                    <div className="flex flex-col items-center order-3">
                      <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-full border-2 border-orange-400 dark:border-orange-700 bg-orange-50 dark:bg-orange-950/40 flex items-center justify-center font-extrabold text-xs sm:text-base shadow-sm">
                        🥉
                      </div>
                      <p className="mt-2 text-[11px] sm:text-xs font-extrabold text-neutral-900 dark:text-[#ffffff] text-center truncate max-w-[80px] sm:max-w-[120px]">{getSortedStandings()[2].name}</p>
                      <p className="text-[10px] sm:text-xs font-bold text-orange-600 dark:text-orange-400">{getSortedStandings()[2].totalHits} pt</p>
                      <div className="w-20 sm:w-24 h-14 sm:h-18 bg-orange-50 dark:bg-orange-950/25 mt-2 rounded-t-xl border border-orange-300 dark:border-orange-800/50 flex items-center justify-center">
                        <span className="text-orange-700 dark:text-orange-400 font-extrabold text-xs">3°</span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* DETAILED GROUP TABLE LISTINGS */}
              <div className="space-y-6">
                {Object.entries(groupedStandings()).map(([groupName, list]) => (
                  <div key={groupName} className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h5 className="text-xs font-extrabold text-neutral-900 dark:text-[#ffffff] uppercase tracking-wider">{groupName}</h5>
                      <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 tabular-nums">{list.length} Tiratori</span>
                    </div>

                    <div className="bg-neutral-50 dark:bg-neutral-950/50 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-x-auto">
                      <div className="min-w-[520px]">
                        <div className="grid grid-cols-12 bg-neutral-100 dark:bg-neutral-900 px-3.5 py-2.5 text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800">
                          <div className="col-span-1 text-center">Pos</div>
                          <div className="col-span-4">Tiratore</div>
                          <div className="col-span-2">Categoria</div>
                          <div className="col-span-3 text-center">Punteggio</div>
                          <div className="col-span-2 text-right">Percentuale</div>
                        </div>

                        <div className="divide-y divide-neutral-200 dark:divide-neutral-800 tabular-nums">
                          {list.map((s, idx) => {
                            const percentage = s.totalShot > 0 ? ((s.totalHits / s.totalShot) * 100).toFixed(0) : '0';
                            return (
                              <div key={idx} className="grid grid-cols-12 items-center px-3.5 py-3 text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                                <div className="col-span-1 text-center">
                                  {idx === 0 ? (
                                    <span className="text-base">🥇</span>
                                  ) : idx === 1 ? (
                                    <span className="text-base">🥈</span>
                                  ) : idx === 2 ? (
                                    <span className="text-base">🥉</span>
                                  ) : (
                                    <span className="text-neutral-500 dark:text-neutral-400 font-bold">{idx + 1}°</span>
                                  )}
                                </div>
                                <div className="col-span-4 pr-2">
                                  <p className="text-neutral-900 dark:text-[#ffffff] font-bold truncate">{s.name}</p>
                                </div>
                                <div className="col-span-2 pr-2">
                                  <span className="inline-block text-[10px] text-neutral-600 dark:text-neutral-300 font-bold uppercase tracking-wider bg-[#ffffff] dark:bg-neutral-900 px-2 py-0.5 rounded-md border border-neutral-200 dark:border-neutral-800 truncate max-w-full">
                                    {s.category}
                                  </span>
                                </div>
                                <div className="col-span-3 text-center">
                                  <span className="text-sm font-extrabold text-orange-600 dark:text-orange-400">{s.totalHits}</span>
                                  <span className="text-neutral-500 dark:text-neutral-400"> / {s.totalShot}</span>
                                </div>
                                <div className="col-span-2 text-right font-bold text-neutral-600 dark:text-neutral-400">
                                  {percentage}%
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default FriendlyChallenges;
