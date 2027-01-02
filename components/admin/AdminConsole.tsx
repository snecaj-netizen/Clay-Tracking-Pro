import React, { useState, useEffect, useCallback, useRef, lazy, Suspense, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { AdminProvider, useAdmin } from '../../contexts/AdminContext';
import { useUI } from '../../contexts/UIContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { Competition, Cartridge, CartridgeType, AppData } from '../../types';
import { generatePortalFlyer } from '../../lib/pdfUtils';
import { compressImage } from '../../lib/imageCompressor';
import { getSectionConfig } from '../../lib/sectionAccess';

import KPIDashboard from './KPIDashboard';
import FeatureReleasesManager from './FeatureReleasesManager';
import HallOfFame from '../HallOfFame';
import { EventControlManager } from '../EventControlManager';
import NotificationsManager from '../NotificationsManager';
import NotificationBell from '../NotificationBell';
import ShareCard from '../ShareCard';
import FitavScoreSheet from '../FitavScoreSheet';
import SocietySearch from '../SocietySearch';
import ExpandingFAB from '../ExpandingFAB';
import ChangePasswordCard from '../ChangePasswordCard';
import SnapshotArchiveCard from '../SnapshotArchiveCard';
import FAQSection from '../FAQSection';

const EventsManager = lazy(() => import('../EventsManager'));
const GarePage = lazy(() => import('../GarePage'));
const UserManagement = lazy(() => import('./UserManagement'));
const ResultsManagement = lazy(() => import('./ResultsManagement'));
const SocietyManagement = lazy(() => import('./SocietyManagement'));
const TeamManagement = lazy(() => import('./TeamManagement'));
const RegionalChampionships = lazy(() =>
  import('./RegionalChampionships').then((m) => ({ default: m.RegionalChampionships }))
);
const PublicShowcasePreview = lazy(() => import('./PublicShowcasePreview'));
const SponsorPreviewPage = lazy(() => import('./SponsorPreviewPage'));
const SocietyRequestsPanel = lazy(() => import('./SocietyRequestsPanel'));
const SocialReelStudio = lazy(() => import('./SocialReelStudio'));
const PrivacyPolicyManager = lazy(() => import('./PrivacyPolicyManager'));
const TermsOfServiceManager = lazy(() => import('./TermsOfServiceManager'));
const SuperAdminSocietyDashboard = lazy(() => import('./SuperAdminSocietyDashboard'));

export type AdminConsoleTab =
  | 'overview'
  | 'society-dashboard'
  | 'events'
  | 'event-control'
  | 'results'
  | 'regional-championships'
  | 'users'
  | 'shooter-results'
  | 'societies'
  | 'team'
  | 'halloffame'
  | 'notifications'
  | 'portal'
  | 'showcase-preview'
  | 'sponsor-preview'
  | 'privacy-policy'
  | 'terms-of-service'
  | 'reel-studio'
  | 'releases'
  | 'profile';

interface NavGroup {
  label: string;
  items: {
    id: AdminConsoleTab;
    label: string;
    icon: string;
    superAdminOnly?: boolean;
  }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Panoramica',
    items: [
      { id: 'overview', label: 'Dashboard Admin', icon: 'fa-chart-line' },
      { id: 'society-dashboard', label: 'Dashboard Società', icon: 'fa-building', superAdminOnly: true },
    ],
  },
  {
    label: 'Gare & Competizioni',
    items: [
      { id: 'events', label: 'Gare & Calendario', icon: 'fa-calendar-alt' },
      { id: 'event-control', label: 'Attivazione Gare', icon: 'fa-tasks' },
      { id: 'results', label: 'Gestisci Gare', icon: 'fa-tasks' },
      { id: 'regional-championships', label: 'Campionati Regionali', icon: 'fa-award' },
    ],
  },
  {
    label: 'Anagrafiche & Gruppi',
    items: [
      { id: 'users', label: 'Utenti & Tiratori', icon: 'fa-users' },
      { id: 'shooter-results', label: 'Risultati Tiratori', icon: 'fa-list-ol' },
      { id: 'societies', label: 'Società TAV', icon: 'fa-shield-alt' },
      { id: 'team', label: 'Squadre', icon: 'fa-users-cog' },
      { id: 'halloffame', label: 'Hall of Fame', icon: 'fa-medal' },
    ],
  },
  {
    label: 'Comunicazione & Portale',
    items: [
      { id: 'notifications', label: 'Centro Notifiche', icon: 'fa-bell' },
      { id: 'portal', label: 'Portale Risultati Live', icon: 'fa-external-link-alt' },
      { id: 'showcase-preview', label: 'Anteprima Vetrina', icon: 'fa-globe' },
      { id: 'sponsor-preview', label: 'Anteprima Sponsor PRO', icon: 'fa-handshake' },
      { id: 'privacy-policy', label: 'Informativa Privacy', icon: 'fa-user-shield' },
      { id: 'terms-of-service', label: "Termini d'uso", icon: 'fa-file-contract' },
      { id: 'reel-studio', label: 'Kit Social & Reel', icon: 'fa-photo-video' },
    ],
  },
  {
    label: 'Accessi & Rilasci',
    items: [{ id: 'releases', label: 'Rilascio Sezioni', icon: 'fa-sliders-h' }],
  },
  {
    label: 'Sistema & Profilo',
    items: [{ id: 'profile', label: 'Profilo & Sistema', icon: 'fa-user-cog' }],
  },
];

export function normalizeAdminConsoleTab(rawTab?: string | null): AdminConsoleTab {
  if (!rawTab) return 'overview';
  switch (rawTab) {
    case 'settings':
    case 'system':
      return 'profile';
    case 'event-results':
      return 'results';
    case 'regionali':
      return 'regional-championships';
    case 'overview':
    case 'society-dashboard':
    case 'events':
    case 'event-control':
    case 'results':
    case 'regional-championships':
    case 'users':
    case 'shooter-results':
    case 'societies':
    case 'team':
    case 'halloffame':
    case 'notifications':
    case 'portal':
    case 'showcase-preview':
    case 'sponsor-preview':
    case 'privacy-policy':
    case 'terms-of-service':
    case 'reel-studio':
    case 'releases':
    case 'profile':
      return rawTab;
    default:
      return 'overview';
  }
}

interface AdminConsoleProps {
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
  onTabChange?: (tab: AdminConsoleTab) => void;
  userRegistrations?: any[];
  onParticipate?: (event: any) => void;
  onEditRegistration?: (reg: any) => void;
  onSocietyClick?: (name: string) => void;
  onReplayTour?: () => void;
}

const SectionLoader = () => (
  <div className="flex items-center justify-center py-20">
    <i className="fas fa-circle-notch fa-spin text-orange-500 text-2xl"></i>
  </div>
);

export const AdminConsole: React.FC<AdminConsoleProps> = (props) => {
  const initialMappedTab = normalizeAdminConsoleTab(props.initialTab);
  return (
    <AdminProvider
      user={props.user}
      token={props.token}
      initialSocieties={props.societies}
      initialTab={initialMappedTab}
    >
      <AdminConsoleInner {...props} initialMappedTab={initialMappedTab} />
    </AdminProvider>
  );
};

interface AdminConsoleInnerProps extends AdminConsoleProps {
  initialMappedTab: AdminConsoleTab;
}

const AdminConsoleInner: React.FC<AdminConsoleInnerProps> = ({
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
  initialEventViewMode,
  initialMappedTab,
  onUserUpdate,
  appSettings,
  onSettingsUpdate,
  onRefresh,
  onTabChange,
  userRegistrations = [],
  onParticipate,
  onEditRegistration,
  onSocietyClick,
  onReplayTour,
}) => {
  const { triggerToast, isHeaderVisible, setIsHeaderVisible } = useUI();
  const { language, t, setLanguage } = useLanguage();
  const {
    activeTab,
    setActiveTab,
    users,
    totalUsers,
    teams,
    societies,
    events,
    fetchEvents,
    allResults,
    totalResults,
    fetchAllResults,
    fetchUsers,
    showUserForm,
    setShowUserForm,
    setEditingUser,
    showSocietyForm,
    setShowSocietyForm,
    setEditingSociety,
    showTeamForm,
    setShowTeamForm,
    selectedTeamForSheet,
    setSelectedTeamForSheet,
    selectedTeamSheetAction,
    setSelectedTeamSheetAction,
    shareData,
    setShareData,
    setSocName,
    setSocCode,
    setSocEmail,
    setSocAddress,
    setSocCity,
    setSocRegion,
    setSocZip,
    setSocPhone,
    setSocMobile,
    setSocWebsite,
    setSocContactName,
    setSocLogo,
    setSocOpeningHours,
    setSocGoogleMapsLink,
    setNewTeamCompetitionName,
    setNewTeamDiscipline,
    setNewTeamSociety,
    setNewTeamDate,
    personalNotificationSettings,
    setPersonalNotificationSettings,
    updatePersonalNotificationSettings,
  } = useAdmin();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [eventsNewTrigger, setEventsNewTrigger] = useState(0);
  const [hideEventsFab, setHideEventsFab] = useState(false);
  const [isLightMode, setIsLightMode] = useState(() => {
    if (typeof document === 'undefined') return true;
    document.documentElement.classList.remove('dark');
    document.documentElement.classList.add('light-theme');
    localStorage.setItem('theme', 'light');
    return true;
  });

  // System Info & JSON Backup State
  const backupFileInputRef = useRef<HTMLInputElement>(null);
  const [isExportingAll, setIsExportingAll] = useState(false);
  const [versionInfo, setVersionInfo] = useState<{
    bootId?: string;
    buildHash?: string;
    hasMajorUpdate?: boolean;
    changeDescription?: string;
  } | null>(null);
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';

  // Admin Profile State
  const [profileName, setProfileName] = useState(currentUser?.name || '');
  const [profileSurname, setProfileSurname] = useState(currentUser?.surname || '');
  const [profileEmail, setProfileEmail] = useState(currentUser?.email || '');
  const [profilePhone, setProfilePhone] = useState(currentUser?.phone || '');
  const [profileSociety, setProfileSociety] = useState(currentUser?.society || '');
  const [profileShooterCode, setProfileShooterCode] = useState(currentUser?.shooter_code || '');
  const [profileAvatar, setProfileAvatar] = useState(currentUser?.avatar || '');
  const [profileLanguage, setProfileLanguage] = useState(currentUser?.language || 'it');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  useEffect(() => {
    setActiveTab(normalizeAdminConsoleTab(initialTab));
  }, [initialTab, setActiveTab]);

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

  useEffect(() => {
    let active = true;
    fetch('/api/app-version')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setVersionInfo(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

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

  const isSuperAdmin = useMemo(
    () =>
      Boolean(currentUser?.is_super_admin) ||
      String(currentUser?.email || '').trim().toLowerCase() === 'snecaj@gmail.com',
    [currentUser?.is_super_admin, currentUser?.email]
  );

  const visibleNavGroups = useMemo(
    () =>
      NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => !item.superAdminOnly || isSuperAdmin),
      })).filter((group) => group.items.length > 0),
    [isSuperAdmin]
  );

  const rawCurrentTab = (activeTab || initialMappedTab) as AdminConsoleTab;
  const currentTab: AdminConsoleTab =
    rawCurrentTab === 'society-dashboard' && !isSuperAdmin ? 'overview' : rawCurrentTab;

  useEffect(() => {
    if (!isSuperAdmin && rawCurrentTab === 'society-dashboard') {
      setActiveTab('overview');
    }
  }, [isSuperAdmin, rawCurrentTab, setActiveTab]);

  const currentLocation = useMemo(() => {
    for (const group of visibleNavGroups) {
      const item = group.items.find((i) => i.id === currentTab);
      if (item) return { groupLabel: group.label, itemLabel: item.label };
    }
    return { groupLabel: 'Panoramica', itemLabel: 'Dashboard Admin' };
  }, [currentTab, visibleNavGroups]);

  const handleSelectTab = useCallback(
    (tab: AdminConsoleTab) => {
      const safeTab: AdminConsoleTab =
        tab === 'society-dashboard' && !isSuperAdmin ? 'overview' : tab;
      setActiveTab(safeTab);
      onTabChange?.(safeTab);
      setMobileMenuOpen(false);
      setIsHeaderVisible(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      try {
        const nextUrl = safeTab === 'overview' ? '/admin' : `/admin?tab=${safeTab}`;
        window.history.replaceState({ ...(window.history.state || {}), view: 'admin', tab: safeTab }, '', nextUrl);
      } catch {
        // Ignore history errors
      }
    },
    [setActiveTab, setIsHeaderVisible, onTabChange, isSuperAdmin]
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
      const portalUrl = 'https://www.clayperformance.it/portal';
      const societyName = currentUser?.society || 'Clay Performance';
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
      if (file.size > 2 * 1024 * 1024) {
        triggerToast('Immagine troppo grande (max 2MB)', 'error');
        return;
      }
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
    link.download = `clay_tracker_pro_backup_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    triggerToast('Backup personale esportato', 'success');
  };

  const handleExportAll = async () => {
    if (!token) return;
    setIsExportingAll(true);
    try {
      const res = await fetch('/api/admin/export-all', {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
      });
      if (!res.ok) throw new Error("Errore durante l'esportazione");
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `clay_tracker_pro_FULL_SYSTEM_BACKUP_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      triggerToast('Backup completo del database esportato', 'success');
    } catch {
      triggerToast("Errore durante l'esportazione completa del database", 'error');
    } finally {
      setIsExportingAll(false);
    }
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
        }),
      });
      if (!res.ok) throw new Error('Errore durante aggiornamento profilo');
      triggerToast('Profilo Admin aggiornato', 'success');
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
    } catch (err: any) {
      triggerToast(err.message || 'Errore aggiornamento profilo', 'error');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const renderContextualAction = () => {
    if (currentTab === 'users') {
      return (
        <button
          type="button"
          onClick={() => {
            if (showUserForm) {
              setShowUserForm(false);
              setEditingUser(null);
            } else {
              setEditingUser(null);
              setShowUserForm(true);
            }
          }}
          className="px-2.5 sm:px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 sm:gap-2 max-w-[165px] sm:max-w-none truncate"
        >
          <i className={`fas ${showUserForm ? 'fa-times' : 'fa-user-plus'}`}></i>
          <span className="truncate">{showUserForm ? 'Chiudi' : 'Nuovo Utente'}</span>
        </button>
      );
    }
    if (currentTab === 'societies') {
      return (
        <button
          type="button"
          onClick={() => {
            if (!showSocietyForm) {
              setEditingSociety(null);
              setSocName('');
              setSocCode('');
              setSocEmail('');
              setSocAddress('');
              setSocCity('');
              setSocRegion('');
              setSocZip('');
              setSocPhone('');
              setSocMobile('');
              setSocWebsite('');
              setSocContactName('');
              setSocLogo('');
              setSocOpeningHours('');
              setSocGoogleMapsLink('');
            }
            setShowSocietyForm(!showSocietyForm);
          }}
          className="px-2.5 sm:px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 sm:gap-2 max-w-[165px] sm:max-w-none truncate"
        >
          <i className={`fas ${showSocietyForm ? 'fa-times' : 'fa-plus'}`}></i>
          <span className="truncate">{showSocietyForm ? 'Chiudi' : 'Nuova Società'}</span>
        </button>
      );
    }
    if (currentTab === 'team') {
      return (
        <button
          type="button"
          onClick={() => {
            if (showTeamForm) {
              setShowTeamForm(false);
            } else {
              setNewTeamSociety('');
              setShowTeamForm(true);
            }
          }}
          className="px-2.5 sm:px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 sm:gap-2 max-w-[165px] sm:max-w-none truncate"
        >
          <i className={`fas ${showTeamForm ? 'fa-times' : 'fa-plus'}`}></i>
          <span className="truncate">{showTeamForm ? 'Chiudi' : 'Nuova Squadra'}</span>
        </button>
      );
    }
    return null;
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#ffffff] dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100">
      {/* Brand Header */}
      <div className="h-16 px-5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <img src="/icon.svg" alt="Clay Performance" className="w-9 h-9 rounded-xl shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-extrabold tracking-tight text-neutral-900 dark:text-[#ffffff] truncate">
              Clay <span className="text-[#c2410c] dark:text-[#fb923c]">Performance</span>
            </div>
            <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 truncate">
              Console Amministrazione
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

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5 custom-scrollbar">
        {visibleNavGroups.map((group) => (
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

      {/* Sidebar Footer */}
      <div className="p-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2 shrink-0">
        <button
          type="button"
          onClick={() => onNavigate?.('home')}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-900 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-800 dark:text-[#ffffff] transition-colors"
        >
          <i className="fas fa-arrow-left text-orange-600 dark:text-orange-400"></i>
          <span>Torna all&apos;App</span>
        </button>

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

      {/* Mobile Drawer Sidebar */}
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

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Top Console Header */}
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
              <span className="hidden sm:inline font-medium text-neutral-500 dark:text-neutral-400">Console Admin</span>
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
            <NotificationBell
              token={token || (currentUser ? 'session' : '')}
              buttonClassName="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-900 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:text-orange-600 hover:border-orange-500/50 dark:hover:text-orange-400 flex items-center justify-center transition-colors relative text-xs"
              onOpenNotifications={() => handleSelectTab('notifications')}
            />
            <button
              type="button"
              onClick={() => onNavigate?.('home')}
              className="hidden sm:flex items-center gap-2 px-3.5 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-900 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:text-neutral-900 dark:hover:text-[#ffffff] transition-colors whitespace-nowrap shrink-0"
            >
              <i className="fas fa-home text-orange-600 dark:text-orange-400"></i>
              <span>Torna all&apos;App</span>
            </button>
          </div>
        </header>

        {/* Workspace Content */}
        <main className="flex-1 px-2 pt-16 pb-24 sm:px-6 lg:px-8 max-w-7xl w-full mx-auto">
          <div className={currentTab === 'events' ? 'pt-0' : 'pt-3 sm:pt-6 lg:pt-8'}>
          {currentTab === 'overview' && (
            <div className="space-y-4 sm:space-y-8">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-orange-600/15 text-[#c2410c] dark:text-[#fb923c] flex items-center justify-center text-lg shrink-0">
                      <i className="fas fa-chart-line"></i>
                    </div>
                    <span>Panoramica Piattaforma</span>
                  </h1>
                  <p className="text-neutral-500 dark:text-neutral-400 text-sm font-medium mt-1">
                    Monitoraggio rapido attività, accessi alle sezioni e strumenti di gestione centralizzati.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleSelectTab('releases')}
                  className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-[10px] font-black uppercase tracking-widest transition-all sm:whitespace-nowrap shrink-0 flex items-center justify-center gap-2 shadow-lg shadow-orange-600/20"
                >
                  <i className="fas fa-sliders-h"></i>
                  <span>Gestisci Rilascio Sezioni</span>
                </button>
              </div>

              {/* Primary Counts */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
                <button
                  type="button"
                  onClick={() => handleSelectTab('users')}
                  className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 rounded-2xl p-4 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">Utenti Registrati</div>
                  <div className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] mt-1.5 tabular-nums">
                    {totalUsers || users.length}
                  </div>
                  <div className="text-[10px] text-[#c2410c] dark:text-[#fb923c] mt-2 font-black uppercase tracking-wider">Apri anagrafica</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectTab('societies')}
                  className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 rounded-2xl p-4 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">Società TAV</div>
                  <div className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] mt-1.5 tabular-nums">
                    {societies.length}
                  </div>
                  <div className="text-[10px] text-[#c2410c] dark:text-[#fb923c] mt-2 font-black uppercase tracking-wider">Gestisci società</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectTab('events')}
                  className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 rounded-2xl p-4 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">Gare in Calendario</div>
                  <div className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] mt-1.5 tabular-nums">
                    {events.length}
                  </div>
                  <div className="text-[10px] text-[#c2410c] dark:text-[#fb923c] mt-2 font-black uppercase tracking-wider">Vai al calendario</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectTab('team')}
                  className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 rounded-2xl p-4 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">Squadre &amp; Risultati</div>
                  <div className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] mt-1.5 tabular-nums">
                    {teams.length} · {allResults.length}
                  </div>
                  <div className="text-[10px] text-[#c2410c] dark:text-[#fb923c] mt-2 font-black uppercase tracking-wider">Gestisci squadre</div>
                </button>
              </div>

              {/* KPI Dashboard */}
              <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-3 sm:p-6 overflow-hidden">
                <KPIDashboard />
              </div>

              {/* Quick Tools */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-5">
                <button
                  type="button"
                  onClick={() => handleSelectTab('event-control')}
                  className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 rounded-2xl p-5 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight">Attivazione Gare</div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium mt-1.5">
                    Abilita iscrizioni, gestisci campi e monitora eventi attivi.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectTab('releases')}
                  className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 rounded-2xl p-5 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight">Rilascio Sezioni</div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium mt-1.5">
                    Rilascia funzionalità a tiratori, società o singoli utenti.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectTab('profile')}
                  className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 rounded-2xl p-5 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight">Profilo &amp; Backup DB</div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium mt-1.5">
                    Profilo Admin, preferenze notifiche ed esportazione/ripristino JSON.
                  </p>
                </button>
              </div>

              {/* Informazioni Sistema */}
              <section className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-6 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-neutral-900 dark:text-[#ffffff]">Informazioni Sistema</h3>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                    Dettagli di runtime e build corrente del server.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3.5">
                    <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">Boot ID</div>
                    <div className="text-xs font-mono font-semibold text-neutral-900 dark:text-[#ffffff] mt-1 truncate">
                      {versionInfo?.bootId || '—'}
                    </div>
                  </div>
                  <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3.5">
                    <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">Build Hash</div>
                    <div className="text-xs font-mono font-semibold text-neutral-900 dark:text-[#ffffff] mt-1 truncate">
                      {versionInfo?.buildHash || '—'}
                    </div>
                  </div>
                  <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3.5">
                    <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">Flag Major Update</div>
                    <div className="text-xs font-semibold text-neutral-900 dark:text-[#ffffff] mt-1">
                      {versionInfo?.hasMajorUpdate ? 'Attivo (MAJOR_UPDATE=true)' : 'Standard'}
                    </div>
                  </div>
                  <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3.5">
                    <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">Origine Attiva</div>
                    <div className="text-xs font-mono text-[#c2410c] dark:text-[#fb923c] mt-1 truncate">
                      {currentOrigin}
                    </div>
                  </div>
                </div>

                {versionInfo?.changeDescription && (
                  <div className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl p-3.5 text-xs text-neutral-700 dark:text-neutral-300">
                    <span className="font-semibold text-neutral-500 dark:text-neutral-400">Nota aggiornamento: </span>
                    {versionInfo.changeDescription}
                  </div>
                )}
              </section>
            </div>
          )}

          {currentTab === 'society-dashboard' && isSuperAdmin && (
            <Suspense fallback={<SectionLoader />}>
              <SuperAdminSocietyDashboard
                token={token}
                currentUser={currentUser}
                societies={societies}
              />
            </Suspense>
          )}

          {currentTab === 'events' && (
            <Suspense fallback={<SectionLoader />}>
              <GarePage
                user={currentUser}
                token={token}
                societies={societies}
                events={events}
                userRegistrations={userRegistrations}
                onParticipate={onParticipate || (() => {})}
                onCreateTeam={(ev) => {
                  handleSelectTab('team');
                  setShowTeamForm(true);
                  setNewTeamCompetitionName(ev.name || '');
                  setNewTeamDiscipline(ev.discipline || '');
                  setNewTeamSociety(ev.location || '');
                  setNewTeamDate(
                    ev.start_date
                      ? ev.start_date.split('T')[0]
                      : new Date().toISOString().split('T')[0]
                  );
                }}
                onEditRegistration={onEditRegistration}
                initialViewMode={initialEventViewMode === 'managed' ? 'gestione' : undefined}
                appSettings={appSettings}
                onCreateEventTrigger={eventsNewTrigger}
                onToggleFAB={setHideEventsFab}
                onSocietyClick={onSocietyClick}
                inAdminConsole={true}
                onRefresh={async () => {
                  await fetchEvents();
                  await onRefresh?.();
                }}
              />
            </Suspense>
          )}

          {currentTab === 'event-control' && (
            <EventControlManager token={token} />
          )}

          {currentTab === 'results' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-orange-600/15 text-[#c2410c] dark:text-[#fb923c] flex items-center justify-center text-lg shrink-0">
                    <i className="fas fa-tasks"></i>
                  </div>
                  <span>Gestisci Gare</span>
                </h2>
                <p className="text-neutral-500 dark:text-neutral-400 text-sm font-medium mt-1">
                  Gestisci iscrizioni, ordini di tiro e pubblicazione delle gare sul portale.
                </p>
              </div>

              <Suspense fallback={<SectionLoader />}>
                <EventsManager
                  user={currentUser}
                  token={token}
                  initialViewMode="managed"
                  hideHeader={true}
                  hideViewSwitcher={true}
                  societies={societies}
                  appSettings={appSettings}
                  isSubPage={false}
                  fullWidthMobile={true}
                  newEventTrigger={eventsNewTrigger}
                  onToggleFAB={setHideEventsFab}
                  onRefresh={onRefresh}
                />
              </Suspense>
            </div>
          )}

          {currentTab === 'regional-championships' && (
            <Suspense fallback={<SectionLoader />}>
              <RegionalChampionships user={currentUser} token={token} />
            </Suspense>
          )}

          {currentTab === 'users' && (
            <Suspense fallback={<SectionLoader />}>
              <UserManagement
                currentUser={currentUser}
                token={token}
                onUserUpdate={onUserUpdate}
              />
            </Suspense>
          )}

          {currentTab === 'shooter-results' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-orange-600/15 text-[#c2410c] dark:text-[#fb923c] flex items-center justify-center text-lg shrink-0">
                    <i className="fas fa-list-ol"></i>
                  </div>
                  <span>Risultati Tiratori</span>
                </h2>
                <p className="text-neutral-500 dark:text-neutral-400 text-sm font-medium mt-1">
                  Consulta, filtra, modifica o elimina tutti i risultati individuali dei tiratori.
                </p>
              </div>

              <Suspense fallback={<SectionLoader />}>
                <ResultsManagement
                  currentUser={currentUser}
                  token={token}
                  onEditCompetition={onEditCompetition}
                  onDeleteCompetition={onDeleteCompetition}
                />
              </Suspense>
            </div>
          )}

          {currentTab === 'societies' && (
            <Suspense fallback={<SectionLoader />}>
              <SocietyRequestsPanel token={token} onSettingsUpdate={onSettingsUpdate} />
              <SocietyManagement currentUser={currentUser} token={token} onSettingsUpdate={onSettingsUpdate} />
            </Suspense>
          )}

          {currentTab === 'team' && (
            <Suspense fallback={<SectionLoader />}>
              <TeamManagement
                currentUser={currentUser}
                token={token}
                fetchAllResults={fetchAllResults}
              />
            </Suspense>
          )}

          {currentTab === 'halloffame' && (
            <HallOfFame user={currentUser} token={token} />
          )}

          {currentTab === 'notifications' && (
            <NotificationsManager token={token} userRole="admin" />
          )}

          {currentTab === 'portal' && (
            <div className="space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-orange-600/15 text-[#c2410c] dark:text-[#fb923c] flex items-center justify-center text-lg shrink-0">
                      <i className="fas fa-external-link-alt"></i>
                    </div>
                    <span>Portale Risultati Live</span>
                  </h2>
                  <p className="text-neutral-500 dark:text-neutral-400 text-sm font-medium mt-1">
                    Strumenti rapidi per aprire, condividere o stampare la locandina QR del portale pubblico risultati.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
                <div className="bg-emerald-500/5 border border-emerald-500/30 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5 shadow-lg shadow-emerald-500/5">
                  <div>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-[9px] font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-widest border border-emerald-500/20 inline-block mb-3">
                      Nuovo
                    </span>
                    <h3 className="text-lg font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight leading-tight">Anteprima Vetrina</h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium mt-2">
                      Esplora e testa la nuova vetrina pubblica completa prima di attivarla in Rilascio Sezioni.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectTab('showcase-preview')}
                    className="w-full py-3 px-4 rounded-2xl bg-orange-600 hover:bg-orange-500 text-[#ffffff] text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2 shadow-lg shadow-orange-600/20"
                  >
                    <i className="fas fa-globe"></i>
                    <span>Apri Anteprima</span>
                  </button>
                </div>

                <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5 transition-all duration-300">
                  <div>
                    <h3 className="text-lg font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight leading-tight">Apri Portale Live</h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium mt-2">
                      Visualizza le classifiche live pubbliche come appaiono ai visitatori.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate?.('public-portal')}
                    className="w-full py-3 px-4 rounded-2xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-[#ffffff] text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2"
                  >
                    <i className="fas fa-external-link-alt text-[#c2410c] dark:text-[#fb923c]"></i>
                    <span>Apri Portale</span>
                  </button>
                </div>

                <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5 transition-all duration-300">
                  <div>
                    <h3 className="text-lg font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight leading-tight">Copia Link Pubblico</h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium mt-2">
                      Copia negli appunti l&apos;indirizzo diretto del portale risultati.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={copyPortalLink}
                    className="w-full py-3 px-4 rounded-2xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-[#ffffff] text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2"
                  >
                    <i className="fas fa-copy text-[#c2410c] dark:text-[#fb923c]"></i>
                    <span>Copia URL (/portal)</span>
                  </button>
                </div>

                <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5 transition-all duration-300">
                  <div>
                    <h3 className="text-lg font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight leading-tight">Locandina PDF / QR</h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium mt-2">
                      Genera la locandina stampabile da esporre nei campi di tiro.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handlePortalPreview}
                    className="w-full py-3 px-4 rounded-2xl bg-indigo-500/10 hover:bg-indigo-600 text-indigo-600 dark:text-indigo-400 hover:text-[#ffffff] border border-indigo-500/30 text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2"
                  >
                    <i className="fas fa-file-pdf"></i>
                    <span>Genera PDF Locandina</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {currentTab === 'showcase-preview' && (
            <Suspense fallback={<SectionLoader />}>
              <PublicShowcasePreview
                events={events}
                societies={societies}
                totalResultsCount={totalResults || allResults.length}
                isReleaseEnabled={Boolean(getSectionConfig(appSettings, 'public_showcase').globalEnabled)}
                onExit={() => handleSelectTab('portal')}
                onOpenRealPortal={() => onNavigate?.('public-portal')}
              />
            </Suspense>
          )}

          {currentTab === 'sponsor-preview' && (
            <Suspense fallback={<SectionLoader />}>
              <SponsorPreviewPage societies={societies} events={events} />
            </Suspense>
          )}

          {currentTab === 'privacy-policy' && (
            <Suspense fallback={<SectionLoader />}>
              <PrivacyPolicyManager
                token={token}
                appSettings={appSettings}
                onSettingsUpdate={onSettingsUpdate}
                onOpenReleases={() => handleSelectTab('releases')}
              />
            </Suspense>
          )}

          {currentTab === 'terms-of-service' && (
            <Suspense fallback={<SectionLoader />}>
              <TermsOfServiceManager
                token={token}
                appSettings={appSettings}
                onSettingsUpdate={onSettingsUpdate}
                onOpenReleases={() => handleSelectTab('releases')}
              />
            </Suspense>
          )}

          {currentTab === 'reel-studio' && (
            <Suspense fallback={<SectionLoader />}>
              <SocialReelStudio
                token={token}
                eventsCount={events.length}
                societiesCount={societies.length}
                regionsCount={
                  new Set(societies.map((s: any) => s?.region).filter(Boolean)).size
                }
                onNotify={(msg, type) => triggerToast(msg, type || 'info')}
              />
            </Suspense>
          )}

          {currentTab === 'releases' && (
            <FeatureReleasesManager
              token={token}
              appSettings={appSettings}
              onSettingsUpdate={onSettingsUpdate}
            />
          )}

          {currentTab === 'profile' && (
            <div className="space-y-4 sm:space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-orange-600/15 text-[#c2410c] dark:text-[#fb923c] flex items-center justify-center text-lg shrink-0">
                      <i className="fas fa-user-cog"></i>
                    </div>
                    <span>Profilo Admin &amp; Sistema</span>
                  </h2>
                  <p className="text-neutral-500 dark:text-neutral-400 text-sm font-medium mt-1">
                    Aggiorna credenziali, preferenze notifiche ed esegui il backup manuale JSON del database.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
                <form
                  onSubmit={handleProfileUpdate}
                  className="lg:col-span-2 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-6 space-y-5"
                >
                  <div className="flex items-center gap-4">
                    <div className="relative group shrink-0">
                      <div className="w-16 h-16 rounded-2xl bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 overflow-hidden flex items-center justify-center">
                        {profileAvatar ? (
                          <img src={profileAvatar} alt="Avatar" className="w-full h-full object-cover" />
                        ) : (
                          <i className="fas fa-user text-2xl text-neutral-400 dark:text-neutral-500"></i>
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
                        {currentUser?.name} {currentUser?.surname}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400">{currentUser?.email}</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400 block mb-1.5">
                        Nome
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
                        Cognome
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
                        Società Principale
                      </label>
                      <SocietySearch
                        value={profileSociety}
                        onChange={setProfileSociety}
                        societies={societies}
                        placeholder="Seleziona società"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-400 block mb-1.5">
                        Codice Tiratore FITAV
                      </label>
                      <input
                        type="text"
                        value={profileShooterCode}
                        onChange={(e) => setProfileShooterCode(e.target.value.toUpperCase())}
                        placeholder="AAA00BB00"
                        className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] uppercase focus:border-orange-600 outline-none"
                      />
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

                <div className="space-y-6 h-fit">
                  <ChangePasswordCard token={token} theme="console" />

                  <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-6 space-y-4">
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
                            setPersonalNotificationSettings(next);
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
              </div>

              {/* Backup & Ripristino DB (JSON) */}
              <section className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-neutral-900 dark:text-[#ffffff]">Backup &amp; Ripristino DB (JSON)</h3>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                      Esporta i dati personali, scarica l&apos;intero database di sistema o ripristina da un file JSON.
                    </p>
                  </div>
                  <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 tabular-nums">
                    {competitions.length} gare · {cartridges.length} cartucce
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={handleExportPersonal}
                    className="flex items-center justify-center gap-2.5 bg-neutral-100 dark:bg-neutral-950 hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-800 dark:text-[#ffffff] text-xs font-semibold py-3.5 px-3 sm:px-4 rounded-xl border border-neutral-200 dark:border-neutral-800 transition-colors text-center sm:whitespace-nowrap"
                  >
                    <i className="fas fa-file-export text-orange-600 dark:text-orange-400"></i>
                    <span>Esporta Dati Personali</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportAll}
                    disabled={isExportingAll}
                    className="flex items-center justify-center gap-2.5 bg-orange-600/15 hover:bg-orange-600/25 text-[#c2410c] dark:text-[#fb923c] text-xs font-semibold py-3.5 px-3 sm:px-4 rounded-xl border border-orange-600/30 transition-colors text-center sm:whitespace-nowrap disabled:opacity-60"
                  >
                    <i className={`fas ${isExportingAll ? 'fa-spinner fa-spin' : 'fa-database'}`}></i>
                    <span className="sm:hidden">{isExportingAll ? 'Esportazione...' : 'Esporta DB Completo'}</span>
                    <span className="hidden sm:inline">{isExportingAll ? 'Esportazione...' : 'Esporta Sistema Completo DB'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => backupFileInputRef.current?.click()}
                    className="flex items-center justify-center gap-2.5 bg-neutral-100 dark:bg-neutral-950 hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-800 dark:text-[#ffffff] text-xs font-semibold py-3.5 px-3 sm:px-4 rounded-xl border border-neutral-200 dark:border-neutral-800 transition-colors text-center sm:whitespace-nowrap"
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

              {/* Archivio Snapshot Database (compressi gzip, ultimi 10) */}
              <SnapshotArchiveCard
                token={token}
                scope="admin"
                isPro={true}
                onRestored={() => {
                  onRefresh?.();
                }}
              />

              {/* FAQ & Rivedi Tour */}
              <div className="pt-4">
                <FAQSection role="admin" theme="console" onReplayTour={onReplayTour} />
              </div>
            </div>
          )}
          </div>
        </main>
      </div>

      {/* Portals required by child admin managers */}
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
        show={(currentTab === 'events' || currentTab === 'results') && !hideEventsFab}
        label={t('new_event') || 'Nuovo Evento'}
        onClick={() => setEventsNewTrigger((prev) => prev + 1)}
      />
    </div>
  );
};

export default AdminConsole;
