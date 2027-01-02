import React, { useEffect, useMemo, useRef, useState } from 'react';
import SocietyAnalytics from '../society/SocietyAnalytics';
import ProBadge from '../ProBadge';

interface SuperAdminSocietyDashboardProps {
  token: string;
  currentUser: any;
  societies: any[];
}

const DEFAULT_SOCIETY_NEEDLE = 'vetralla';

const resolveDefaultSocietyName = (societies: any[], currentUser: any): string => {
  const list = Array.isArray(societies) ? societies : [];
  const exactVetralla = list.find(
    (s) => String(s?.name || '').trim().toLowerCase() === DEFAULT_SOCIETY_NEEDLE
  );
  if (exactVetralla?.name) return String(exactVetralla.name).trim();

  const partialVetralla = list.find((s) =>
    String(s?.name || '').trim().toLowerCase().includes(DEFAULT_SOCIETY_NEEDLE)
  );
  if (partialVetralla?.name) return String(partialVetralla.name).trim();

  const userSociety = String(currentUser?.society || '').trim();
  if (userSociety) {
    const matchedUserSoc = list.find(
      (s) => String(s?.name || '').trim().toLowerCase() === userSociety.toLowerCase()
    );
    if (matchedUserSoc?.name) return String(matchedUserSoc.name).trim();
    return userSociety;
  }

  return 'Vetralla';
};

const SuperAdminSocietyDashboard: React.FC<SuperAdminSocietyDashboardProps> = ({
  token,
  currentUser,
  societies,
}) => {
  const sortedSocieties = useMemo(() => {
    const list = Array.isArray(societies) ? societies.filter((s) => s?.name) : [];
    return [...list].sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''), 'it', { sensitivity: 'base' })
    );
  }, [societies]);

  const defaultSocietyName = useMemo(
    () => resolveDefaultSocietyName(sortedSocieties, currentUser),
    [sortedSocieties, currentUser]
  );

  const hasManualSelectionRef = useRef(false);
  const [selectedSociety, setSelectedSociety] = useState<string>(() =>
    resolveDefaultSocietyName(societies, currentUser)
  );

  useEffect(() => {
    if (!hasManualSelectionRef.current && defaultSocietyName && selectedSociety !== defaultSocietyName) {
      setSelectedSociety(defaultSocietyName);
    }
  }, [defaultSocietyName, selectedSociety]);

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (
        dropdownRef.current &&
        e.target instanceof Node &&
        !dropdownRef.current.contains(e.target)
      ) {
        setDropdownOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    const focusTimer = window.setTimeout(() => searchInputRef.current?.focus(), 40);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.clearTimeout(focusTimer);
    };
  }, [dropdownOpen]);

  const filteredSocieties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sortedSocieties;
    return sortedSocieties.filter((s) => {
      const name = String(s?.name || '').toLowerCase();
      const code = String(s?.code || '').toLowerCase();
      const city = String(s?.city || '').toLowerCase();
      const region = String(s?.region || '').toLowerCase();
      return name.includes(q) || code.includes(q) || city.includes(q) || region.includes(q);
    });
  }, [sortedSocieties, searchQuery]);

  const activeSocietyObj = useMemo(() => {
    const target = selectedSociety.trim().toLowerCase();
    return sortedSocieties.find((s) => String(s?.name || '').trim().toLowerCase() === target) || null;
  }, [sortedSocieties, selectedSociety]);

  const isDefaultSelected =
    selectedSociety.trim().toLowerCase() === defaultSocietyName.trim().toLowerCase();

  const handleSelectSociety = (name: string) => {
    hasManualSelectionRef.current = true;
    setSelectedSociety(name);
    setDropdownOpen(false);
    setSearchQuery('');
  };

  const handleResetToDefault = () => {
    hasManualSelectionRef.current = false;
    setSelectedSociety(defaultSocietyName);
    setDropdownOpen(false);
    setSearchQuery('');
  };

  return (
    <div className="space-y-6">
      {/* Header & Society Selector */}
      <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-orange-600/15 text-[#c2410c] dark:text-[#fb923c] text-[9px] font-black uppercase tracking-widest">
                <i className="fas fa-shield-alt text-[9px]"></i>
                <span>Super Admin</span>
              </span>
              {activeSocietyObj &&
                (String(activeSocietyObj.plan || 'base').toLowerCase() === 'pro' ? (
                  <ProBadge size="xs" variant="official" />
                ) : (
                  <span className="px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 text-[9px] font-black uppercase tracking-wider">
                    Piano Base
                  </span>
                ))}
              {activeSocietyObj?.code && (
                <span className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 tabular-nums">
                  Cod. {activeSocietyObj.code}
                </span>
              )}
              {activeSocietyObj?.city && (
                <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  · {activeSocietyObj.city}
                  {activeSocietyObj.region ? ` (${activeSocietyObj.region})` : ''}
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-orange-600/15 text-[#c2410c] dark:text-[#fb923c] flex items-center justify-center text-lg shrink-0">
                <i className="fas fa-building"></i>
              </div>
              <span className="truncate">Dashboard Società</span>
            </h1>
            <p className="text-neutral-500 dark:text-neutral-400 text-sm font-medium">
              Seleziona una società per consultarne KPI, andamento, classifiche interne e gare ospitate.
            </p>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0 w-full lg:w-auto">
            <div ref={dropdownRef} className="relative flex-1 lg:flex-none lg:w-72 min-w-0">
              <label className="sr-only" htmlFor="superadmin-society-selector">
                Seleziona Società
              </label>
              <button
                id="superadmin-society-selector"
                type="button"
                aria-haspopup="listbox"
                aria-expanded={dropdownOpen}
                onClick={() => setDropdownOpen((prev) => !prev)}
                className={`w-full flex items-center justify-between gap-3 bg-neutral-50 dark:bg-neutral-950 border rounded-xl px-3.5 py-2.5 text-left transition-colors outline-none ${
                  dropdownOpen
                    ? 'border-orange-500 ring-2 ring-orange-500/20'
                    : 'border-neutral-300 dark:border-neutral-800 hover:border-orange-500/60'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <i className="fas fa-building text-[#c2410c] dark:text-[#fb923c] text-xs shrink-0"></i>
                  <div className="min-w-0">
                    <div className="text-[9px] font-black uppercase tracking-widest text-neutral-500 dark:text-neutral-400 leading-none mb-0.5">
                      Società Selezionata
                    </div>
                    <div className="text-xs font-bold text-neutral-900 dark:text-[#ffffff] truncate">
                      {selectedSociety || 'Seleziona società...'}
                    </div>
                  </div>
                </div>
                <i
                  className={`fas fa-chevron-down text-[11px] text-neutral-500 dark:text-neutral-400 shrink-0 transition-transform duration-150 ${
                    dropdownOpen ? 'rotate-180 text-[#c2410c] dark:text-[#fb923c]' : ''
                  }`}
                ></i>
              </button>

              {dropdownOpen && (
                <div
                  role="listbox"
                  className="absolute left-0 lg:left-auto lg:right-0 mt-1.5 w-full sm:w-80 z-50 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-900 p-2 shadow-[0_18px_45px_-12px_rgba(15,23,42,0.28)] dark:shadow-[0_20px_50px_-12px_rgba(0,0,0,0.75)]"
                >
                  <div className="relative mb-2">
                    <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-[11px] text-neutral-400 dark:text-neutral-500 pointer-events-none"></i>
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cerca nome, codice o città..."
                      className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl pl-8 pr-8 py-2 text-xs font-medium text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:border-orange-500 outline-none"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-[#ffffff] text-xs"
                        aria-label="Cancella ricerca"
                      >
                        <i className="fas fa-times"></i>
                      </button>
                    )}
                  </div>

                  <div className="max-h-72 overflow-y-auto custom-scrollbar space-y-0.5">
                    {filteredSocieties.length > 0 ? (
                      filteredSocieties.map((soc) => {
                        const isSelected =
                          String(soc.name || '').trim().toLowerCase() ===
                          selectedSociety.trim().toLowerCase();
                        const isPro = String(soc.plan || 'base').toLowerCase() === 'pro';
                        return (
                          <button
                            key={soc.id ?? soc.name}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => handleSelectSociety(soc.name)}
                            className={`w-full text-left px-3 py-2 rounded-xl text-xs transition-colors flex items-center justify-between gap-2 ${
                              isSelected
                                ? 'bg-orange-50 dark:bg-orange-600/20 text-[#c2410c] dark:text-[#fb923c] font-bold'
                                : 'text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 font-semibold'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="truncate flex items-center gap-1.5">
                                <span className="truncate">{soc.name}</span>
                                {isPro && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-400 text-[8px] font-black uppercase tracking-wider shrink-0">
                                    PRO
                                  </span>
                                )}
                              </div>
                              {(soc.code || soc.city) && (
                                <div className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                                  {soc.code ? `Cod. ${soc.code}` : ''}
                                  {soc.code && soc.city ? ' · ' : ''}
                                  {soc.city || ''}
                                </div>
                              )}
                            </div>
                            {isSelected && (
                              <i className="fas fa-check text-[10px] shrink-0 text-[#c2410c] dark:text-[#fb923c]"></i>
                            )}
                          </button>
                        );
                      })
                    ) : (
                      <div className="px-3 py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                        Nessuna società trovata.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {!isDefaultSelected && (
              <button
                type="button"
                onClick={handleResetToDefault}
                className="px-3 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700 text-[10px] font-black uppercase tracking-wider text-neutral-700 dark:text-neutral-200 hover:text-[#c2410c] dark:hover:text-[#fb923c] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
                title={`Torna a ${defaultSocietyName}`}
              >
                <i className="fas fa-undo text-[10px]"></i>
                <span>{defaultSocietyName}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Society Analytics Dashboard */}
      <SocietyAnalytics
        token={token}
        currentUser={currentUser}
        societyOverride={selectedSociety}
      />
    </div>
  );
};

export default SuperAdminSocietyDashboard;
