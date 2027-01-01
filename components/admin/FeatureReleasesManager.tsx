import React, { useState, useEffect, useMemo } from 'react';
import {
  APP_SECTIONS,
  AppSectionDefinition,
  SectionKey,
  SectionReleaseConfig,
  SectionReleasesMap,
  getSectionConfig,
} from '../../lib/sectionAccess';
import { useAdmin } from '../../contexts/AdminContext';
import { useUI } from '../../contexts/UIContext';

interface FeatureReleasesManagerProps {
  token: string;
  appSettings: any;
  onSettingsUpdate?: () => void;
}

export const FeatureReleasesManager: React.FC<FeatureReleasesManagerProps> = ({
  token,
  appSettings,
  onSettingsUpdate,
}) => {
  const { allUsers, fetchAllUsers, societies, fetchSocieties } = useAdmin();
  const { triggerToast } = useUI();

  const buildInitialMap = (settings: any): Record<SectionKey, SectionReleaseConfig> => {
    const map = {} as Record<SectionKey, SectionReleaseConfig>;
    for (const sec of APP_SECTIONS) {
      map[sec.key] = getSectionConfig(settings, sec.key);
    }
    return map;
  };

  const [draftMap, setDraftMap] = useState<Record<SectionKey, SectionReleaseConfig>>(() =>
    buildInitialMap(appSettings)
  );
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [groupFilter, setGroupFilter] = useState<'all' | 'tiratori' | 'gare' | 'societa'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedKey, setExpandedKey] = useState<SectionKey | null>(null);

  // Search filters inside expanded editor
  const [shooterQueryMap, setShooterQueryMap] = useState<Record<string, string>>({});
  const [societyQueryMap, setSocietyQueryMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!hasUnsavedChanges) {
      setDraftMap(buildInitialMap(appSettings));
    }
  }, [appSettings, hasUnsavedChanges]);

  useEffect(() => {
    if (!allUsers || allUsers.length === 0) {
      fetchAllUsers();
    }
    if (!societies || societies.length === 0) {
      fetchSocieties(undefined, true);
    }
  }, [allUsers?.length, societies?.length, fetchAllUsers, fetchSocieties]);

  const shootersList = useMemo(() => {
    return (allUsers || []).filter((u: any) => u.role !== 'admin');
  }, [allUsers]);

  const sortedSocieties = useMemo(() => {
    return [...(societies || [])].sort((a: any, b: any) =>
      String(a.name || '').localeCompare(String(b.name || ''))
    );
  }, [societies]);

  const updateSection = (
    key: SectionKey,
    updater: (prev: SectionReleaseConfig) => SectionReleaseConfig
  ) => {
    setDraftMap((prev) => ({
      ...prev,
      [key]: updater(prev[key]),
    }));
    setHasUnsavedChanges(true);
  };

  const handleSave = async () => {
    if (!token) return;
    setIsSaving(true);
    try {
      const payload: SectionReleasesMap = { ...draftMap };
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ key: 'section_releases', value: payload }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Errore durante il salvataggio');
      }
      setHasUnsavedChanges(false);
      onSettingsUpdate?.();
      triggerToast('Regole di rilascio sezioni salvate con successo', 'success');
    } catch (err: any) {
      triggerToast(err.message || 'Errore durante il salvataggio', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    setDraftMap(buildInitialMap(appSettings));
    setHasUnsavedChanges(false);
  };

  const stats = useMemo(() => {
    let total = APP_SECTIONS.length;
    let allPublic = 0;
    let selective = 0;
    let adminOnly = 0;

    for (const sec of APP_SECTIONS) {
      const cfg = draftMap[sec.key];
      const isGlobalOnly = !sec.supportsTiratori && !sec.supportsSocieta;
      if (isGlobalOnly) {
        if (cfg?.globalEnabled) allPublic++;
        else adminOnly++;
        continue;
      }
      if (!cfg || !cfg.globalEnabled || (!cfg.tiratori.enabled && !cfg.societa.enabled)) {
        adminOnly++;
        continue;
      }
      const tirAll = !sec.supportsTiratori || (cfg.tiratori.enabled && cfg.tiratori.mode === 'all');
      const socAll = !sec.supportsSocieta || (cfg.societa.enabled && cfg.societa.mode === 'all');
      if (tirAll && socAll) {
        allPublic++;
      } else {
        selective++;
      }
    }

    return { total, allPublic, selective, adminOnly };
  }, [draftMap]);

  const filteredSections = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return APP_SECTIONS.filter((sec) => {
      if (groupFilter !== 'all' && sec.group !== groupFilter) return false;
      if (!q) return true;
      return (
        sec.label.toLowerCase().includes(q) ||
        sec.description.toLowerCase().includes(q) ||
        sec.key.toLowerCase().includes(q)
      );
    });
  }, [groupFilter, searchTerm]);

  const describeStatus = (sec: AppSectionDefinition, cfg: SectionReleaseConfig) => {
    const isGlobalOnly = !sec.supportsTiratori && !sec.supportsSocieta;
    if (isGlobalOnly) {
      return cfg.globalEnabled
        ? { label: 'Attiva per tutti i visitatori', tone: 'text-emerald-600 dark:text-emerald-400', icon: 'fa-globe' }
        : {
            label:
              sec.key === 'privacy_policy' || sec.key === 'terms_of_service'
                ? 'Bozza (Solo Admin)'
                : 'Spenta (Home classica attiva)',
            tone: 'text-red-600 dark:text-red-400',
            icon: 'fa-lock',
          };
    }
    if (!cfg.globalEnabled || (!cfg.tiratori.enabled && !cfg.societa.enabled)) {
      return {
        label: 'Solo Admin (Nascosta)',
        tone: 'text-red-600 dark:text-red-400',
        icon: 'fa-lock',
      };
    }

    const parts: string[] = [];
    if (sec.supportsTiratori && cfg.tiratori.enabled) {
      if (cfg.tiratori.mode === 'all') {
        parts.push('Tutti i Tiratori');
      } else {
        const sCount = cfg.tiratori.allowedSocieties.length;
        const uCount = cfg.tiratori.allowedUserIds.length;
        const sub: string[] = [];
        if (sCount > 0) sub.push(`${sCount} società`);
        if (uCount > 0) sub.push(`${uCount} tirator${uCount === 1 ? 'e' : 'i'}`);
        parts.push(sub.length > 0 ? `Tiratori (${sub.join(' + ')})` : 'Tiratori (nessuno selezionato)');
      }
    }
    if (sec.supportsSocieta && cfg.societa.enabled) {
      const proSuffix = sec.proOnlySocieties ? ' PRO' : '';
      if (cfg.societa.mode === 'all') {
        parts.push(`Tutte le Società${proSuffix}`);
      } else {
        const sCount = cfg.societa.allowedSocieties.length;
        parts.push(
          sCount > 0
            ? `${sCount} società${proSuffix} specific${sCount === 1 ? 'a' : 'he'}`
            : `Società${proSuffix} (nessuna selezionata)`
        );
      }
    }

    const isFull =
      (!sec.supportsTiratori || (cfg.tiratori.enabled && cfg.tiratori.mode === 'all')) &&
      (!sec.supportsSocieta || (cfg.societa.enabled && cfg.societa.mode === 'all'));

    return {
      label: parts.join(' · '),
      tone: isFull ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400',
      icon: isFull ? 'fa-globe' : 'fa-user-check',
    };
  };

  return (
    <div className="space-y-6">
      {/* Header & Save Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-orange-600/15 dark:bg-orange-600/20 text-orange-600 dark:text-orange-500 flex items-center justify-center text-lg shrink-0">
              <i className="fas fa-sliders-h"></i>
            </div>
            <span>Rilascio Sezioni &amp; Controllo Accessi</span>
          </h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 font-medium mt-1">
            Attiva o limita singole sezioni dell&apos;app per ruolo, per società affiliata o per singolo tiratore. L&apos;amministratore mantiene sempre accesso completo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full lg:w-auto shrink-0">
          {hasUnsavedChanges && (
            <button
              type="button"
              onClick={handleReset}
              disabled={isSaving}
              className="flex-1 sm:flex-initial px-3.5 sm:px-4 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 text-center"
            >
              Annulla modifiche
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || !hasUnsavedChanges}
            className={`flex-1 sm:flex-initial px-4 sm:px-5 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 flex items-center justify-center gap-2 ${
              hasUnsavedChanges
                ? 'bg-orange-600 hover:bg-orange-500 text-[#ffffff] shadow-lg shadow-orange-600/20'
                : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-400 dark:text-neutral-500 border border-neutral-200 dark:border-neutral-700 cursor-not-allowed'
            }`}
          >
            <i className={`fas ${isSaving ? 'fa-spinner fa-spin' : 'fa-save'}`}></i>
            <span>{isSaving ? 'Salvataggio...' : hasUnsavedChanges ? 'Salva Configurazione' : 'Tutto Salvato'}</span>
          </button>
        </div>
      </div>

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-3 sm:p-4">
          <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">Sezioni Totali</div>
          <div className="text-2xl font-bold text-neutral-900 dark:text-[#ffffff] mt-1 tabular-nums">{stats.total}</div>
        </div>
        <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-3 sm:p-4">
          <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400">Rilasciate a Tutti</div>
          <div className="text-2xl font-bold text-neutral-900 dark:text-[#ffffff] mt-1 tabular-nums">{stats.allPublic}</div>
        </div>
        <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-3 sm:p-4">
          <div className="text-xs font-medium text-amber-600 dark:text-amber-400">Rilascio Selettivo</div>
          <div className="text-2xl font-bold text-neutral-900 dark:text-[#ffffff] mt-1 tabular-nums">{stats.selective}</div>
        </div>
        <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-3 sm:p-4">
          <div className="text-xs font-medium text-red-600 dark:text-red-400">Solo Admin</div>
          <div className="text-2xl font-bold text-neutral-900 dark:text-[#ffffff] mt-1 tabular-nums">{stats.adminOnly}</div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-x-auto no-scrollbar max-w-full">
          {[
            { id: 'all', label: 'Tutte' },
            { id: 'tiratori', label: 'Area Tiratori' },
            { id: 'gare', label: 'Gare & Portale' },
            { id: 'societa', label: 'Area Società' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setGroupFilter(tab.id as any)}
              className={`px-3 sm:px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                groupFilter === tab.id
                  ? 'bg-orange-600 text-[#ffffff]'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <i className="fas fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 text-xs"></i>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cerca sezione..."
            className="w-full bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl pl-9 pr-4 py-2 text-sm text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:border-orange-600 outline-none"
          />
        </div>
      </div>

      {/* Sections List */}
      <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl divide-y divide-neutral-200 dark:divide-neutral-800 bg-[#ffffff] dark:bg-neutral-900 overflow-hidden">
        {filteredSections.map((sec) => {
          const cfg = draftMap[sec.key];
          const isExpanded = expandedKey === sec.key;
          const status = describeStatus(sec, cfg);
          const shooterQuery = (shooterQueryMap[sec.key] || '').trim().toLowerCase();
          const societyQuery = (societyQueryMap[sec.key] || '').trim().toLowerCase();

          const selectedShooters = shootersList.filter((u: any) =>
            cfg.tiratori.allowedUserIds.includes(Number(u.id))
          );

          const matchingShooters =
            shooterQuery.length >= 1
              ? shootersList
                  .filter((u: any) => {
                    if (cfg.tiratori.allowedUserIds.includes(Number(u.id))) return false;
                    const fullName = `${u.name || ''} ${u.surname || ''}`.toLowerCase();
                    const reverseName = `${u.surname || ''} ${u.name || ''}`.toLowerCase();
                    return (
                      fullName.includes(shooterQuery) ||
                      reverseName.includes(shooterQuery) ||
                      String(u.email || '').toLowerCase().includes(shooterQuery) ||
                      String(u.shooter_code || '').toLowerCase().includes(shooterQuery) ||
                      String(u.society || '').toLowerCase().includes(shooterQuery)
                    );
                  })
                  .slice(0, 8)
              : [];

          const matchingSocietiesForTiratori = sortedSocieties.filter((s: any) =>
            !societyQuery
              ? true
              : String(s.name || '').toLowerCase().includes(societyQuery) ||
                String(s.code || '').toLowerCase().includes(societyQuery)
          );

          const socQueryKey = `${sec.key}_soc`;
          const socSearch = (societyQueryMap[socQueryKey] || '').trim().toLowerCase();
          const baseSocietiesForSocieta = sec.proOnlySocieties
            ? sortedSocieties.filter(
                (s: any) => String(s?.plan || 'base').toLowerCase() === 'pro'
              )
            : sortedSocieties;
          const matchingSocietiesForSocieta = baseSocietiesForSocieta.filter((s: any) =>
            !socSearch
              ? true
              : String(s.name || '').toLowerCase().includes(socSearch) ||
                String(s.code || '').toLowerCase().includes(socSearch)
          );

          return (
            <div key={sec.key} className="transition-colors">
              {/* Row Header */}
              <div className="p-3 sm:px-6 flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                <button
                  type="button"
                  onClick={() => setExpandedKey(isExpanded ? null : sec.key)}
                  className="flex-1 text-left min-w-0 group"
                >
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="text-sm font-bold text-neutral-900 dark:text-[#ffffff] group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">
                      {sec.label}
                    </span>
                    {sec.proOnlySocieties && (
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                        Solo PRO
                      </span>
                    )}
                    <span className="text-neutral-300 dark:text-neutral-600" aria-hidden="true">
                      ·
                    </span>
                    <span className={`text-xs font-medium flex items-center gap-1.5 ${status.tone}`}>
                      <i className={`fas ${status.icon} text-[11px]`}></i>
                      {status.label}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 truncate">{sec.description}</p>
                </button>

                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      updateSection(sec.key, (prev) => ({
                        ...prev,
                        globalEnabled: !prev.globalEnabled,
                      }))
                    }
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                      cfg.globalEnabled
                        ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20'
                        : 'bg-neutral-100 dark:bg-neutral-950 border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                    }`}
                  >
                    {cfg.globalEnabled ? 'Sezione Attiva' : 'Solo Admin'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setExpandedKey(isExpanded ? null : sec.key)}
                    className="w-9 h-9 rounded-lg bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] flex items-center justify-center transition-colors shrink-0"
                    title={isExpanded ? 'Comprimi dettagli' : 'Configura destinatari'}
                  >
                    <i className={`fas fa-chevron-${isExpanded ? 'up' : 'down'} text-xs`}></i>
                  </button>
                </div>
              </div>

              {/* Expanded Configuration Panel */}
              {isExpanded && (
                <div className="px-3 sm:px-6 pb-4 sm:pb-6 pt-2 bg-neutral-50 dark:bg-neutral-950/70 border-t border-neutral-200 dark:border-neutral-800 space-y-4 sm:space-y-6">
                  {!cfg.globalEnabled && (
                    <div className="p-3 sm:p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300 flex items-center gap-2.5">
                      <i className="fas fa-info-circle text-red-600 dark:text-red-400"></i>
                      <span>
                        Questa sezione è impostata su <strong>Solo Admin</strong>: nessun tiratore o società potrà vederla finché non la attivi.
                      </span>
                    </div>
                  )}

                  <div className="p-3 sm:p-4 rounded-xl bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-700 dark:text-neutral-300 space-y-1">
                    <div className="font-bold text-orange-600 dark:text-orange-400 flex items-center gap-2">
                      <i className="fas fa-lightbulb"></i> Guida Rilascio Sezione: {sec.label}
                    </div>
                    <p className="text-neutral-600 dark:text-neutral-400 leading-relaxed">
                      {!sec.supportsTiratori && !sec.supportsSocieta
                        ? `${sec.description} Usa il pulsante a destra per attivarla o spegnerla per tutti i visitatori non autenticati, poi clicca "Salva Configurazione" in alto.`
                        : `${sec.description} Quando attivi o disattivi questa sezione per Tiratori o Società, la visibilità nei menù, nei pulsanti della Home e nella navigazione mobile viene aggiornata istantaneamente per tutti gli utenti del gruppo selezionato. Assicurati di cliccare "Salva Configurazione" in alto per applicare le modifiche.`}
                    </p>
                  </div>

                  {!sec.supportsTiratori && !sec.supportsSocieta ? null : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-6">
                    {/* Canale Tiratori */}
                    {sec.supportsTiratori && (
                      <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl p-3 sm:p-5 bg-[#ffffff] dark:bg-neutral-900 space-y-4">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <h4 className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">Accesso Tiratori</h4>
                            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                              Regole per utenti con ruolo Tiratore
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              updateSection(sec.key, (prev) => ({
                                ...prev,
                                tiratori: { ...prev.tiratori, enabled: !prev.tiratori.enabled },
                              }))
                            }
                            className={`w-12 h-6 rounded-full transition-colors relative shrink-0 ${
                              cfg.tiratori.enabled ? 'bg-orange-600' : 'bg-neutral-300 dark:bg-neutral-700'
                            }`}
                            aria-label="Attiva accesso tiratori"
                          >
                            <span
                              className={`absolute top-1 w-4 h-4 rounded-full bg-[#ffffff] transition-all ${
                                cfg.tiratori.enabled ? 'left-7' : 'left-1'
                              }`}
                            />
                          </button>
                        </div>

                        {cfg.tiratori.enabled && (
                          <div className="space-y-4 pt-3 border-t border-neutral-200 dark:border-neutral-800">
                            <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg max-w-full">
                              <button
                                type="button"
                                onClick={() =>
                                  updateSection(sec.key, (prev) => ({
                                    ...prev,
                                    tiratori: { ...prev.tiratori, mode: 'all' },
                                  }))
                                }
                                className={`sm:flex-1 py-2 px-2 sm:px-3 rounded-md text-[11px] sm:text-xs font-semibold transition-colors text-center leading-tight sm:whitespace-nowrap ${
                                  cfg.tiratori.mode === 'all'
                                    ? 'bg-orange-600 text-[#ffffff]'
                                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                                }`}
                              >
                                <span className="sm:hidden">Tutti</span>
                                <span className="hidden sm:inline">Tutti i Tiratori</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateSection(sec.key, (prev) => ({
                                    ...prev,
                                    tiratori: { ...prev.tiratori, mode: 'specific' },
                                  }))
                                }
                                className={`sm:flex-1 py-2 px-2 sm:px-3 rounded-md text-[11px] sm:text-xs font-semibold transition-colors text-center leading-tight sm:whitespace-nowrap ${
                                  cfg.tiratori.mode === 'specific'
                                    ? 'bg-orange-600 text-[#ffffff]'
                                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                                }`}
                              >
                                <span className="sm:hidden">Selezionati</span>
                                <span className="hidden sm:inline">Selezione Mirata</span>
                              </button>
                            </div>

                            {cfg.tiratori.mode === 'specific' && (
                              <div className="space-y-5">
                                {/* 1. Singoli Tiratori */}
                                <div className="space-y-2.5">
                                  <div className="flex items-center justify-between">
                                    <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                                      Singoli Tiratori Autorizzati ({selectedShooters.length})
                                    </label>
                                    {selectedShooters.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateSection(sec.key, (prev) => ({
                                            ...prev,
                                            tiratori: { ...prev.tiratori, allowedUserIds: [] },
                                          }))
                                        }
                                        className="text-xs text-neutral-500 dark:text-neutral-400 hover:text-red-600 dark:hover:text-red-400"
                                      >
                                        Rimuovi tutti
                                      </button>
                                    )}
                                  </div>

                                  <div className="relative">
                                    <i className="fas fa-user-plus absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 text-xs"></i>
                                    <input
                                      type="text"
                                      value={shooterQueryMap[sec.key] || ''}
                                      onChange={(e) =>
                                        setShooterQueryMap((prev) => ({
                                          ...prev,
                                          [sec.key]: e.target.value,
                                        }))
                                      }
                                      placeholder="Cerca tiratore per nome, codice tiratore o email..."
                                      className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-lg pl-8 pr-3 py-2 text-xs text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:border-orange-600 outline-none"
                                    />
                                  </div>

                                  {matchingShooters.length > 0 && (
                                    <div className="border border-neutral-200 dark:border-neutral-800 rounded-lg bg-[#ffffff] dark:bg-neutral-950 divide-y divide-neutral-200 dark:divide-neutral-800 max-h-48 overflow-y-auto">
                                      {matchingShooters.map((u: any) => (
                                        <button
                                          key={u.id}
                                          type="button"
                                          onClick={() => {
                                            updateSection(sec.key, (prev) => ({
                                              ...prev,
                                              tiratori: {
                                                ...prev.tiratori,
                                                allowedUserIds: [
                                                  ...prev.tiratori.allowedUserIds,
                                                  Number(u.id),
                                                ],
                                              },
                                            }));
                                            setShooterQueryMap((prev) => ({
                                              ...prev,
                                              [sec.key]: '',
                                            }));
                                          }}
                                          className="w-full px-3 py-2 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800/60 flex items-center justify-between gap-2 transition-colors"
                                        >
                                          <div className="min-w-0">
                                            <div className="text-xs font-semibold text-neutral-900 dark:text-[#ffffff] truncate">
                                              {u.surname} {u.name}
                                            </div>
                                            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                                              {u.shooter_code || 'Senza codice'} · {u.society || 'Nessuna società'}
                                            </div>
                                          </div>
                                          <span className="text-xs font-semibold text-orange-600 dark:text-orange-400 shrink-0">
                                            + Aggiungi
                                          </span>
                                        </button>
                                      ))}
                                    </div>
                                  )}

                                  {selectedShooters.length > 0 ? (
                                    <div className="border border-neutral-200 dark:border-neutral-800 rounded-lg divide-y divide-neutral-200 dark:divide-neutral-800 max-h-44 overflow-y-auto bg-neutral-50 dark:bg-neutral-950/60">
                                      {selectedShooters.map((u: any) => (
                                        <div
                                          key={u.id}
                                          className="px-3 py-2 flex items-center justify-between gap-2"
                                        >
                                          <div className="min-w-0">
                                            <div className="text-xs font-medium text-neutral-900 dark:text-[#ffffff] truncate">
                                              {u.surname} {u.name}
                                            </div>
                                            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                                              {u.shooter_code || u.email} · {u.society || 'Nessuna società'}
                                            </div>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateSection(sec.key, (prev) => ({
                                                ...prev,
                                                tiratori: {
                                                  ...prev.tiratori,
                                                  allowedUserIds: prev.tiratori.allowedUserIds.filter(
                                                    (id) => id !== Number(u.id)
                                                  ),
                                                },
                                              }))
                                            }
                                            className="text-neutral-400 hover:text-red-600 dark:hover:text-red-400 px-2 py-1 text-xs shrink-0"
                                            title="Rimuovi"
                                          >
                                            <i className="fas fa-times"></i>
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <p className="text-[11px] text-neutral-500">
                                      Nessun singolo tiratore selezionato.
                                    </p>
                                  )}
                                </div>

                                {/* 2. Tiratori per Società */}
                                <div className="space-y-2 pt-3 border-t border-neutral-200 dark:border-neutral-800">
                                  <div className="flex items-center justify-between">
                                    <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                                      Oppure tutti i tiratori di specifiche Società ({cfg.tiratori.allowedSocieties.length})
                                    </label>
                                    {cfg.tiratori.allowedSocieties.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateSection(sec.key, (prev) => ({
                                            ...prev,
                                            tiratori: { ...prev.tiratori, allowedSocieties: [] },
                                          }))
                                        }
                                        className="text-xs text-neutral-500 dark:text-neutral-400 hover:text-red-600 dark:hover:text-red-400"
                                      >
                                        Deseleziona
                                      </button>
                                    )}
                                  </div>
                                  <input
                                    type="text"
                                    value={societyQueryMap[sec.key] || ''}
                                    onChange={(e) =>
                                      setSocietyQueryMap((prev) => ({
                                        ...prev,
                                        [sec.key]: e.target.value,
                                      }))
                                    }
                                    placeholder="Filtra società..."
                                    className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-lg px-3 py-2 text-xs text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:border-orange-600 outline-none"
                                  />
                                  <div className="max-h-44 overflow-y-auto border border-neutral-200 dark:border-neutral-800 rounded-lg divide-y divide-neutral-200 dark:divide-neutral-800 bg-neutral-50 dark:bg-neutral-950/60">
                                    {matchingSocietiesForTiratori.map((soc: any) => {
                                      const checked = cfg.tiratori.allowedSocieties.includes(soc.name);
                                      return (
                                        <label
                                          key={soc.id}
                                          className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-800/50 cursor-pointer"
                                        >
                                          <div className="flex items-center gap-2.5 min-w-0">
                                            <input
                                              type="checkbox"
                                              checked={checked}
                                              onChange={(e) => {
                                                const next = e.target.checked
                                                  ? [...cfg.tiratori.allowedSocieties, soc.name]
                                                  : cfg.tiratori.allowedSocieties.filter(
                                                      (name) => name !== soc.name
                                                    );
                                                updateSection(sec.key, (prev) => ({
                                                  ...prev,
                                                  tiratori: {
                                                    ...prev.tiratori,
                                                    allowedSocieties: next,
                                                  },
                                                }));
                                              }}
                                              className="w-4 h-4 accent-orange-600 rounded"
                                            />
                                            <span className="text-xs text-neutral-700 dark:text-neutral-200 truncate">
                                              {soc.name}
                                            </span>
                                          </div>
                                          {soc.code && (
                                            <span className="text-[11px] font-mono text-neutral-500 shrink-0">
                                              {soc.code}
                                            </span>
                                          )}
                                        </label>
                                      );
                                    })}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Canale Società */}
                    {sec.supportsSocieta && (
                      <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl p-3 sm:p-5 bg-[#ffffff] dark:bg-neutral-900 space-y-4">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <h4 className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">
                              {sec.proOnlySocieties ? 'Accesso Società PRO' : 'Accesso Società'}
                            </h4>
                            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                              {sec.proOnlySocieties
                                ? 'Disponibile esclusivamente per società con piano PRO attivo'
                                : 'Regole per account con ruolo Società'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              updateSection(sec.key, (prev) => ({
                                ...prev,
                                societa: { ...prev.societa, enabled: !prev.societa.enabled },
                              }))
                            }
                            className={`w-12 h-6 rounded-full transition-colors relative shrink-0 ${
                              cfg.societa.enabled ? 'bg-orange-600' : 'bg-neutral-300 dark:bg-neutral-700'
                            }`}
                            aria-label="Attiva accesso società"
                          >
                            <span
                              className={`absolute top-1 w-4 h-4 rounded-full bg-[#ffffff] transition-all ${
                                cfg.societa.enabled ? 'left-7' : 'left-1'
                              }`}
                            />
                          </button>
                        </div>

                        {cfg.societa.enabled && (
                          <div className="space-y-4 pt-3 border-t border-neutral-200 dark:border-neutral-800">
                            <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg max-w-full">
                              <button
                                type="button"
                                onClick={() =>
                                  updateSection(sec.key, (prev) => ({
                                    ...prev,
                                    societa: { ...prev.societa, mode: 'all' },
                                  }))
                                }
                                className={`sm:flex-1 py-2 px-2 sm:px-3 rounded-md text-[11px] sm:text-xs font-semibold transition-colors text-center leading-tight sm:whitespace-nowrap ${
                                  cfg.societa.mode === 'all'
                                    ? 'bg-orange-600 text-[#ffffff]'
                                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                                }`}
                              >
                                <span className="sm:hidden">{sec.proOnlySocieties ? 'Tutte PRO' : 'Tutte'}</span>
                                <span className="hidden sm:inline">
                                  {sec.proOnlySocieties ? 'Tutte le Società PRO' : 'Tutte le Società'}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateSection(sec.key, (prev) => ({
                                    ...prev,
                                    societa: { ...prev.societa, mode: 'specific' },
                                  }))
                                }
                                className={`sm:flex-1 py-2 px-2 sm:px-3 rounded-md text-[11px] sm:text-xs font-semibold transition-colors text-center leading-tight sm:whitespace-nowrap ${
                                  cfg.societa.mode === 'specific'
                                    ? 'bg-orange-600 text-[#ffffff]'
                                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                                }`}
                              >
                                <span className="sm:hidden">{sec.proOnlySocieties ? 'Singole PRO' : 'Singole'}</span>
                                <span className="hidden sm:inline">
                                  {sec.proOnlySocieties ? 'Singole Società PRO' : 'Singole Società'}
                                </span>
                              </button>
                            </div>

                            {cfg.societa.mode === 'specific' && (
                              <div className="space-y-2.5">
                                <div className="flex items-center justify-between">
                                  <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                                    Società Autorizzate ({cfg.societa.allowedSocieties.length})
                                  </label>
                                  {cfg.societa.allowedSocieties.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateSection(sec.key, (prev) => ({
                                          ...prev,
                                          societa: { ...prev.societa, allowedSocieties: [] },
                                        }))
                                      }
                                      className="text-xs text-neutral-500 dark:text-neutral-400 hover:text-red-600 dark:hover:text-red-400"
                                    >
                                      Deseleziona tutte
                                    </button>
                                  )}
                                </div>
                                <input
                                  type="text"
                                  value={societyQueryMap[socQueryKey] || ''}
                                  onChange={(e) =>
                                    setSocietyQueryMap((prev) => ({
                                      ...prev,
                                      [socQueryKey]: e.target.value,
                                    }))
                                  }
                                  placeholder="Cerca società per nome o codice..."
                                  className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-lg px-3 py-2 text-xs text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:border-orange-600 outline-none"
                                />
                                <div className="max-h-64 overflow-y-auto border border-neutral-200 dark:border-neutral-800 rounded-lg divide-y divide-neutral-200 dark:divide-neutral-800 bg-neutral-50 dark:bg-neutral-950/60">
                                  {matchingSocietiesForSocieta.length === 0 ? (
                                    <div className="px-3 py-4 text-center text-xs text-neutral-500">
                                      {sec.proOnlySocieties
                                        ? 'Nessuna società PRO trovata.'
                                        : 'Nessuna società trovata.'}
                                    </div>
                                  ) : null}
                                  {matchingSocietiesForSocieta.map((soc: any) => {
                                    const checked = cfg.societa.allowedSocieties.includes(soc.name);
                                    return (
                                      <label
                                        key={soc.id}
                                        className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-neutral-100 dark:hover:bg-neutral-800/50 cursor-pointer"
                                      >
                                        <div className="flex items-center gap-2.5 min-w-0">
                                          <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={(e) => {
                                              const next = e.target.checked
                                                ? [...cfg.societa.allowedSocieties, soc.name]
                                                : cfg.societa.allowedSocieties.filter(
                                                    (name) => name !== soc.name
                                                  );
                                              updateSection(sec.key, (prev) => ({
                                                ...prev,
                                                societa: { ...prev.societa, allowedSocieties: next },
                                              }));
                                            }}
                                            className="w-4 h-4 accent-orange-600 rounded"
                                          />
                                          <span className="text-xs text-neutral-700 dark:text-neutral-200 truncate">
                                            {soc.name}
                                          </span>
                                        </div>
                                        {soc.code && (
                                          <span className="text-[11px] font-mono text-neutral-500 shrink-0">
                                            {soc.code}
                                          </span>
                                        )}
                                      </label>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
export default FeatureReleasesManager;
