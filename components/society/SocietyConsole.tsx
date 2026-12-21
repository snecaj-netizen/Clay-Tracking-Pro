import React, { useState, useEffect, useCallback, useRef, lazy, Suspense, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { AdminProvider, useAdmin } from '../../contexts/AdminContext';
import { useUI } from '../../contexts/UIContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { Competition, Cartridge, CartridgeType, AppData, getDisciplineAcronym } from '../../types';
import { generatePortalFlyer } from '../../lib/pdfUtils';
import { compressImage } from '../../lib/imageCompressor';
import { hasSectionAccess, SectionKey } from '../../lib/sectionAccess';

import HallOfFame from '../HallOfFame';
import ShareCard from '../ShareCard';
import FitavScoreSheet from '../FitavScoreSheet';
import FAQSection from '../FAQSection';
import ExpandingFAB from '../ExpandingFAB';

const EventsManager = lazy(() => import('../EventsManager'));
const UserManagement = lazy(() => import('../admin/UserManagement'));
const ResultsManagement = lazy(() => import('../admin/ResultsManagement'));
const TeamManagement = lazy(() => import('../admin/TeamManagement'));
const SocietyManagement = lazy(() => import('../admin/SocietyManagement'));
const RegionalChampionships = lazy(() =>
  import('../admin/RegionalChampionships').then((m) => ({ default: m.RegionalChampionships }))
);
const AICoachPage = lazy(() => import('../AICoachPage'));

export type SocietyConsoleTab =
  | 'overview'
  | 'events'
  | 'results'
  | 'regional-championships'
  | 'users'
  | 'societies'
  | 'team'
  | 'halloffame'
  | 'coach'
  | 'portal'
  | 'profile';

interface NavGroup {
  label: string;
  items: {
    id: SocietyConsoleTab;
    label: string;
    icon: string;
    sectionKey?: SectionKey | SectionKey[];
  }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Panoramica',
    items: [{ id: 'overview', label: 'Dashboard Società', icon: 'fa-chart-line' }],
  },
  {
    label: 'Gare & Competizioni',
    items: [
      { id: 'events', label: 'Gare & Calendario', icon: 'fa-calendar-alt', sectionKey: 'society_gare' },
      { id: 'results', label: 'Gestisci Gare', icon: 'fa-tasks', sectionKey: ['society_gare', 'gare_risultati'] },
      { id: 'regional-championships', label: 'Campionati Regionali', icon: 'fa-award', sectionKey: 'gare_regionali' },
    ],
  },
  {
    label: 'Anagrafiche & Gruppi',
    items: [
      { id: 'users', label: 'Tiratori Società', icon: 'fa-users', sectionKey: 'society_shooters' },
      { id: 'societies', label: 'Società TAV', icon: 'fa-shield-alt' },
      { id: 'team', label: 'Squadre', icon: 'fa-users-cog', sectionKey: 'society_teams' },
      { id: 'halloffame', label: 'Hall of Fame', icon: 'fa-medal', sectionKey: 'society_halloffame' },
    ],
  },
  {
    label: 'Strumenti & Portale',
    items: [
      { id: 'coach', label: 'AI Coach', icon: 'fa-robot', sectionKey: 'ai_coach' },
      { id: 'portal', label: 'Portale Risultati Live', icon: 'fa-external-link-alt', sectionKey: 'public_portal' },
    ],
  },
  {
    label: 'Account & Sistema',
    items: [{ id: 'profile', label: 'Profilo & Sistema', icon: 'fa-user-cog' }],
  },
];

export function normalizeSocietyConsoleTab(rawTab?: string | null): SocietyConsoleTab {
  if (!rawTab) return 'overview';
  switch (rawTab) {
    case 'settings':
    case 'system':
    case 'settings-tab':
      return 'profile';
    case 'event-results':
      return 'results';
    case 'regionali':
      return 'regional-championships';
    case 'overview':
    case 'events':
    case 'results':
    case 'regional-championships':
    case 'users':
    case 'societies':
    case 'team':
    case 'halloffame':
    case 'coach':
    case 'portal':
    case 'profile':
      return rawTab;
    default:
      return 'overview';
  }
}

interface SocietyConsoleProps {
  user: any;
  token: string;
  competitions: Competition[];
  cartridges: Cartridge[];
  cartridgeTypes: CartridgeType[];
  societies?: any[];
  onImport: (data: AppData) => void;
  onEditCompetition?: (comp?: Competition, userId?: number) => void;
  onDeleteCompetition?: (id: string) => Promise<boolean | void> | void;
  onNavigate?: (view: any, tab?: string) => void;
  onLogout?: () => void;
  initialTab?: string | null;
  initialEventViewMode?: 'list' | 'calendar' | 'results' | 'managed' | null;
  onUserUpdate?: (user: any) => void;
  appSettings?: any;
  onSettingsUpdate?: () => void;
  onRefresh?: () => void;
  prefillTeam?: any;
  onPrefillTeamUsed?: () => void;
  onTabChange?: (tab: SocietyConsoleTab) => void;
}

const SectionLoader = () => (
  <div className="flex items-center justify-center py-20">
    <i className="fas fa-circle-notch fa-spin text-orange-500 text-2xl"></i>
  </div>
);

export const SocietyConsole: React.FC<SocietyConsoleProps> = (props) => {
  const initialMappedTab = normalizeSocietyConsoleTab(props.initialTab);
  return (
    <AdminProvider
      user={props.user}
      token={props.token}
      initialSocieties={props.societies}
      initialTab={initialMappedTab}
    >
      <SocietyConsoleInner {...props} initialMappedTab={initialMappedTab} />
    </AdminProvider>
  );
};

interface SocietyConsoleInnerProps extends SocietyConsoleProps {
  initialMappedTab: SocietyConsoleTab;
}

const SocietyConsoleInner: React.FC<SocietyConsoleInnerProps> = ({
  user: currentUser,
  token,
  competitions,
  cartridges,
  cartridgeTypes,
  onImport,
  onEditCompetition,
  onDeleteCompetition,
  onNavigate,
  onLogout,
  initialTab,
  initialMappedTab,
  onUserUpdate,
  appSettings,
  onRefresh,
  prefillTeam,
  onPrefillTeamUsed,
  onTabChange,
}) => {
  const { triggerToast, isHeaderVisible, setIsHeaderVisible } = useUI();
  const { language, t, setLanguage } = useLanguage();
  const {
    activeTab,
    setActiveTab,
    totalUsers,
    teams,
    societies,
    events,
    allResults,
    fetchAllResults,
    fetchUsers,
    showUserForm,
    setShowUserForm,
    setEditingUser,
    showTeamForm,
    setShowTeamForm,
    selectedTeamForSheet,
    setSelectedTeamForSheet,
    selectedTeamSheetAction,
    setSelectedTeamSheetAction,
    shareData,
    setShareData,
    setNewTeamCompetitionName,
    setNewTeamDiscipline,
    setNewTeamSociety,
    setNewTeamDate,
    setNewTeamLocation,
    setNewTeamTargets,
    personalNotificationSettings,
    updatePersonalNotificationSettings,
    setSociety,
    setRole,
  } = useAdmin();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [eventsNewTrigger, setEventsNewTrigger] = useState(0);
  const [hideEventsFab, setHideEventsFab] = useState(false);
  const [resultsMode, setResultsMode] = useState<'events' | 'individual'>('events');
  const [stats, setStats] = useState({ users: 0, teams: 0 });
  const [isLightMode, setIsLightMode] = useState(() => {
    if (typeof document === 'undefined') return true;
    document.documentElement.classList.remove('dark');
    document.documentElement.classList.add('light-theme');
    localStorage.setItem('theme', 'light');
    return true;
  });

  // Profile State
  const [profileName, setProfileName] = useState(currentUser?.name || '');
  const [profileSurname, setProfileSurname] = useState(currentUser?.surname || '');
  const [profileEmail, setProfileEmail] = useState(currentUser?.email || '');
  const [profilePhone, setProfilePhone] = useState(currentUser?.phone || '');
  const [profileSociety, setProfileSociety] = useState(currentUser?.society || '');
  const [profileShooterCode, setProfileShooterCode] = useState(currentUser?.shooter_code || '');
  const [profileAvatar, setProfileAvatar] = useState(currentUser?.avatar || '');
  const [profileLanguage, setProfileLanguage] = useState(currentUser?.language || 'it');
  const [profilePassword, setProfilePassword] = useState('');
  const [showProfilePassword, setShowProfilePassword] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const backupFileInputRef = useRef<HTMLInputElement>(null);

  // Fetch society stats
  useEffect(() => {
    const fetchStats = async () => {
      try {
        const res = await fetch('/api/society/stats', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setStats({ users: data.users, teams: data.teams });
        }
      } catch {}
    };
    if (token) fetchStats();
  }, [token]);

  useEffect(() => {
    setActiveTab(normalizeSocietyConsoleTab(initialTab));
  }, [initialTab, setActiveTab]);

  useEffect(() => {
    if (prefillTeam) {
      setActiveTab('team');
      setShowTeamForm(true);
      setNewTeamCompetitionName(prefillTeam.competition_name || '');
      setNewTeamDiscipline(getDisciplineAcronym(prefillTeam.discipline || ''));
      setNewTeamSociety(prefillTeam.society || currentUser?.society || '');
      setNewTeamLocation(prefillTeam.location || '');
      setNewTeamDate(prefillTeam.date || '');
      setNewTeamTargets(prefillTeam.targets || 100);
      if (onPrefillTeamUsed) onPrefillTeamUsed();
    }
  }, [prefillTeam, onPrefillTeamUsed, setActiveTab, setShowTeamForm, setNewTeamCompetitionName, setNewTeamDiscipline, setNewTeamSociety, setNewTeamLocation, setNewTeamDate, setNewTeamTargets, currentUser]);

  useEffect(() => {
    if (currentUser) {
      setProfileName(currentUser.name || '');
      setProfileSurname(currentUser.surname || '');
      setProfileEmail(currentUser.email || '');
      setProfilePhone(currentUser.phone || '');
      setProfileSociety(currentUser.society || '');
      setProfileShooterCode(currentUser.shooter_code || '');
      setProfileAvatar(currentUser.avatar || '');
      setProfileLanguage(currentUser.language || 'it');
    }
  }, [currentUser]);

  const currentTab = (activeTab || initialMappedTab) as SocietyConsoleTab;

  // Filter accessible nav groups
  const filteredNavGroups = useMemo(() => {
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (!item.sectionKey) return true;
        if (Array.isArray(item.sectionKey)) {
          return item.sectionKey.some((k) => hasSectionAccess(appSettings, k, currentUser));
        }
        return hasSectionAccess(appSettings, item.sectionKey, currentUser);
      }),
    })).filter((group) => group.items.length > 0);
  }, [appSettings, currentUser]);

  const currentLocation = useMemo(() => {
    for (const group of NAV_GROUPS) {
      const item = group.items.find((i) => i.id === currentTab);
      if (item) return { groupLabel: group.label, itemLabel: item.label };
    }
    return { groupLabel: 'Panoramica', itemLabel: 'Dashboard Società' };
  }, [currentTab]);

  useEffect(() => {
    setIsHeaderVisible(true);
  }, [setIsHeaderVisible]);

  useEffect(() => {
    const root = document.documentElement;
    if (isHeaderVisible) {
      root.style.setProperty('--header-top', '64px');
      root.style.setProperty('--header-translate', '0px');
    } else {
      root.style.setProperty('--header-top', '0px');
      root.style.setProperty('--header-translate', '-64px');
    }
  }, [isHeaderVisible]);

  const handleSelectTab = useCallback(
    (tab: SocietyConsoleTab) => {
      setActiveTab(tab);
      onTabChange?.(tab);
      setMobileMenuOpen(false);
      setIsHeaderVisible(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      try {
        const nextUrl = tab === 'overview' ? '/la-mia-societa' : `/la-mia-societa?tab=${tab}`;
        window.history.replaceState({ ...(window.history.state || {}), view: 'la-mia-societa', tab }, '', nextUrl);
      } catch {}
    },
    [setActiveTab, setIsHeaderVisible, onTabChange]
  );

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

  const copyPortalLink = () => {
    const portalUrl = `${window.location.origin}/portal`;
    navigator.clipboard
      .writeText(portalUrl)
      .then(() => {
        triggerToast(t('portal_link_copied') || 'Link portale copiato', 'success');
      })
      .catch(() => {});
  };

  const handlePortalPreview = async () => {
    try {
      const portalUrl = 'tinyurl.com/risultatilive';
      const societyName = currentUser?.society || 'Società TAV';
      const doc = await generatePortalFlyer(societyName, portalUrl, language as 'it' | 'en');
      const pdfBlob = doc.output('blob');
      const pdfUrl = URL.createObjectURL(pdfBlob);
      window.open(pdfUrl, '_blank');
      triggerToast(t('pdf_generated_success') || 'PDF generato', 'success');
    } catch {
      triggerToast(t('pdf_generation_error') || 'Errore generazione PDF', 'error');
    }
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImage(file, 200, 200, 0.7);
      setProfileAvatar(compressed);
    } catch {
      const reader = new FileReader();
      reader.onloadend = () => setProfileAvatar(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const handleExportPersonal = () => {
    const data: AppData = { competitions, cartridges, cartridgeTypes };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `clay_performance_society_backup_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    triggerToast('Backup dati esportato', 'success');
  };

  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    try {
      const res = await fetch('/api/user/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        credentials: 'include',
        body: JSON.stringify({
          name: profileName,
          surname: profileSurname,
          email: profileEmail,
          phone: profilePhone || undefined,
          society: profileSociety,
          shooter_code: profileShooterCode,
          avatar: profileAvatar,
          language: profileLanguage,
          password: profilePassword || undefined,
        }),
      });
      if (!res.ok) throw new Error('Errore durante aggiornamento profilo');
      triggerToast('Profilo società aggiornato', 'success');
      fetchUsers(undefined, true);
      onUserUpdate?.({
        ...currentUser,
        name: profileName,
        surname: profileSurname,
        email: profileEmail,
        phone: profilePhone,
        society: profileSociety,
        shooter_code: profileShooterCode,
        avatar: profileAvatar,
        language: profileLanguage,
      });
      setLanguage(profileLanguage, true);
      setProfilePassword('');
    } catch (err: any) {
      triggerToast(err.message || 'Errore aggiornamento profilo', 'error');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const renderContextualAction = () => {
    if (currentTab === 'users' && hasSectionAccess(appSettings, 'society_shooters', currentUser)) {
      return (
        <button
          type="button"
          onClick={() => {
            if (showUserForm) {
              setShowUserForm(false);
              setEditingUser(null);
            } else {
              setEditingUser(null);
              setSociety(currentUser?.society || '');
              setRole('user');
              setShowUserForm(true);
            }
          }}
          className="px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 flex items-center gap-2"
        >
          <i className={`fas ${showUserForm ? 'fa-times' : 'fa-user-plus'}`}></i>
          <span>{showUserForm ? 'Chiudi Modulo' : 'Nuovo Tiratore'}</span>
        </button>
      );
    }
    if (currentTab === 'team' && hasSectionAccess(appSettings, 'society_teams', currentUser)) {
      return (
        <button
          type="button"
          onClick={() => {
            if (showTeamForm) {
              setShowTeamForm(false);
            } else {
              setNewTeamSociety(currentUser?.society || '');
              setShowTeamForm(true);
            }
          }}
          className="px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 flex items-center gap-2"
        >
          <i className={`fas ${showTeamForm ? 'fa-times' : 'fa-plus'}`}></i>
          <span>{showTeamForm ? 'Chiudi Modulo' : 'Nuova Squadra'}</span>
        </button>
      );
    }
    return null;
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#ffffff] dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100">
      <div className="h-16 px-5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <img src="/icon.svg" alt="Clay Performance" className="w-9 h-9 rounded-xl shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-extrabold tracking-tight text-neutral-900 dark:text-[#ffffff] truncate">
              Console <span className="text-[#c2410c] dark:text-[#fb923c]">Società</span>
            </div>
            <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 truncate">
              {currentUser?.society || 'Gestione Club TAV'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden w-8 h-8 rounded-lg flex items-center justify-center text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          aria-label="Chiudi menu"
        >
          <i className="fas fa-times text-xs"></i>
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5 custom-scrollbar">
        {filteredNavGroups.map((group) => (
          <div key={group.label}>
            <div className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = currentTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTab(item.id)}
                    className={`group w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors text-left ${
                      isActive
                        ? 'bg-orange-600 text-white'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] hover:bg-neutral-100 dark:hover:bg-neutral-900'
                    }`}
                  >
                    <i
                      className={`fas ${item.icon} w-4 text-center transition-colors ${
                        isActive
                          ? 'text-white'
                          : 'text-neutral-400 dark:text-neutral-500 group-hover:text-orange-600 dark:group-hover:text-orange-400'
                      }`}
                    ></i>
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2 shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-900 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-xs font-medium text-neutral-700 dark:text-neutral-300 transition-colors"
            title={isLightMode ? 'Tema scuro' : 'Tema chiaro'}
          >
            <i className={`fas ${isLightMode ? 'fa-moon' : 'fa-sun'} text-orange-600 dark:text-orange-400`}></i>
            <span>{isLightMode ? 'Scuro' : 'Chiaro'}</span>
          </button>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-900 hover:bg-red-50 dark:hover:bg-red-950/60 border border-neutral-200 dark:border-neutral-800 hover:border-red-200 dark:hover:border-red-900/60 text-xs font-medium text-red-600 dark:text-red-400 transition-colors"
            >
              <i className="fas fa-sign-out-alt"></i>
              <span>Esci</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-neutral-200 dark:border-neutral-800 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-[1300] flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full border-r border-neutral-200 dark:border-neutral-800 z-10 shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Shell */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        <header
          className={`fixed top-0 left-0 lg:left-64 right-0 h-16 border-b border-neutral-200 dark:border-neutral-800 bg-[#ffffff]/95 dark:bg-neutral-950/95 backdrop-blur-md z-[1100] px-2.5 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4 transition-transform duration-300 ${
            !isHeaderVisible ? '-translate-y-full' : 'translate-y-0'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-900 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-[#ffffff] flex items-center justify-center shrink-0 transition-colors"
              aria-label="Apri menu console"
            >
              <i className="fas fa-bars text-sm"></i>
            </button>

            <nav className="flex items-center gap-2 text-xs min-w-0" aria-label="Breadcrumb">
              <span className="hidden sm:inline font-medium text-neutral-500 dark:text-neutral-400">Console Società</span>
              <span className="hidden sm:inline text-neutral-300 dark:text-neutral-700">/</span>
              <span className="hidden md:inline font-medium text-neutral-500 dark:text-neutral-400">
                {currentLocation.groupLabel}
              </span>
              <span className="hidden md:inline text-neutral-300 dark:text-neutral-700">/</span>
              <span className="font-bold text-neutral-900 dark:text-[#ffffff] truncate">{currentLocation.itemLabel}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {renderContextualAction()}
          </div>
        </header>

        <main className="flex-1 px-4 pt-20 pb-24 sm:px-6 sm:pt-20 sm:pb-24 lg:px-8 lg:pt-20 lg:pb-24 max-w-7xl w-full mx-auto">
          {currentTab === 'overview' && (
            <div className="space-y-8">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-black text-white uppercase tracking-tight flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-orange-600/20 text-orange-500 flex items-center justify-center text-lg shrink-0">
                      <i className="fas fa-chart-line"></i>
                    </div>
                    <span>Dashboard · {currentUser?.society || 'Club'}</span>
                  </h1>
                  <p className="text-slate-500 text-sm font-medium mt-1">
                    Panoramica di tiratori iscritti, squadre attive e gare gestite dal tuo circolo.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handlePortalPreview}
                    className="px-4 py-2.5 rounded-2xl bg-indigo-500/10 hover:bg-indigo-600 text-indigo-500 hover:text-[#ffffff] border border-indigo-500/30 text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2"
                  >
                    <i className="fas fa-file-pdf"></i>
                    <span>Locandina QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={copyPortalLink}
                    className="px-4 py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2"
                  >
                    <i className="fas fa-copy text-orange-500"></i>
                    <span>Copia Link Portale</span>
                  </button>
                </div>
              </div>

              {/* KPI Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
                <button
                  type="button"
                  onClick={() => handleSelectTab('users')}
                  className="bg-slate-900/50 border border-slate-800 hover:border-orange-500/40 rounded-2xl sm:rounded-3xl p-4 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Tiratori Società</div>
                  <div className="text-2xl font-black text-white mt-1.5 tabular-nums">
                    {stats.users || totalUsers}
                  </div>
                  <div className="text-[10px] text-orange-500 mt-2 font-black uppercase tracking-wider">Gestisci tiratori</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectTab('team')}
                  className="bg-slate-900/50 border border-slate-800 hover:border-orange-500/40 rounded-2xl sm:rounded-3xl p-4 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Squadre Attive</div>
                  <div className="text-2xl font-black text-white mt-1.5 tabular-nums">
                    {stats.teams || teams.length}
                  </div>
                  <div className="text-[10px] text-orange-500 mt-2 font-black uppercase tracking-wider">Gestisci squadre</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectTab('events')}
                  className="bg-slate-900/50 border border-slate-800 hover:border-orange-500/40 rounded-2xl sm:rounded-3xl p-4 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Gare Gestite</div>
                  <div className="text-2xl font-black text-white mt-1.5 tabular-nums">
                    {events.filter((e) => e.location === currentUser?.society).length}
                  </div>
                  <div className="text-[10px] text-orange-500 mt-2 font-black uppercase tracking-wider">Vai alle gare</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectTab('results')}
                  className="bg-slate-900/50 border border-slate-800 hover:border-orange-500/40 rounded-2xl sm:rounded-3xl p-4 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Risultati Registrati</div>
                  <div className="text-2xl font-black text-white mt-1.5 tabular-nums">
                    {allResults.length}
                  </div>
                  <div className="text-[10px] text-orange-500 mt-2 font-black uppercase tracking-wider">Consulta classifiche</div>
                </button>
              </div>

              {/* Quick Tools */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-5">
                <button
                  type="button"
                  onClick={() => handleSelectTab('events')}
                  className="bg-slate-900/50 border border-slate-800 hover:border-orange-500/40 rounded-2xl sm:rounded-3xl p-5 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-sm font-black text-white uppercase tracking-tight">Gare &amp; Calendario</div>
                  <p className="text-xs text-slate-500 font-medium mt-1.5">
                    Gestisci le competizioni ospitate dalla società e crea nuove squadre.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectTab('users')}
                  className="bg-slate-900/50 border border-slate-800 hover:border-orange-500/40 rounded-2xl sm:rounded-3xl p-5 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-sm font-black text-white uppercase tracking-tight">Anagrafica Tiratori</div>
                  <p className="text-xs text-slate-500 font-medium mt-1.5">
                    Consulta i tiratori della tua società e sincronizza le categorie FITAV.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectTab('profile')}
                  className="bg-slate-900/50 border border-slate-800 hover:border-orange-500/40 rounded-2xl sm:rounded-3xl p-5 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-sm font-black text-white uppercase tracking-tight">Profilo &amp; Backup Dati</div>
                  <p className="text-xs text-slate-500 font-medium mt-1.5">
                    Aggiorna i contatti del circolo ed esporta o importa backup JSON.
                  </p>
                </button>
              </div>
            </div>
          )}

          {currentTab === 'events' && hasSectionAccess(appSettings, 'society_gare', currentUser) && (
            <Suspense fallback={<SectionLoader />}>
              <EventsManager
                user={currentUser}
                token={token}
                societies={societies}
                appSettings={appSettings}
                restrictToSociety={false}
                hideManagementInSwitcher={true}
                isSubPage={false}
                newEventTrigger={eventsNewTrigger}
                onToggleFAB={setHideEventsFab}
                onRefresh={onRefresh}
                onCreateTeam={(ev) => {
                  handleSelectTab('team');
                  setShowTeamForm(true);
                  setNewTeamCompetitionName(ev.name || '');
                  setNewTeamDiscipline(getDisciplineAcronym(ev.discipline || ''));
                  setNewTeamSociety(currentUser?.society || ev.location || '');
                  setNewTeamDate(
                    ev.start_date
                      ? ev.start_date.split('T')[0]
                      : new Date().toISOString().split('T')[0]
                  );
                }}
              />
            </Suspense>
          )}

          {currentTab === 'results' &&
            (hasSectionAccess(appSettings, 'society_gare', currentUser) ||
              hasSectionAccess(appSettings, 'gare_risultati', currentUser)) && (
              <div className="space-y-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl sm:text-2xl font-black text-white uppercase tracking-tight flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-orange-600/20 text-orange-500 flex items-center justify-center text-lg shrink-0">
                        <i className="fas fa-tasks"></i>
                      </div>
                      <span>Gestisci Gare</span>
                    </h2>
                    <p className="text-slate-500 text-sm font-medium mt-1">
                      Gestisci le gare della tua società: iscrizioni, ordini di tiro, classifiche e pubblicazione sul portale.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 sm:flex w-full sm:w-auto items-center gap-1 p-1 bg-slate-900/60 border border-slate-800 rounded-xl shrink-0">
                    <button
                      type="button"
                      onClick={() => setResultsMode('events')}
                      className={`px-3 sm:px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap ${
                        resultsMode === 'events'
                          ? 'bg-orange-600 text-[#ffffff] shadow-sm'
                          : 'text-slate-500 hover:text-orange-500'
                      }`}
                    >
                      Gestione Gare
                    </button>
                    <button
                      type="button"
                      onClick={() => setResultsMode('individual')}
                      className={`px-3 sm:px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap ${
                        resultsMode === 'individual'
                          ? 'bg-orange-600 text-[#ffffff] shadow-sm'
                          : 'text-slate-500 hover:text-orange-500'
                      }`}
                    >
                      Risultati Tiratori
                    </button>
                  </div>
                </div>

                <Suspense fallback={<SectionLoader />}>
                  {resultsMode === 'events' ? (
                    <EventsManager
                      user={currentUser}
                      token={token}
                      initialViewMode="managed"
                      restrictToSociety={true}
                      hideHeader={true}
                      hideViewSwitcher={true}
                      societies={societies}
                      appSettings={appSettings}
                      isSubPage={false}
                      onRefresh={onRefresh}
                    />
                  ) : hasSectionAccess(appSettings, 'society_results_rte', currentUser) ? (
                    <ResultsManagement
                      currentUser={currentUser}
                      token={token}
                      onEditCompetition={onEditCompetition}
                      onDeleteCompetition={onDeleteCompetition}
                    />
                  ) : (
                    <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 sm:p-8 text-center space-y-3">
                      <div className="w-12 h-12 rounded-xl bg-orange-600/15 border border-orange-500/30 text-[#c2410c] dark:text-[#fb923c] flex items-center justify-center mx-auto">
                        <i className="fas fa-lock text-lg"></i>
                      </div>
                      <h3 className="text-base font-bold text-neutral-900 dark:text-[#ffffff]">
                        Funzionalità riservata al Piano Pro
                      </h3>
                      <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 max-w-md mx-auto leading-relaxed">
                        Il piano Base gratuito include la scheda campo, l&apos;inserimento gare in calendario e l&apos;elenco dei tiratori con dati di tesseramento. Contatta l&apos;amministratore per abilitare i risultati dei tiratori, l&apos;indice RTE e la dashboard analitica.
                      </p>
                    </div>
                  )}
                </Suspense>
              </div>
            )}

          {currentTab === 'regional-championships' &&
            hasSectionAccess(appSettings, 'gare_regionali', currentUser) && (
              <Suspense fallback={<SectionLoader />}>
                <RegionalChampionships user={currentUser} token={token} />
              </Suspense>
            )}

          {currentTab === 'users' && hasSectionAccess(appSettings, 'society_shooters', currentUser) && (
            <Suspense fallback={<SectionLoader />}>
              <UserManagement
                currentUser={currentUser}
                token={token}
                onUserUpdate={onUserUpdate}
              />
            </Suspense>
          )}

          {currentTab === 'societies' && (
            <Suspense fallback={<SectionLoader />}>
              <SocietyManagement
                currentUser={currentUser}
                token={token}
                readOnly={true}
              />
            </Suspense>
          )}

          {currentTab === 'team' && hasSectionAccess(appSettings, 'society_teams', currentUser) && (
            <Suspense fallback={<SectionLoader />}>
              <TeamManagement
                currentUser={currentUser}
                token={token}
                fetchAllResults={fetchAllResults}
              />
            </Suspense>
          )}

          {currentTab === 'halloffame' &&
            hasSectionAccess(appSettings, 'society_halloffame', currentUser) && (
              <HallOfFame user={currentUser} token={token} />
            )}

          {currentTab === 'coach' && hasSectionAccess(appSettings, 'ai_coach', currentUser) && (
            <Suspense fallback={<SectionLoader />}>
              <AICoachPage competitions={competitions} cartridges={cartridges} user={currentUser} />
            </Suspense>
          )}

          {currentTab === 'portal' && hasSectionAccess(appSettings, 'public_portal', currentUser) && (
            <div className="space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-black text-white uppercase tracking-tight flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-orange-600/20 text-orange-500 flex items-center justify-center text-lg shrink-0">
                      <i className="fas fa-external-link-alt"></i>
                    </div>
                    <span>Portale Risultati Live</span>
                  </h2>
                  <p className="text-slate-500 text-sm font-medium mt-1">
                    Strumenti rapidi per aprire, condividere o stampare la locandina QR del portale pubblico.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-6">
                <div className="bg-green-500/5 border border-green-500/30 rounded-2xl sm:rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-5 shadow-lg shadow-green-500/5">
                  <div>
                    <h3 className="text-lg font-black text-white uppercase tracking-tight leading-tight">Apri Portale Live</h3>
                    <p className="text-xs text-slate-500 font-medium mt-2">
                      Visualizza le classifiche live pubbliche come appaiono ai visitatori.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate?.('public-portal')}
                    className="w-full py-3 px-4 rounded-2xl bg-green-600 hover:bg-green-500 text-[#ffffff] text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2 shadow-lg shadow-green-600/20"
                  >
                    <i className="fas fa-external-link-alt"></i>
                    <span>Apri Portale</span>
                  </button>
                </div>

                <div className="bg-slate-900/50 border border-slate-800 hover:border-slate-700 rounded-2xl sm:rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-5 transition-all duration-300">
                  <div>
                    <h3 className="text-lg font-black text-white uppercase tracking-tight leading-tight">Copia Link Pubblico</h3>
                    <p className="text-xs text-slate-500 font-medium mt-2">
                      Copia negli appunti l&apos;indirizzo diretto del portale risultati.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={copyPortalLink}
                    className="w-full py-3 px-4 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2"
                  >
                    <i className="fas fa-copy text-orange-500"></i>
                    <span>Copia URL (/portal)</span>
                  </button>
                </div>

                <div className="bg-slate-900/50 border border-slate-800 hover:border-slate-700 rounded-2xl sm:rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-5 transition-all duration-300">
                  <div>
                    <h3 className="text-lg font-black text-white uppercase tracking-tight leading-tight">Locandina PDF / QR</h3>
                    <p className="text-xs text-slate-500 font-medium mt-2">
                      Genera la locandina stampabile da esporre nei campi di tiro.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handlePortalPreview}
                    className="w-full py-3 px-4 rounded-2xl bg-indigo-500/10 hover:bg-indigo-600 text-indigo-500 hover:text-[#ffffff] border border-indigo-500/30 text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2"
                  >
                    <i className="fas fa-file-pdf"></i>
                    <span>Genera PDF Locandina</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {currentTab === 'profile' && (
            <div className="space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-black text-white uppercase tracking-tight flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-orange-600/20 text-orange-500 flex items-center justify-center text-lg shrink-0">
                      <i className="fas fa-user-cog"></i>
                    </div>
                    <span>Profilo Società &amp; Sistema</span>
                  </h2>
                  <p className="text-slate-500 text-sm font-medium mt-1">
                    Gestisci il profilo del circolo, notifiche, guida installazione e backup JSON.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <form
                  onSubmit={handleProfileUpdate}
                  className="lg:col-span-2 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 space-y-5"
                >
                  <div className="flex items-center gap-4">
                    <div className="relative group shrink-0">
                      <div className="w-16 h-16 rounded-2xl bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 overflow-hidden flex items-center justify-center">
                        {profileAvatar ? (
                          <img src={profileAvatar} alt="Avatar" className="w-full h-full object-cover" />
                        ) : (
                          <i className="fas fa-building text-2xl text-neutral-400 dark:text-neutral-500"></i>
                        )}
                      </div>
                      <label className="absolute inset-0 flex items-center justify-center bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity rounded-2xl cursor-pointer">
                        <i className="fas fa-camera text-white text-sm"></i>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handleAvatarChange}
                        />
                      </label>
                    </div>
                    <div>
                      <div className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">
                        {currentUser?.society || 'Società'}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400">{currentUser?.email}</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400 block mb-1.5">
                        Nome Referente / Club
                      </label>
                      <input
                        type="text"
                        value={profileName}
                        onChange={(e) => setProfileName(e.target.value)}
                        className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400 block mb-1.5">
                        Cognome Referente
                      </label>
                      <input
                        type="text"
                        value={profileSurname}
                        onChange={(e) => setProfileSurname(e.target.value)}
                        className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400 block mb-1.5">
                        Email
                      </label>
                      <input
                        type="email"
                        value={profileEmail}
                        onChange={(e) => setProfileEmail(e.target.value)}
                        className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400 block mb-1.5">
                        Telefono
                      </label>
                      <input
                        type="tel"
                        value={profilePhone}
                        onChange={(e) => setProfilePhone(e.target.value)}
                        className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400 block mb-1.5">
                        Nome Società TAV
                      </label>
                      <input
                        type="text"
                        value={profileSociety}
                        onChange={(e) => setProfileSociety(e.target.value)}
                        className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400 block mb-1.5">
                        Nuova Password (opzionale)
                      </label>
                      <div className="relative">
                        <input
                          type={showProfilePassword ? 'text' : 'password'}
                          value={profilePassword}
                          onChange={(e) => setProfilePassword(e.target.value)}
                          placeholder="Lascia vuoto per non cambiare"
                          className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 pr-10 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowProfilePassword((v) => !v)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]"
                        >
                          <i className={`fas ${showProfilePassword ? 'fa-eye-slash' : 'fa-eye'} text-xs`}></i>
                        </button>
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400 block mb-1.5">
                        Lingua Interfaccia
                      </label>
                      <select
                        value={profileLanguage}
                        onChange={(e) => setProfileLanguage(e.target.value)}
                        className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none"
                      >
                        <option value="it">Italiano</option>
                        <option value="en">English</option>
                      </select>
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={isSavingProfile}
                      className="px-6 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 dark:hover:bg-orange-500 text-white text-xs font-bold transition-colors disabled:opacity-60"
                    >
                      {isSavingProfile ? 'Salvataggio...' : 'Salva Profilo'}
                    </button>
                  </div>
                </form>

                <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 space-y-4 h-fit">
                  <div>
                    <h3 className="text-base font-bold text-neutral-900 dark:text-[#ffffff]">Notifiche Personali</h3>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
                      Controlla la ricezione delle notifiche push sul tuo account.
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-3 p-4 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl">
                    <div>
                      <div className="text-xs font-bold text-neutral-900 dark:text-[#ffffff]">Notifiche Globali</div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                        {personalNotificationSettings.global_enabled ? 'Attive' : 'Disattivate'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const next = {
                          ...personalNotificationSettings,
                          global_enabled: !personalNotificationSettings.global_enabled,
                        };
                        try {
                          await updatePersonalNotificationSettings(next);
                          triggerToast('Preferenze notifiche aggiornate', 'success');
                        } catch {
                          triggerToast('Errore aggiornamento notifiche', 'error');
                        }
                      }}
                      className={`w-12 h-6 rounded-full transition-colors relative shrink-0 ${
                        personalNotificationSettings.global_enabled ? 'bg-emerald-600' : 'bg-neutral-300 dark:bg-neutral-700'
                      }`}
                    >
                      <span
                        className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${
                          personalNotificationSettings.global_enabled ? 'left-7' : 'left-1'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>

              {/* Backup & Ripristino JSON */}
              <section className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-neutral-900 dark:text-[#ffffff]">Backup &amp; Ripristino Dati (JSON)</h3>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                      Esporta o importa i dati delle gare e cartucce in formato JSON.
                    </p>
                  </div>
                  <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 tabular-nums">
                    {competitions.length} gare · {cartridges.length} cartucce
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={handleExportPersonal}
                    className="flex items-center justify-center gap-2.5 bg-neutral-100 dark:bg-neutral-950 hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-800 dark:text-[#ffffff] text-xs font-semibold py-3.5 px-4 rounded-xl border border-neutral-200 dark:border-neutral-800 transition-colors whitespace-nowrap"
                  >
                    <i className="fas fa-file-export text-orange-600 dark:text-orange-400"></i>
                    <span>Esporta Dati Delle Gare</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => backupFileInputRef.current?.click()}
                    className="flex items-center justify-center gap-2.5 bg-neutral-100 dark:bg-neutral-950 hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-800 dark:text-[#ffffff] text-xs font-semibold py-3.5 px-4 rounded-xl border border-neutral-200 dark:border-neutral-800 transition-colors whitespace-nowrap"
                  >
                    <i className="fas fa-file-import text-blue-600 dark:text-blue-400"></i>
                    <span>Importa Backup JSON</span>
                  </button>

                  <input
                    type="file"
                    ref={backupFileInputRef}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = (re) => {
                        try {
                          const json = JSON.parse(re.target?.result as string);
                          if (json && typeof json === 'object') {
                            onImport(json);
                          } else {
                            triggerToast('File JSON non valido', 'error');
                          }
                        } catch {
                          triggerToast('File non valido o corrotto', 'error');
                        }
                      };
                      reader.readAsText(file);
                      e.target.value = '';
                    }}
                    accept=".json"
                    className="hidden"
                  />
                </div>
              </section>

              {/* FAQ & Installation Guide */}
              <div className="pt-4">
                <FAQSection role="society" />
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Portals */}
      {shareData && (
        <ShareCard
          competition={shareData.comp}
          societies={societies}
          user={shareData.user}
          onClose={() => setShareData(null)}
        />
      )}
      {selectedTeamForSheet &&
        createPortal(
          <FitavScoreSheet
            teams={[selectedTeamForSheet]}
            event={events.find((ev) => String(ev.id) === String(selectedTeamForSheet.event_id))}
            onClose={() => {
              setSelectedTeamForSheet(null);
              setSelectedTeamSheetAction(null);
            }}
            hostingSociety={societies.find(
              (s) =>
                s.name ===
                events.find((ev) => String(ev.id) === String(selectedTeamForSheet.event_id))?.location
            )}
            autoAction={selectedTeamSheetAction}
          />,
          document.body
        )}
      <ExpandingFAB
        show={currentTab === 'events' && hasSectionAccess(appSettings, 'society_gare', currentUser) && !hideEventsFab}
        label={t('new_event') || 'Nuovo Evento'}
        onClick={() => setEventsNewTrigger((prev) => prev + 1)}
      />
    </div>
  );
};

export default SocietyConsole;
