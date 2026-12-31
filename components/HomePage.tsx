import React, { useEffect, useState } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { hasSectionAccess, getSectionConfig, SectionKey } from '../lib/sectionAccess';
import NotificationBell from './NotificationBell';

interface HomePageProps {
  user: any;
  token?: string;
  onNavigate: (view: any, tab?: string) => void;
  appSettings?: any;
}

const HomePage: React.FC<HomePageProps> = ({ user, token, onNavigate, appSettings }) => {
  const { language, setLanguage, t } = useLanguage();
  const isIt = language !== 'en';
  const isSociety = user?.role === 'society';

  const [isLightMode, setIsLightMode] = useState<boolean>(() => {
    if (typeof document === 'undefined') return true;
    return !document.documentElement.classList.contains('dark');
  });
  const [categoriesExpanded, setCategoriesExpanded] = useState(false);

  useEffect(() => {
    const syncTheme = () => {
      setIsLightMode(!document.documentElement.classList.contains('dark'));
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  const toggleTheme = () => {
    if (isLightMode) {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light-theme');
      localStorage.setItem('theme', 'dark');
      setIsLightMode(false);
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light-theme');
      localStorage.setItem('theme', 'light');
      setIsLightMode(true);
    }
  };

  const menuButtons: {
    id: string;
    tab?: string;
    label: string;
    icon: string;
    primary?: boolean;
    description: string;
    roles: string[];
    sectionKey?: SectionKey | SectionKey[];
  }[] = [
    {
      id: 'admin',
      tab: 'overview',
      label: 'Console Admin',
      icon: 'fa-user-shield',
      primary: true,
      description: isIt
        ? 'Dashboard, utenti, società, rilascio sezioni e sistema'
        : 'Dashboard, users, clubs, feature rollouts, and system',
      roles: ['admin'],
    },
    {
      id: 'le-tue-gare',
      tab: 'history',
      label: t('register_your_race') || (isIt ? 'Le tue gare e risultati' : 'Your competitions & results'),
      icon: 'fa-plus-circle',
      primary: user?.role === 'user',
      description: t('dashboard_desc') || (isIt ? 'Inserisci risultati, serie e allenamenti' : 'Log competitions, rounds, and practice'),
      roles: ['user', 'admin'],
      sectionKey: 'le_tue_gare',
    },
    {
      id: 'gare',
      label: t('events') || 'Gare',
      icon: 'fa-calendar-alt',
      primary: isSociety,
      description: t('events_desc') || (isIt ? 'Calendario gare e iscrizioni aperte' : 'Competition calendar and open registrations'),
      roles: ['user', 'society', 'admin'],
      sectionKey: 'gare_calendario',
    },
    {
      id: 'public-portal',
      label: t('results_portal') || (isIt ? 'Risultati Online' : 'Live Results'),
      icon: 'fa-trophy',
      description: t('results_desc') || (isIt ? 'Classifiche pubbliche e ordini di tiro (ODT)' : 'Public standings and shooting orders'),
      roles: ['user', 'society', 'admin'],
      sectionKey: 'public_portal',
    },
    {
      id: user?.role === 'admin' ? 'admin' : 'gare',
      tab: user?.role === 'admin' ? 'results' : 'gestione',
      label:
        user?.role === 'admin'
          ? isIt
            ? 'Gestisci gare'
            : 'Manage events'
          : t('competition_management') || (isIt ? 'Gestione gare' : 'Event management'),
      icon: 'fa-tasks',
      description:
        user?.role === 'admin'
          ? isIt
            ? 'Classifiche, risultati e gestione gare in Console Admin'
            : 'Standings, results and event tools in Admin Console'
          : t('management_panel_desc') || (isIt ? 'Pannello di controllo gare' : 'Competition control panel'),
      roles: ['society', 'admin'],
      sectionKey: 'society_gare',
    },
    {
      id: 'warehouse',
      label: t('warehouse') || (isIt ? 'Magazzino' : 'Cartridges'),
      icon: 'fa-box-open',
      description: t('warehouse_desc') || (isIt ? 'Gestione scorte cartucce e lotti' : 'Cartridge stock and batch inventory'),
      roles: ['user', 'admin'],
      sectionKey: 'warehouse',
    },
    {
      id: 'le-tue-gare',
      tab: 'challenges',
      label: t('challenges_tab_label') || (isIt ? 'Sfide tra Amici' : 'Friend Challenges'),
      icon: 'fa-users',
      description: isIt ? 'Sfide in tempo reale sul campo con gli amici' : 'Real-time range challenges with friends',
      roles: ['user', 'admin'],
      sectionKey: 'challenges',
    },
    {
      id: 'le-tue-gare',
      tab: 'coach',
      label: t('ai_coach_dashboard') || 'AI Coach',
      icon: 'fa-robot',
      description: t('ai_coach_analyzed') || (isIt ? 'Analisi tecnica e medie delle prestazioni' : 'Technical performance and trend analysis'),
      roles: ['user', 'society', 'admin'],
      sectionKey: 'ai_coach',
    },
    {
      id: 'gare',
      tab: 'iscrizione',
      label: t('tab_registration') || (isIt ? 'Iscrizione alle gare' : 'Event registrations'),
      icon: 'fa-edit',
      description: t('open_registrations_desc') || (isIt ? 'Gare con iscrizioni aperte' : 'Events with open registration'),
      roles: ['user', 'admin'],
      sectionKey: 'gare_iscrizione',
    },
    {
      id: isSociety ? 'la-mia-societa' : user?.role === 'admin' ? 'admin' : 'profile',
      tab: isSociety ? 'overview' : user?.role === 'admin' ? 'profile' : undefined,
      label: isSociety ? (isIt ? 'Console Società' : 'Club Console') : (t('your_profile') || (isIt ? 'Il mio Profilo' : 'My Profile')),
      icon: isSociety ? 'fa-shield-halved' : 'fa-user-circle',
      description: isSociety
        ? (isIt ? 'Dashboard, tiratori, squadre e gare del club' : 'Dashboard, shooters, teams, and club events')
        : (t('profile_data') || (isIt ? 'Dati personali, porto d’armi e impostazioni' : 'Personal data, license, and settings')),
      roles: ['user', 'society', 'admin'],
    },
  ];

  const filteredButtons = menuButtons.filter((btn) => {
    const userRole = user?.role || 'user';
    if (!btn.roles.includes(userRole)) return false;
    if (!btn.sectionKey) return true;
    if (Array.isArray(btn.sectionKey)) {
      return btn.sectionKey.some((k) => hasSectionAccess(appSettings, k, user));
    }
    return hasSectionAccess(appSettings, btn.sectionKey, user);
  });

  const displayName = [user?.name, user?.surname].filter(Boolean).join(' ').trim() || user?.email || '';
  const portalSubtitle = isSociety
    ? t('society_portal')
    : user?.role === 'admin'
      ? 'Console Amministratore'
      : t('shooter_portal');

  return (
    <div className="min-h-screen flex flex-col bg-neutral-50 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      {/* Compact Header aligned with Vetrina */}
      <div className="sticky top-0 z-30 bg-neutral-50/95 dark:bg-neutral-950/95 backdrop-blur-md">
        <div className="max-w-5xl mx-auto border-b border-neutral-200 dark:border-neutral-800 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/icon.svg" alt="Clay Performance" className="w-8 h-8 rounded-lg shrink-0" />
            <div className="min-w-0">
              <div className="font-black text-sm sm:text-base tracking-tight uppercase truncate text-neutral-900 dark:text-[#ffffff]">
                Clay <span className="text-[#c2410c] dark:text-[#fb923c]">Performance</span>
              </div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 truncate">
                {portalSubtitle}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="inline-flex rounded-lg border border-neutral-200 dark:border-neutral-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setLanguage('it')}
                className={`px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                  language === 'it'
                    ? 'bg-orange-600 text-[#ffffff]'
                    : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-[#ffffff]'
                }`}
              >
                IT
              </button>
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                  language === 'en'
                    ? 'bg-orange-600 text-[#ffffff]'
                    : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-[#ffffff]'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg border border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-[#ffffff] flex items-center justify-center transition-colors"
              aria-label={isIt ? 'Cambia tema' : 'Toggle theme'}
              title={isIt ? 'Cambia tema' : 'Toggle theme'}
            >
              <i className={`fas ${isLightMode ? 'fa-moon' : 'fa-sun'} text-xs`}></i>
            </button>

            {user && (
              <NotificationBell
                token={token || 'session'}
                buttonClassName="w-8 h-8 sm:w-9 sm:h-9 rounded-lg border border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:text-orange-600 hover:border-orange-500/50 dark:text-neutral-400 dark:hover:text-orange-400 flex items-center justify-center transition-colors relative text-xs"
                onOpenNotifications={() => onNavigate('notifications')}
              />
            )}

            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('clay-tracker-logout'))}
              className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg border border-neutral-200 dark:border-neutral-800 text-neutral-600 hover:text-red-600 hover:border-red-300 dark:text-neutral-300 dark:hover:text-red-400 dark:hover:border-red-900/50 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap"
              title={t('logout')}
            >
              <i className="fas fa-sign-out-alt text-[11px]"></i>
              <span className="hidden sm:inline">{t('logout')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-5xl mx-auto w-full py-6 sm:py-10 space-y-6 flex-1">
        {/* Welcome Banner */}
        <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#c2410c] dark:text-[#fb923c]">
              {portalSubtitle}
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-neutral-900 dark:text-[#ffffff] truncate">
              {displayName
                ? `${isIt ? 'Ciao' : 'Welcome back'}, ${displayName}`
                : isIt
                  ? 'Area Personale'
                  : 'Personal Area'}
            </h1>
            {(() => {
              const formatCatValue = (raw: string): string => {
                const up = raw.trim().toUpperCase();
                if (!up || up === 'N/D' || up === 'ND' || up === '-') return '';
                if (up === 'ECCELLENZA' || up === 'E' || up === 'ECC') return 'E';
                if (up.includes('PRIMA') || up === '1' || up === '1^' || up === '1*' || up === '1ª' || up === '1°') return '1ª';
                if (up.includes('SECONDA') || up === '2' || up === '2^' || up === '2*' || up === '2ª' || up === '2°') return '2ª';
                if (up.includes('TERZA') || up === '3' || up === '3^' || up === '3*' || up === '3ª' || up === '3°') return '3ª';
                if (up.startsWith('CACC') || up === 'CA') return isIt ? 'Cacciatore' : 'Hunter';
                if (up.startsWith('AMAT') || up === 'AM') return isIt ? 'Amatore' : 'Amateur';
                return up;
              };

              const singleLabel = user?.is_cacciatore
                ? isIt ? 'Cacciatore' : 'Hunter'
                : user?.is_amatore
                  ? isIt ? 'Amatore' : 'Amateur'
                  : '';

              const entries: { disc: string; cat: string }[] = [];
              if (!singleLabel && typeof user?.discipline_categories === 'string' && user.discipline_categories.trim()) {
                const seen = new Set<string>();
                for (const token of user.discipline_categories.trim().split(/[\s,]+/)) {
                  const [discRaw, catRaw] = token.split(':');
                  const disc = (discRaw || '').trim().toUpperCase();
                  const cat = formatCatValue(catRaw || '');
                  if (!disc || !cat || seen.has(disc)) continue;
                  seen.add(disc);
                  entries.push({ disc, cat });
                }
                entries.sort((a, b) => a.disc.localeCompare(b.disc));
              }

              if (!user?.society && !singleLabel && entries.length === 0) return null;

              const shouldCollapseMobile = !singleLabel && entries.length > 2;

              return (
                <div className="pt-1 space-y-1.5">
                  {user?.society && (
                    <div className="text-xs text-neutral-500 dark:text-neutral-400">
                      {user.society}
                    </div>
                  )}
                  {(singleLabel || entries.length > 0) && (
                    <>
                      {shouldCollapseMobile && (
                        <button
                          type="button"
                          onClick={() => setCategoriesExpanded((prev) => !prev)}
                          aria-expanded={categoriesExpanded}
                          className="sm:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700/80 text-[11px] font-bold text-neutral-700 dark:text-neutral-200 active:scale-[0.98] transition-transform"
                        >
                          <i className="fas fa-layer-group text-[10px] text-[#c2410c] dark:text-[#fb923c]"></i>
                          <span>
                            {categoriesExpanded
                              ? isIt
                                ? 'Nascondi categorie'
                                : 'Hide categories'
                              : isIt
                                ? `Categorie (${entries.length})`
                                : `Categories (${entries.length})`}
                          </span>
                          <i
                            className={`fas fa-chevron-down text-[9px] text-neutral-400 transition-transform duration-200 ${
                              categoriesExpanded ? 'rotate-180' : ''
                            }`}
                          ></i>
                        </button>
                      )}
                      <div
                        className={`${
                          shouldCollapseMobile && !categoriesExpanded ? 'hidden sm:flex' : 'flex'
                        } flex-wrap items-center gap-1.5`}
                      >
                        {singleLabel ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700/80 text-[11px] font-bold text-neutral-700 dark:text-neutral-200">
                            {singleLabel}
                          </span>
                        ) : (
                          entries.map(({ disc, cat }) => (
                            <span
                              key={disc}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700/80 text-[11px] leading-tight tabular-nums"
                            >
                              <span className="font-semibold text-neutral-500 dark:text-neutral-400">
                                {disc}
                              </span>
                              <span className="font-black text-[#c2410c] dark:text-[#fb923c]">
                                {cat}
                              </span>
                            </span>
                          ))
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })()}
          </div>

          {user?.role !== 'society' && hasSectionAccess(appSettings, 'le_tue_gare', user) && (
            <button
              type="button"
              onClick={() => onNavigate('new')}
              className="min-h-[42px] px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-[#ffffff] text-xs font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <i className="fas fa-plus text-[11px]"></i>
              <span>{isIt ? 'Nuova gara / allenamento' : 'New competition / practice'}</span>
            </button>
          )}
        </div>

        {/* Navigation Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
          {filteredButtons.map((btn, idx) => (
            <button
              key={`${btn.id}-${idx}`}
              type="button"
              onClick={() => onNavigate(btn.id, btn.tab)}
              className="group bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/60 dark:hover:border-orange-500/60 rounded-2xl p-4 sm:p-5 flex items-center gap-4 text-left transition-all active:scale-[0.99]"
            >
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center text-base shrink-0 transition-colors ${
                  btn.primary
                    ? 'bg-orange-600 text-[#ffffff]'
                    : 'bg-orange-600/10 text-[#c2410c] dark:bg-orange-500/15 dark:text-[#fb923c] border border-orange-500/20'
                }`}
              >
                <i className={`fas ${btn.icon}`}></i>
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm sm:text-base font-bold text-neutral-900 dark:text-[#ffffff] group-hover:text-[#c2410c] dark:group-hover:text-[#fb923c] transition-colors truncate">
                  {btn.label}
                </div>
                <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 line-clamp-1">
                  {btn.description}
                </div>
              </div>
              <i className="fas fa-chevron-right text-xs text-neutral-300 dark:text-neutral-600 group-hover:text-[#c2410c] dark:group-hover:text-[#fb923c] group-hover:translate-x-0.5 transition-all shrink-0"></i>
            </button>
          ))}
        </div>
      </div>

      {/* Subtle Footer */}
      <footer className="mt-auto w-full">
        <div className="max-w-5xl mx-auto border-t border-neutral-200 dark:border-neutral-800 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
          <span>{t('copyright_notice').replace('{year}', String(new Date().getFullYear()))}</span>
          <div className="flex flex-wrap items-center gap-4">
            {(Boolean(getSectionConfig(appSettings, 'privacy_policy').globalEnabled) || user?.role === 'admin') && (
              <button
                type="button"
                onClick={() => onNavigate('privacy')}
                className="font-semibold text-neutral-600 dark:text-neutral-300 hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
              >
                {isIt ? 'Privacy Policy' : 'Privacy Policy'}
              </button>
            )}
            {(Boolean(getSectionConfig(appSettings, 'terms_of_service').globalEnabled) || user?.role === 'admin') && (
              <button
                type="button"
                onClick={() => onNavigate('terms')}
                className="font-semibold text-neutral-600 dark:text-neutral-300 hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
              >
                {isIt ? "Termini d'uso" : 'Terms of Service'}
              </button>
            )}
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('clay-tracker-logout'))}
              className="font-semibold text-neutral-600 dark:text-neutral-300 hover:text-red-600 dark:hover:text-red-400"
            >
              {t('logout')}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default HomePage;
