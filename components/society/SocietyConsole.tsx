import React, { useState, useEffect, useCallback, lazy, Suspense, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { AdminProvider, useAdmin } from '../../contexts/AdminContext';
import { useUI } from '../../contexts/UIContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { Competition, Cartridge, CartridgeType, AppData, Discipline, getDisciplineAcronym } from '../../types';
import { generatePortalFlyer } from '../../lib/pdfUtils';
import { compressImage } from '../../lib/imageCompressor';
import { hasSectionAccess, SectionKey } from '../../lib/sectionAccess';

import HallOfFame from '../HallOfFame';
import ShareCard from '../ShareCard';
import FitavScoreSheet from '../FitavScoreSheet';
import FAQSection from '../FAQSection';
import ExpandingFAB from '../ExpandingFAB';
import ProBadge, { isSafeHttpUrl } from '../ProBadge';
import ChangePasswordCard from '../ChangePasswordCard';
import NotificationBell from '../NotificationBell';
import PushNotificationCard from '../PushNotificationCard';
import SnapshotArchiveCard from '../SnapshotArchiveCard';

const PRO_LOCKABLE_KEYS: SectionKey[] = [
  'society_results_rte',
  'society_teams',
  'society_halloffame',
  'ai_coach',
];

const EventsManager = lazy(() => import('../EventsManager'));
const UserManagement = lazy(() => import('../admin/UserManagement'));
const ResultsManagement = lazy(() => import('../admin/ResultsManagement'));
const TeamManagement = lazy(() => import('../admin/TeamManagement'));
const SocietyManagement = lazy(() => import('../admin/SocietyManagement'));
const RegionalChampionships = lazy(() =>
  import('../admin/RegionalChampionships').then((m) => ({ default: m.RegionalChampionships }))
);
const AICoachPage = lazy(() => import('../AICoachPage'));
const SocietyAnalytics = lazy(() => import('./SocietyAnalytics'));
const PublicPortal = lazy(() => import('../PublicPortal'));

export type SocietyConsoleTab =
  | 'overview'
  | 'analytics'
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
    items: [
      { id: 'overview', label: 'Dashboard Società', icon: 'fa-chart-line' },
      { id: 'analytics', label: 'KPI & Analytics', icon: 'fa-chart-pie', sectionKey: 'society_results_rte' },
    ],
  },
  {
    label: 'Gare & Competizioni',
    items: [
      { id: 'events', label: 'Gare & Calendario', icon: 'fa-calendar-alt', sectionKey: 'society_gare' },
      { id: 'results', label: 'Le tue gare - Gestione', icon: 'fa-tasks', sectionKey: ['society_gare', 'gare_risultati'] },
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
    case 'analytics':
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
  onReplayTour?: () => void;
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
  cartridgeTypes: _cartridgeTypes,
  onImport: _onImport,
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
  onReplayTour,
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
    fetchSocieties,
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

  // Society Card & Account Preferences State
  const [socCode, setSocCode] = useState('');
  const [socEmail, setSocEmail] = useState('');
  const [socWebsite, setSocWebsite] = useState('');
  const [socGoogleMapsLink, setSocGoogleMapsLink] = useState('');
  const [socContactName, setSocContactName] = useState('');
  const [socAddress, setSocAddress] = useState('');
  const [socCity, setSocCity] = useState('');
  const [socRegion, setSocRegion] = useState('');
  const [socZip, setSocZip] = useState('');
  const [socPhone, setSocPhone] = useState('');
  const [socMobile, setSocMobile] = useState('');
  const [socOpeningHours, setSocOpeningHours] = useState('');
  const [socLogo, setSocLogo] = useState('');
  const [socDisciplines, setSocDisciplines] = useState<string[]>([]);
  const [socLat, setSocLat] = useState('');
  const [socLng, setSocLng] = useState('');
  const [sponsorName, setSponsorName] = useState('');
  const [sponsorUrl, setSponsorUrl] = useState('');
  const [sponsorLogo, setSponsorLogo] = useState('');
  const [isSavingSociety, setIsSavingSociety] = useState(false);
  const [profileLanguage, setProfileLanguage] = useState(currentUser?.language || 'it');
  const [isSavingLanguage, setIsSavingLanguage] = useState(false);
  const [requestingPro, setRequestingPro] = useState(false);
  const [proRequested, setProRequested] = useState(false);
  const [exportingSocietyData, setExportingSocietyData] = useState<'json' | 'excel' | null>(null);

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
      setProfileLanguage(currentUser.language === 'en' ? 'en' : 'it');
    }
  }, [currentUser]);

  const currentTab = (activeTab || initialMappedTab) as SocietyConsoleTab;

  const mySociety = useMemo(() => {
    const targetName = String(currentUser?.society || '').trim().toLowerCase();
    if (!targetName || !Array.isArray(societies)) return null;
    return (
      societies.find(
        (s: any) => String(s?.name || '').trim().toLowerCase() === targetName
      ) || null
    );
  }, [societies, currentUser?.society]);

  const isMySocietyPro =
    currentUser?.role === 'admin' ||
    String(mySociety?.plan || 'base').toLowerCase() === 'pro';

  useEffect(() => {
    setProfileLanguage(currentUser?.language || 'it');
  }, [currentUser?.language]);

  useEffect(() => {
    if (!mySociety) return;
    setSocCode(mySociety.code || '');
    setSocEmail(mySociety.email || '');
    setSocWebsite(mySociety.website || '');
    setSocGoogleMapsLink(mySociety.google_maps_link || '');
    setSocContactName(mySociety.contact_name || '');
    setSocAddress(mySociety.address || '');
    setSocCity(mySociety.city || '');
    setSocRegion(mySociety.region || '');
    setSocZip(mySociety.zip_code || mySociety.zip || '');
    setSocPhone(mySociety.phone || '');
    setSocMobile(mySociety.mobile || '');
    setSocOpeningHours(mySociety.opening_hours || '');
    setSocLogo(mySociety.logo || '');
    setSocDisciplines(
      mySociety.disciplines
        ? String(mySociety.disciplines)
            .split(',')
            .map((d) => d.trim())
            .filter(Boolean)
        : []
    );
    setSocLat(mySociety.lat !== null && mySociety.lat !== undefined ? String(mySociety.lat) : '');
    setSocLng(mySociety.lng !== null && mySociety.lng !== undefined ? String(mySociety.lng) : '');
    setSponsorName(mySociety.sponsor_name || '');
    setSponsorUrl(mySociety.sponsor_url || '');
    setSponsorLogo(mySociety.sponsor_logo || '');
  }, [mySociety]);

  const isTabProLocked = useCallback(
    (sectionKey?: SectionKey | SectionKey[]) => {
      if (currentUser?.role === 'admin' || !sectionKey) return false;
      const keys = Array.isArray(sectionKey) ? sectionKey : [sectionKey];
      const hasAnyAccess = keys.some((k) => hasSectionAccess(appSettings, k, currentUser));
      if (hasAnyAccess) return false;
      return keys.some((k) => PRO_LOCKABLE_KEYS.includes(k));
    },
    [appSettings, currentUser]
  );

  // Filter accessible nav groups, keeping PRO-locked features visible with lock badge for upsell preview
  const filteredNavGroups = useMemo(() => {
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (!item.sectionKey) return true;
        if (isTabProLocked(item.sectionKey)) return true;
        if (Array.isArray(item.sectionKey)) {
          return item.sectionKey.some((k) => hasSectionAccess(appSettings, k, currentUser));
        }
        return hasSectionAccess(appSettings, item.sectionKey, currentUser);
      }),
    })).filter((group) => group.items.length > 0);
  }, [appSettings, currentUser, isTabProLocked]);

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
    if (!isMySocietyPro) {
      await handleRequestProUpgrade('Locandina PDF / QR');
      return;
    }
    try {
      const portalUrl = 'https://www.clayperformance.it/portal';
      const societyName = currentUser?.society || 'Società TAV';
      const doc = await generatePortalFlyer(societyName, portalUrl, language as 'it' | 'en', {
        isPro: isMySocietyPro,
        sponsorName: isMySocietyPro ? mySociety?.sponsor_name || null : null,
        sponsorLogoUrl: isMySocietyPro ? mySociety?.sponsor_logo || null : null,
      });
      const pdfBlob = doc.output('blob');
      const pdfUrl = URL.createObjectURL(pdfBlob);
      window.open(pdfUrl, '_blank');
      triggerToast(t('pdf_generated_success') || 'PDF generato', 'success');
    } catch {
      triggerToast(t('pdf_generation_error') || 'Errore generazione PDF', 'error');
    }
  };

  const handleRequestProUpgrade = async (featureContext?: string) => {
    if (requestingPro || proRequested) return;
    const societyName = String(currentUser?.society || mySociety?.name || '').trim();
    const contactName = [currentUser?.name, currentUser?.surname].filter(Boolean).join(' ').trim() || societyName || 'Referente Società';
    const contactEmail = String(currentUser?.email || mySociety?.email || '').trim();
    if (!societyName || !contactEmail) {
      triggerToast('Completa nome società ed email nel profilo prima di inviare la richiesta.', 'error');
      return;
    }
    setRequestingPro(true);
    try {
      const res = await fetch('/api/public/society-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          society_name: societyName,
          society_code: mySociety?.code || undefined,
          contact_name: contactName,
          contact_email: contactEmail,
          contact_phone: currentUser?.phone || mySociety?.phone || undefined,
          requested_plan: 'pro',
          notes: featureContext
            ? `Richiesta upgrade al Piano PRO inviata dalla Console Società (sezione: ${featureContext}).`
            : 'Richiesta upgrade al Piano PRO inviata dalla Console Società.',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Impossibile inviare la richiesta in questo momento.');
      }
      setProRequested(true);
      triggerToast('Richiesta di passaggio a PRO inviata! L\'amministratore la riceverà via email e notifica.', 'success');
    } catch (err: any) {
      triggerToast(err.message || 'Errore invio richiesta PRO.', 'error');
    } finally {
      setRequestingPro(false);
    }
  };

  const handleSponsorLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      triggerToast('Formato non supportato. Usa un file PNG, JPG, WEBP o GIF.', 'error');
      return;
    }
    try {
      const compressed = await compressImage(file, 360, 180, 0.85);
      if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(compressed)) {
        triggerToast('Impossibile elaborare l\'immagine selezionata.', 'error');
        return;
      }
      setSponsorLogo(compressed);
    } catch {
      triggerToast('Errore durante il caricamento del logo sponsor.', 'error');
    }
  };

  const handleSocietyLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isMySocietyPro) return;
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      triggerToast('Formato non supportato. Usa un file PNG, JPG, WEBP o GIF.', 'error');
      return;
    }
    try {
      const compressed = await compressImage(file, 300, 300, 0.8);
      if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(compressed)) {
        triggerToast('Impossibile elaborare l\'immagine selezionata.', 'error');
        return;
      }
      setSocLogo(compressed);
    } catch {
      triggerToast('Errore durante il caricamento del logo società.', 'error');
    }
  };

  const handleSaveSocietyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mySociety?.id) {
      triggerToast('Scheda società non trovata nell\'elenco TAV.', 'error');
      return;
    }
    if (!isMySocietyPro) {
      triggerToast('La modifica della scheda società è riservata al Piano PRO.', 'error');
      return;
    }
    if (isSavingSociety) return;
    setIsSavingSociety(true);
    try {
      const res = await fetch(`/api/admin/societies/${mySociety.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: mySociety.name,
          code: mySociety.code,
          email: socEmail,
          website: socWebsite,
          google_maps_link: socGoogleMapsLink,
          contact_name: socContactName,
          address: socAddress,
          city: socCity,
          region: socRegion,
          zip_code: socZip,
          phone: socPhone,
          mobile: socMobile,
          opening_hours: socOpeningHours,
          logo: socLogo || undefined,
          disciplines: socDisciplines.filter(Boolean).join(','),
          lat: socLat.trim() !== '' && !Number.isNaN(parseFloat(socLat)) ? parseFloat(socLat) : null,
          lng: socLng.trim() !== '' && !Number.isNaN(parseFloat(socLng)) ? parseFloat(socLng) : null,
          sponsor_name: sponsorName.trim(),
          sponsor_url: sponsorUrl.trim(),
          sponsor_logo: sponsorLogo || '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Errore durante il salvataggio della scheda società.');
      }
      await fetchSocieties();
      triggerToast('Scheda società aggiornata con successo!', 'success');
    } catch (err: any) {
      triggerToast(err.message || 'Errore durante il salvataggio della scheda società.', 'error');
    } finally {
      setIsSavingSociety(false);
    }
  };

  const renderProUpsellCard = (
    title: string,
    description: string,
    benefits: string[],
    icon = 'fa-crown'
  ) => (
    <div className="bg-[#ffffff] dark:bg-neutral-900 border border-amber-400/50 dark:border-amber-500/40 rounded-2xl p-6 sm:p-10 text-center space-y-5 shadow-lg shadow-amber-500/5 max-w-2xl mx-auto">
      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-[#ffffff] flex items-center justify-center mx-auto shadow-md shadow-amber-500/30">
        <i className={`fas ${icon} text-xl`} aria-hidden="true"></i>
      </div>
      <div className="space-y-2">
        <div className="flex justify-center">
          <ProBadge size="sm" variant="official" />
        </div>
        <h3 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] tracking-tight">
          {title}
        </h3>
        <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 max-w-lg mx-auto leading-relaxed">
          {description}
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left pt-1">
        {benefits.map((benefit) => (
          <div
            key={benefit}
            className="flex items-start gap-2 p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/40"
          >
            <i className="fas fa-check-circle text-amber-600 dark:text-amber-400 text-xs mt-0.5 shrink-0"></i>
            <span className="text-[11px] font-bold text-neutral-800 dark:text-neutral-200 leading-snug">
              {benefit}
            </span>
          </div>
        ))}
      </div>
      <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
        <button
          type="button"
          disabled={requestingPro || proRequested}
          onClick={() => handleRequestProUpgrade(title)}
          className={`px-6 py-3 rounded-2xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-md ${
            proRequested
              ? 'bg-emerald-600 text-[#ffffff] cursor-default'
              : 'bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-[#ffffff] shadow-amber-500/25'
          } disabled:opacity-80`}
        >
          <i className={`fas ${proRequested ? 'fa-check' : requestingPro ? 'fa-spinner fa-spin' : 'fa-crown'}`}></i>
          <span>
            {proRequested
              ? 'Richiesta PRO inviata'
              : requestingPro
                ? 'Invio in corso...'
                : 'Richiedi Passaggio a PRO'}
          </span>
        </button>
      </div>
    </div>
  );



  const sanitizeExcelCell = (value: unknown): string | number | boolean => {
    if (value === null || value === undefined) return '';
    if (typeof value === 'number' || typeof value === 'boolean') return value;
    const str = String(value);
    if (/^[=+\-@\t\r]/.test(str)) {
      return `'${str}`;
    }
    return str;
  };

  const getSocietyExportSlug = (name?: string | null) =>
    String(name || currentUser?.society || 'societa')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'societa';

  const fetchSocietyExportPayload = async () => {
    const query =
      currentUser?.role === 'admin' && currentUser?.society
        ? `?society=${encodeURIComponent(currentUser.society)}`
        : '';
    const res = await fetch(`/api/society/export${query}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(payload.error || 'Errore durante l\'esportazione dei dati società.');
    }
    return payload;
  };

  const handleExportSocietyJson = async () => {
    if (exportingSocietyData) return;
    setExportingSocietyData('json');
    try {
      const payload = await fetchSocietyExportPayload();
      const slug = getSocietyExportSlug(payload?.meta?.societyName);
      const dateStr = new Date().toISOString().split('T')[0];
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `clay_performance_${slug}_${dateStr}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      triggerToast('Esportazione JSON della società completata', 'success');
    } catch (err: any) {
      triggerToast(err.message || 'Errore esportazione JSON', 'error');
    } finally {
      setExportingSocietyData(null);
    }
  };

  const handleExportSocietyExcel = async () => {
    if (exportingSocietyData) return;
    setExportingSocietyData('excel');
    try {
      const payload = await fetchSocietyExportPayload();
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();

      const soc = payload?.society || {};
      const societySheetRows = [
        {
          Nome: sanitizeExcelCell(soc.name || payload?.meta?.societyName || ''),
          Codice: sanitizeExcelCell(soc.code),
          Piano: sanitizeExcelCell(String(soc.plan || 'base').toUpperCase()),
          Sponsor_Ufficiale: sanitizeExcelCell(soc.sponsor_name),
          URL_Sponsor: sanitizeExcelCell(soc.sponsor_url),
          Referente: sanitizeExcelCell(soc.contact_name),
          Email: sanitizeExcelCell(soc.email),
          Telefono: sanitizeExcelCell(soc.phone),
          Cellulare: sanitizeExcelCell(soc.mobile),
          Indirizzo: sanitizeExcelCell(soc.address),
          CAP: sanitizeExcelCell(soc.zip_code),
          Citta: sanitizeExcelCell(soc.city),
          Regione: sanitizeExcelCell(soc.region),
          Sito_Web: sanitizeExcelCell(soc.website),
          Orari_Apertura: sanitizeExcelCell(soc.opening_hours),
          Discipline: sanitizeExcelCell(soc.disciplines),
          Esportato_Il: sanitizeExcelCell(payload?.meta?.exportedAt),
        },
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(societySheetRows), 'Società');

      const shooterRows = (payload?.shooters || []).map((u: any) => ({
        ID: sanitizeExcelCell(u.id),
        Cognome: sanitizeExcelCell(u.surname),
        Nome: sanitizeExcelCell(u.name),
        Tessera: sanitizeExcelCell(u.shooter_code),
        Categoria: sanitizeExcelCell(u.category),
        Qualifica: sanitizeExcelCell(u.qualification),
        Email: sanitizeExcelCell(u.email),
        Telefono: sanitizeExcelCell(u.phone),
        Data_Nascita: sanitizeExcelCell(u.birth_date),
        Email_Verificata: u.email_verified ? 'Sì' : 'No',
        Stato: sanitizeExcelCell(u.status),
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          shooterRows.length > 0 ? shooterRows : [{ Info: 'Nessun tiratore registrato per la società' }]
        ),
        'Tiratori'
      );

      const teamRows = (payload?.teams || []).map((tm: any) => ({
        ID: sanitizeExcelCell(tm.id),
        Nome_Squadra: sanitizeExcelCell(tm.name),
        Tipo: sanitizeExcelCell(tm.type || tm.team_type),
        Componenti_Max: sanitizeExcelCell(tm.size),
        Gara: sanitizeExcelCell(tm.competition_name),
        Disciplina: sanitizeExcelCell(tm.discipline),
        Data: sanitizeExcelCell(tm.date),
        Localita: sanitizeExcelCell(tm.location),
        Piattelli: sanitizeExcelCell(tm.targets),
        Componenti: sanitizeExcelCell(Array.isArray(tm.members) ? tm.members.join(', ') : ''),
        Inviata: tm.is_sent ? 'Sì' : 'No',
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          teamRows.length > 0 ? teamRows : [{ Info: 'Nessuna squadra registrata per la società' }]
        ),
        'Squadre'
      );

      const eventRows = (payload?.events || []).map((ev: any) => ({
        ID: sanitizeExcelCell(ev.id),
        Nome_Gara: sanitizeExcelCell(ev.name),
        Tipo: sanitizeExcelCell(ev.type),
        Visibilita: sanitizeExcelCell(ev.visibility),
        Disciplina: sanitizeExcelCell(ev.discipline),
        Localita: sanitizeExcelCell(ev.location),
        Regione: sanitizeExcelCell(ev.region),
        Codice_Societa: sanitizeExcelCell(ev.society_code),
        Piattelli: sanitizeExcelCell(ev.targets),
        Data_Inizio: sanitizeExcelCell(ev.start_date),
        Data_Fine: sanitizeExcelCell(ev.end_date),
        Costo: sanitizeExcelCell(ev.cost),
        Stato: sanitizeExcelCell(ev.status),
        Portale_Pubblico: ev.is_public ? 'Sì' : 'No',
        ODT_Pubblico: ev.is_odt_public ? 'Sì' : 'No',
        Note: sanitizeExcelCell(ev.notes),
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          eventRows.length > 0 ? eventRows : [{ Info: 'Nessuna gara gestita registrata per la società' }]
        ),
        'Gare Gestite'
      );

      const resultRows = (payload?.results || []).map((r: any) => ({
        Data: sanitizeExcelCell(r.date),
        Gara: sanitizeExcelCell(r.name),
        Localita: sanitizeExcelCell(r.location),
        Disciplina: sanitizeExcelCell(r.discipline),
        Livello: sanitizeExcelCell(r.level),
        Cognome_Tiratore: sanitizeExcelCell(r.shooter_surname),
        Nome_Tiratore: sanitizeExcelCell(r.shooter_name),
        Tessera: sanitizeExcelCell(r.shooter_code),
        Categoria: sanitizeExcelCell(r.category_at_time),
        Qualifica: sanitizeExcelCell(r.qualification_at_time),
        Punteggio: sanitizeExcelCell(r.totalscore),
        Piattelli: sanitizeExcelCell(r.totaltargets),
        Media_Serie: sanitizeExcelCell(r.averageperseries),
        Serie: sanitizeExcelCell(r.scores),
        Posizione: sanitizeExcelCell(r.position),
        Spareggio: sanitizeExcelCell(r.shoot_off),
        Squadra: sanitizeExcelCell(r.team_name),
        Note: sanitizeExcelCell(r.notes),
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          resultRows.length > 0 ? resultRows : [{ Info: 'Nessun risultato registrato per i tiratori della società' }]
        ),
        'Risultati Tiratori'
      );

      const slug = getSocietyExportSlug(payload?.meta?.societyName);
      const dateStr = new Date().toISOString().split('T')[0];
      XLSX.writeFile(wb, `clay_performance_${slug}_${dateStr}.xlsx`);
      triggerToast('Esportazione Excel della società completata', 'success');
    } catch (err: any) {
      triggerToast(err.message || 'Errore esportazione Excel', 'error');
    } finally {
      setExportingSocietyData(null);
    }
  };

  const handleLanguageChange = async (nextLang: string) => {
    const normalizedLang: 'it' | 'en' = nextLang === 'en' ? 'en' : 'it';
    setProfileLanguage(normalizedLang);
    setLanguage(normalizedLang, true);
    setIsSavingLanguage(true);
    try {
      const res = await fetch('/api/user/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        credentials: 'include',
        body: JSON.stringify({
          name: currentUser?.name || '',
          surname: currentUser?.surname || '',
          email: currentUser?.email || '',
          category: currentUser?.category || '',
          qualification: currentUser?.qualification || '',
          society: currentUser?.society || '',
          shooter_code: currentUser?.shooter_code || '',
          avatar: currentUser?.avatar || '',
          birth_date: currentUser?.birth_date || undefined,
          phone: currentUser?.phone || undefined,
          nationality: currentUser?.nationality || undefined,
          international_id: currentUser?.international_id || undefined,
          original_club: currentUser?.original_club || undefined,
          shotgun_brand: currentUser?.shotgun_brand || undefined,
          shotgun_model: currentUser?.shotgun_model || undefined,
          cartridge_brand: currentUser?.cartridge_brand || undefined,
          cartridge_model: currentUser?.cartridge_model || undefined,
          language: nextLang,
        }),
      });
      if (!res.ok) throw new Error('Errore durante il salvataggio della lingua.');
      onUserUpdate?.({
        ...currentUser,
        language: nextLang,
      });
      triggerToast('Lingua aggiornata', 'success');
    } catch (err: any) {
      triggerToast(err.message || 'Errore aggiornamento lingua', 'error');
    } finally {
      setIsSavingLanguage(false);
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
      {isMySocietyPro && (
        <div
          className="h-[2px] w-full bg-gradient-to-r from-amber-400 via-orange-500 to-amber-500 shrink-0"
          aria-hidden="true"
        />
      )}
      <div className="h-16 px-5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {isMySocietyPro && mySociety?.logo ? (
            <img
              src={mySociety.logo}
              alt={mySociety?.name || currentUser?.society || 'Logo Società'}
              className="w-9 h-9 rounded-xl object-cover shrink-0 bg-[#ffffff] dark:bg-neutral-900 ring-2 ring-amber-400/75 dark:ring-amber-500/60 shadow-sm"
            />
          ) : (
            <img
              src="/icon.svg"
              alt="Clay Performance"
              className={`w-9 h-9 rounded-xl shrink-0 ${
                isMySocietyPro ? 'ring-2 ring-amber-400/75 dark:ring-amber-500/60 shadow-sm' : ''
              }`}
            />
          )}
          <div className="min-w-0">
            <div className="text-sm font-extrabold tracking-tight text-neutral-900 dark:text-[#ffffff] truncate">
              Console <span className="text-[#c2410c] dark:text-[#fb923c]">Società</span>
            </div>
            <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 truncate flex items-center gap-1.5">
              <span className="truncate">{currentUser?.society || 'Gestione Club TAV'}</span>
              {isMySocietyPro ? (
                <ProBadge size="xs" />
              ) : (
                <span className="px-1.5 py-0.5 rounded bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 text-[9px] font-black uppercase tracking-wider shrink-0">
                  BASE
                </span>
              )}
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
                const isLocked = isTabProLocked(item.sectionKey);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTab(item.id)}
                    className={`group w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors text-left ${
                      isActive
                        ? 'bg-orange-600 text-[#ffffff]'
                        : isLocked
                          ? 'text-neutral-500 dark:text-neutral-500 hover:text-amber-700 dark:hover:text-amber-400 hover:bg-amber-50/70 dark:hover:bg-amber-950/20'
                          : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] hover:bg-neutral-100 dark:hover:bg-neutral-900'
                    }`}
                  >
                    <i
                      className={`fas ${item.icon} w-4 text-center transition-colors ${
                        isActive
                          ? 'text-[#ffffff]'
                          : isLocked
                            ? 'text-amber-500/80'
                            : 'text-neutral-400 dark:text-neutral-500 group-hover:text-orange-600 dark:group-hover:text-orange-400'
                      }`}
                    ></i>
                    <span className="truncate">{item.label}</span>
                    {isLocked && (
                      <i
                        className={`fas fa-lock text-[10px] ml-auto shrink-0 ${
                          isActive ? 'text-[#fff7d6]' : 'text-amber-500'
                        }`}
                        title="Funzionalità PRO"
                        aria-hidden="true"
                      ></i>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2.5 shrink-0">
        {isMySocietyPro && (mySociety?.sponsor_logo || mySociety?.sponsor_name) && (() => {
          const safeSponsorHref = isSafeHttpUrl(mySociety?.sponsor_url) ? mySociety.sponsor_url : null;
          const inner = (
            <div className="flex items-center gap-2.5 min-w-0">
              {mySociety?.sponsor_logo ? (
                <img
                  src={mySociety.sponsor_logo}
                  alt={mySociety?.sponsor_name || 'Sponsor Ufficiale'}
                  className="w-8 h-8 rounded-lg object-contain bg-[#ffffff] border border-neutral-200/80 dark:border-neutral-700 p-0.5 shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <i className="fas fa-award text-xs"></i>
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-[9px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 leading-none">
                  Partner Ufficiale
                </div>
                <div className="text-[11px] font-bold text-neutral-800 dark:text-neutral-100 truncate mt-1 leading-none">
                  {mySociety?.sponsor_name || 'Sponsor PRO'}
                </div>
              </div>
              {safeSponsorHref && (
                <i className="fas fa-external-link-alt text-[9px] text-neutral-400 shrink-0"></i>
              )}
            </div>
          );
          return safeSponsorHref ? (
            <a
              href={safeSponsorHref}
              target="_blank"
              rel="noopener noreferrer"
              className="block rounded-xl px-2.5 py-2 bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-500/25 hover:border-amber-400/70 transition-colors"
            >
              {inner}
            </a>
          ) : (
            <div className="rounded-xl px-2.5 py-2 bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-500/25">
              {inner}
            </div>
          );
        })()}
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
          {isMySocietyPro && (
            <div
              className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-amber-400 via-orange-500 to-amber-500 pointer-events-none"
              aria-hidden="true"
            />
          )}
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
            <NotificationBell
              token={token || (currentUser ? 'session' : '')}
              buttonClassName="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-900 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:text-orange-600 hover:border-orange-500/50 dark:hover:text-orange-400 flex items-center justify-center transition-colors relative text-xs"
              onOpenNotifications={() => onNavigate?.('notifications')}
            />
          </div>
        </header>

        <main className="flex-1 px-4 pt-20 pb-24 sm:px-6 sm:pt-20 sm:pb-24 lg:px-8 lg:pt-20 lg:pb-24 max-w-7xl w-full mx-auto">
          {currentTab === 'overview' && (
            <div className="space-y-8">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg shrink-0 ${
                        isMySocietyPro
                          ? 'bg-gradient-to-br from-amber-500/20 to-orange-600/15 border border-amber-400/45 text-amber-600 dark:text-amber-400'
                          : 'bg-orange-600/15 text-[#c2410c] dark:text-[#fb923c]'
                      }`}
                    >
                      <i className={`fas ${isMySocietyPro ? 'fa-crown' : 'fa-chart-line'}`}></i>
                    </div>
                    <span>Dashboard · {currentUser?.society || 'Club'}</span>
                  </h1>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1">
                    <p className="text-neutral-500 dark:text-neutral-400 text-sm font-medium">
                      Panoramica di tiratori iscritti, squadre attive e gare gestite dal tuo circolo.
                    </p>
                    {isMySocietyPro && mySociety?.code && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-400/35 text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                        <span>Cod. {mySociety.code}</span>
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isMySocietyPro ? (
                    <button
                      type="button"
                      onClick={handlePortalPreview}
                      className="px-4 py-2.5 rounded-2xl bg-indigo-500/10 hover:bg-indigo-600 text-indigo-600 dark:text-indigo-400 hover:text-[#ffffff] border border-indigo-500/30 text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2"
                    >
                      <i className="fas fa-file-pdf"></i>
                      <span>Locandina QR</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={requestingPro || proRequested}
                      onClick={() => handleRequestProUpgrade('Locandina PDF / QR')}
                      className="px-4 py-2.5 rounded-2xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-400/40 text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2 disabled:opacity-60"
                      title="Funzione PRO: richiedi l'upgrade per sbloccare la Locandina PDF/QR brandizzata"
                    >
                      <i className="fas fa-lock text-[9px]"></i>
                      <span>Locandina QR</span>
                      <ProBadge size="xs" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={copyPortalLink}
                    className="px-4 py-2.5 rounded-2xl bg-[#ffffff] dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-neutral-800 dark:text-[#ffffff] text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2"
                  >
                    <i className="fas fa-copy text-[#c2410c] dark:text-[#fb923c]"></i>
                    <span>Copia Link Portale</span>
                  </button>
                </div>
              </div>

              {/* PRO Hero / Base Upgrade Banner */}
              {isMySocietyPro ? (
                <div className="relative overflow-hidden rounded-2xl border border-amber-400/60 dark:border-amber-500/50 bg-gradient-to-br from-amber-50 via-[#ffffff] to-orange-50 dark:from-amber-950/35 dark:via-neutral-900 dark:to-orange-950/25 p-5 sm:p-6 shadow-md shadow-amber-500/10">
                  <div className="flex flex-col gap-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <ProBadge size="md" variant="official" />
                        {(mySociety?.sponsor_name || mySociety?.sponsor_logo) && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-neutral-900/5 dark:bg-white/10 border border-neutral-300/60 dark:border-white/15 text-[10px] font-bold text-neutral-700 dark:text-neutral-200">
                            {mySociety?.sponsor_logo ? (
                              <img
                                src={mySociety.sponsor_logo}
                                alt={mySociety.sponsor_name || 'Sponsor'}
                                className="h-4 w-auto max-w-[56px] object-contain rounded bg-[#ffffff] px-0.5"
                              />
                            ) : (
                              <i className="fas fa-handshake text-amber-600 dark:text-amber-400"></i>
                            )}
                            <span>Sponsor{mySociety?.sponsor_name ? `: ${mySociety.sponsor_name}` : ' Ufficiale'}</span>
                          </span>
                        )}
                      </div>
                      <h2 className="text-lg sm:text-xl font-black text-neutral-900 dark:text-[#ffffff] tracking-tight">
                        Circolo PRO attivo — tutti gli strumenti avanzati sono sbloccati
                      </h2>
                      <p className="text-xs text-neutral-600 dark:text-neutral-400">
                        {mySociety?.sponsor_name || mySociety?.sponsor_logo
                          ? 'Il tuo sponsor ufficiale appare su scheda circolo, portale risultati live e locandina QR.'
                          : 'Aggiungi il tuo Sponsor Ufficiale in Profilo & Sistema per mostrarlo su portale live e locandina QR.'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {[
                        { label: 'KPI & Analytics', icon: 'fa-chart-pie', tab: 'analytics' as SocietyConsoleTab },
                        { label: 'Risultati & RTE', icon: 'fa-trophy', tab: 'results' as SocietyConsoleTab },
                        { label: 'Squadre', icon: 'fa-users-cog', tab: 'team' as SocietyConsoleTab },
                        { label: 'Hall of Fame', icon: 'fa-medal', tab: 'halloffame' as SocietyConsoleTab },
                        { label: 'AI Coach', icon: 'fa-robot', tab: 'coach' as SocietyConsoleTab },
                        { label: 'Locandina QR', icon: 'fa-qrcode', tab: 'portal' as SocietyConsoleTab },
                      ].map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => {
                            if (chip.tab === 'results') setResultsMode('individual');
                            handleSelectTab(chip.tab);
                          }}
                          className="px-3 py-2 rounded-xl bg-[#ffffff] dark:bg-neutral-900 border border-amber-300/70 dark:border-amber-600/40 hover:border-amber-500 text-[10px] font-black uppercase tracking-wider text-neutral-800 dark:text-neutral-100 hover:text-amber-700 dark:hover:text-amber-400 transition-colors flex items-center gap-1.5 shadow-sm"
                        >
                          <i className={`fas ${chip.icon} text-amber-600 dark:text-amber-400`}></i>
                          <span>{chip.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-amber-300/70 dark:border-amber-500/40 bg-gradient-to-r from-amber-50 via-orange-50/70 to-[#ffffff] dark:from-neutral-900 dark:via-amber-950/25 dark:to-neutral-900 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-neutral-800 text-[#ffffff] text-[9px] font-black uppercase tracking-wider">
                        Piano Base
                      </span>
                      <span className="text-[11px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">
                        Potenzia il tuo Circolo
                      </span>
                    </div>
                    <h2 className="text-lg font-black text-neutral-900 dark:text-[#ffffff] tracking-tight">
                      Passa al Piano PRO e distingui la tua società
                    </h2>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400">
                      Portale Live e caricamento risultati gare sono già inclusi. Passa a PRO per sbloccare badge Ufficiale, KPI &amp; Analytics, Risultati Tiratori &amp; RTE, Squadre, Hall of Fame, AI Coach, Locandina PDF/QR e spazio Sponsor Ufficiale.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={requestingPro || proRequested}
                    onClick={() => handleRequestProUpgrade('Dashboard Overview')}
                    className={`px-5 py-3 rounded-2xl text-xs font-black uppercase tracking-wider transition-all shrink-0 flex items-center justify-center gap-2 shadow-md ${
                      proRequested
                        ? 'bg-emerald-600 text-[#ffffff] cursor-default'
                        : 'bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-[#ffffff] shadow-amber-500/25'
                    }`}
                  >
                    <i className={`fas ${proRequested ? 'fa-check' : requestingPro ? 'fa-spinner fa-spin' : 'fa-crown'}`}></i>
                    <span>
                      {proRequested ? 'Richiesta inviata' : requestingPro ? 'Invio...' : 'Richiedi Passaggio a PRO'}
                    </span>
                  </button>
                </div>
              )}

              {/* KPI Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
                <button
                  type="button"
                  onClick={() => handleSelectTab('users')}
                  className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 rounded-2xl p-4 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">Tiratori Società</div>
                  <div className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] mt-1.5 tabular-nums">
                    {stats.users || totalUsers}
                  </div>
                  <div className="text-[10px] text-[#c2410c] dark:text-[#fb923c] mt-2 font-black uppercase tracking-wider">Gestisci tiratori</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectTab('team')}
                  className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 rounded-2xl p-4 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">Squadre Attive</div>
                  <div className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] mt-1.5 tabular-nums">
                    {stats.teams || teams.length}
                  </div>
                  <div className="text-[10px] text-[#c2410c] dark:text-[#fb923c] mt-2 font-black uppercase tracking-wider">Gestisci squadre</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectTab('events')}
                  className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 rounded-2xl p-4 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">Gare Gestite</div>
                  <div className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] mt-1.5 tabular-nums">
                    {events.filter((e) => e.location === currentUser?.society).length}
                  </div>
                  <div className="text-[10px] text-[#c2410c] dark:text-[#fb923c] mt-2 font-black uppercase tracking-wider">Vai alle gare</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectTab('results')}
                  className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 rounded-2xl p-4 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-[10px] font-black text-neutral-500 dark:text-neutral-400 uppercase tracking-widest">Risultati Registrati</div>
                  <div className="text-2xl font-black text-neutral-900 dark:text-[#ffffff] mt-1.5 tabular-nums">
                    {allResults.length}
                  </div>
                  <div className="text-[10px] text-[#c2410c] dark:text-[#fb923c] mt-2 font-black uppercase tracking-wider">Consulta classifiche</div>
                </button>
              </div>

              {/* Quick Tools */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-5">
                <button
                  type="button"
                  onClick={() => handleSelectTab('events')}
                  className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 rounded-2xl p-5 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight">Gare &amp; Calendario</div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium mt-1.5">
                    Gestisci le competizioni ospitate dalla società e crea nuove squadre.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectTab('users')}
                  className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 rounded-2xl p-5 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight">Anagrafica Tiratori</div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium mt-1.5">
                    Consulta i tiratori della tua società e sincronizza le categorie FITAV.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectTab('profile')}
                  className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 rounded-2xl p-5 sm:p-6 text-left transition-all duration-300"
                >
                  <div className="text-sm font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight">Profilo &amp; Export Dati</div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 font-medium mt-1.5">
                    Aggiorna i contatti e lo sponsor del circolo ed esporta tutti i dati società in JSON o Excel.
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
                initialViewMode="list"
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
                    <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-orange-600/15 text-[#c2410c] dark:text-[#fb923c] flex items-center justify-center text-lg shrink-0">
                        <i className="fas fa-tasks"></i>
                      </div>
                      <span>Le tue gare - Gestione</span>
                    </h2>
                    <p className="text-neutral-500 dark:text-neutral-400 text-sm font-medium mt-1">
                      Gestisci le gare della tua società: iscrizioni, ordini di tiro, classifiche e pubblicazione sul portale.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 sm:flex w-full sm:w-auto items-center gap-1 p-1 bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shrink-0">
                    <button
                      type="button"
                      onClick={() => setResultsMode('events')}
                      className={`px-3 sm:px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap ${
                        resultsMode === 'events'
                          ? 'bg-orange-600 text-[#ffffff] shadow-sm'
                          : 'text-neutral-600 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-400'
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
                          : 'text-neutral-600 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-400'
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
                      newEventTrigger={eventsNewTrigger}
                      onToggleFAB={setHideEventsFab}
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
                    renderProUpsellCard(
                      'Risultati Tiratori & Indice RTE',
                      'Consulta i risultati completi dei tuoi iscritti, monitora le medie stagionali, l\'indice RTE e la dashboard analitica dedicata alla società.',
                      [
                        'Storico risultati per tiratore',
                        'Calcolo automatico indice RTE',
                        'Badge Società Ufficiale PRO',
                      ],
                      'fa-chart-bar'
                    )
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
                readOnly={!isMySocietyPro}
              />
            </Suspense>
          )}

          {currentTab === 'analytics' && (
            hasSectionAccess(appSettings, 'society_results_rte', currentUser) ? (
              <Suspense fallback={<SectionLoader />}>
                <SocietyAnalytics token={token} currentUser={currentUser} />
              </Suspense>
            ) : (
              renderProUpsellCard(
                'KPI & Analytics Reali',
                'Monitora in tempo reale la partecipazione alle gare della società, le medie per disciplina e categoria, i record storici e il confronto con l\'anno precedente.',
                [
                  'Grafico partecipanti per gara (evidenzia gare senza risultati)',
                  'Trend mensile e confronto rispetto all\'anno precedente',
                  'Medie per disciplina, categoria e Top 5 tiratori del circolo',
                  'Record societari aggiornati automaticamente',
                ],
                'fa-chart-pie'
              )
            )
          )}

          {currentTab === 'team' && (
            hasSectionAccess(appSettings, 'society_teams', currentUser) ? (
              <Suspense fallback={<SectionLoader />}>
                <TeamManagement
                  currentUser={currentUser}
                  token={token}
                  fetchAllResults={fetchAllResults}
                />
              </Suspense>
            ) : (
              renderProUpsellCard(
                'Gestione Squadre Società',
                'Crea e gestisci le squadre ufficiali del tuo circolo, convoca i tiratori, stampa gli statini e monitora le classifiche di squadra.',
                [
                  'Creazione rapida formazioni',
                  'Statini gara stampabili',
                  'Storico e rendimento squadre',
                ],
                'fa-users-cog'
              )
            )
          )}

          {currentTab === 'halloffame' && (
            hasSectionAccess(appSettings, 'society_halloffame', currentUser) ? (
              <HallOfFame user={currentUser} token={token} />
            ) : (
              renderProUpsellCard(
                'Hall of Fame del Circolo',
                'Celebra i podi, i titoli e i record dei tuoi tiratori con una bacheca d\'onore ufficiale dedicata alla tua società.',
                [
                  'Classifica trofei e vittorie',
                  'Archivio podi stagionali',
                  'Visibilità per tutti gli iscritti',
                ],
                'fa-medal'
              )
            )
          )}

          {currentTab === 'coach' && (
            hasSectionAccess(appSettings, 'ai_coach', currentUser) ? (
              <Suspense fallback={<SectionLoader />}>
                <AICoachPage competitions={competitions} cartridges={cartridges} user={currentUser} />
              </Suspense>
            ) : (
              renderProUpsellCard(
                'AI Coach Società',
                'Analizza dati tecnici, trend delle serie e suggerimenti personalizzati per supportare al meglio la preparazione agonistica.',
                [
                  'Analisi avanzata prestazioni',
                  'Consigli tecnici intelligenti',
                  'Accesso diretto da Console',
                ],
                'fa-robot'
              )
            )
          )}

          {currentTab === 'portal' && hasSectionAccess(appSettings, 'public_portal', currentUser) && (
            <div className="space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-orange-600/15 text-[#c2410c] dark:text-[#fb923c] flex items-center justify-center text-lg shrink-0">
                      <i className="fas fa-trophy"></i>
                    </div>
                    <span>Portale Risultati Live</span>
                  </h2>
                  <p className="text-neutral-500 dark:text-neutral-400 text-sm font-medium mt-1">
                    Portale pubblico integrato per tutte le società. Con il Piano PRO puoi generare anche la locandina PDF/QR con logo sponsor.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={copyPortalLink}
                    className="px-4 py-2.5 rounded-2xl bg-[#ffffff] dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-neutral-800 dark:text-[#ffffff] text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2"
                  >
                    <i className="fas fa-copy text-[#c2410c] dark:text-[#fb923c]"></i>
                    <span>Copia Link Pubblico</span>
                  </button>

                  {isMySocietyPro ? (
                    <button
                      type="button"
                      onClick={handlePortalPreview}
                      className="px-4 py-2.5 rounded-2xl bg-indigo-500/10 hover:bg-indigo-600 text-indigo-600 dark:text-indigo-400 hover:text-[#ffffff] border border-indigo-500/30 text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2"
                    >
                      <i className="fas fa-file-pdf"></i>
                      <span>Locandina PDF / QR</span>
                      <ProBadge size="xs" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={requestingPro || proRequested}
                      onClick={() => handleRequestProUpgrade('Locandina PDF / QR')}
                      className="px-4 py-2.5 rounded-2xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-400/40 text-[10px] font-black uppercase tracking-widest transition-all flex items-center gap-2 disabled:opacity-60"
                      title="Funzione PRO: richiedi l'upgrade per sbloccare la Locandina PDF/QR brandizzata"
                    >
                      <i className={`fas ${proRequested ? 'fa-check' : 'fa-lock'} text-[9px]`}></i>
                      <span>{proRequested ? 'Richiesta inviata' : 'Locandina PDF / QR'}</span>
                      <ProBadge size="xs" />
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-900/50 px-3 sm:px-5 pb-4">
                <Suspense fallback={<SectionLoader />}>
                  <PublicPortal token={token} embedded={true} />
                </Suspense>
              </div>
            </div>
          )}

          {currentTab === 'profile' && (
            <div className="space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-orange-600/20 text-orange-500 flex items-center justify-center text-lg shrink-0">
                      <i className="fas fa-user-cog"></i>
                    </div>
                    <span>Profilo Società &amp; Sistema</span>
                  </h2>
                  <p className="text-neutral-500 dark:text-neutral-400 text-sm font-medium mt-1">
                    Gestisci la scheda ufficiale della tua società, la password di accesso, lingua, notifiche e backup dati.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Inline Modifica Società module */}
                <form
                  onSubmit={handleSaveSocietyProfile}
                  className="lg:col-span-2 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-neutral-200 dark:border-neutral-800">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative group shrink-0">
                        <div
                          className={`w-16 h-16 rounded-2xl bg-neutral-100 dark:bg-neutral-950 border overflow-hidden flex items-center justify-center ${
                            isMySocietyPro
                              ? 'border-amber-400/70 dark:border-amber-500/60 ring-2 ring-amber-400/25'
                              : 'border-neutral-200 dark:border-neutral-800'
                          }`}
                        >
                          {socLogo ? (
                            <img src={socLogo} alt={t('club_logo_label')} className="w-full h-full object-cover" />
                          ) : (
                            <i className="fas fa-building text-2xl text-neutral-400 dark:text-neutral-500"></i>
                          )}
                        </div>
                        {isMySocietyPro && mySociety?.id && (
                          <label className="absolute inset-0 flex items-center justify-center bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity rounded-2xl cursor-pointer">
                            <i className="fas fa-camera text-[#ffffff] text-sm"></i>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              className="hidden"
                              onChange={handleSocietyLogoChange}
                            />
                          </label>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight">
                            Modifica Società
                          </h3>
                          {isMySocietyPro ? (
                            <ProBadge size="xs" />
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 text-[10px] font-black uppercase tracking-wider">
                              BASE
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 truncate">
                          {mySociety?.name || currentUser?.society || 'Società TAV'}
                          {isMySocietyPro && mySociety?.id ? ' · Clicca sul logo per cambiarlo (PNG, JPG, WEBP, GIF)' : ''}
                        </p>
                      </div>
                    </div>
                  </div>

                  {!mySociety?.id && (
                    <div className="rounded-xl border border-amber-300/70 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/25 p-4 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
                      <i className="fas fa-exclamation-triangle mt-0.5 shrink-0"></i>
                      <span>
                        Nessuna scheda trovata nell&apos;elenco Società TAV per <strong>{currentUser?.society || 'questo account'}</strong>. Contatta l&apos;amministratore per verificare l&apos;abbinamento.
                      </span>
                    </div>
                  )}

                  {mySociety?.id && !isMySocietyPro && (
                    <div className="rounded-xl border border-amber-300/80 dark:border-amber-500/40 bg-amber-50/90 dark:bg-amber-950/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                        <i className="fas fa-lock text-amber-600 dark:text-amber-400 mt-0.5 shrink-0"></i>
                        <span>
                          Nel piano <strong>Base</strong> i dati della scheda campo e lo Sponsor Ufficiale sono in sola lettura. Puoi comunque cambiare la password, la lingua e le notifiche qui a lato.
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={requestingPro || proRequested}
                        onClick={() => handleRequestProUpgrade('Modifica Scheda Società')}
                        className={`px-4 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider shrink-0 transition-colors flex items-center justify-center gap-1.5 ${
                          proRequested
                            ? 'bg-emerald-600 text-[#ffffff] cursor-default'
                            : 'bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-[#ffffff]'
                        }`}
                      >
                        <i className={`fas ${proRequested ? 'fa-check' : 'fa-crown'}`}></i>
                        <span>{proRequested ? 'Richiesta inviata' : 'Passa a PRO'}</span>
                      </button>
                    </div>
                  )}

                  {(() => {
                    const canEditClubCard = isMySocietyPro && Boolean(mySociety?.id);
                    const lockedInputClass =
                      'w-full bg-neutral-100 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-500 dark:text-neutral-400 cursor-not-allowed outline-none';
                    const fieldInputClass = canEditClubCard
                      ? 'w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none transition-colors'
                      : lockedInputClass;
                    const labelClass =
                      'text-[11px] font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wide block mb-1.5';

                    return (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {/* Always locked for society role */}
                          <div>
                            <label className={`${labelClass} flex items-center gap-1.5`}>
                              <span>{t('club_name_label')}</span>
                              <i className="fas fa-lock text-[9px] text-neutral-400" title="Non modificabile"></i>
                            </label>
                            <input
                              type="text"
                              value={mySociety?.name || currentUser?.society || ''}
                              disabled
                              readOnly
                              className={lockedInputClass}
                            />
                            <p className="text-[10px] text-neutral-500 dark:text-neutral-400 mt-1">
                              Il nome ufficiale della società non è modificabile.
                            </p>
                          </div>
                          <div>
                            <label className={`${labelClass} flex items-center gap-1.5`}>
                              <span>{t('club_code_label')}</span>
                              <i className="fas fa-lock text-[9px] text-neutral-400" title="Non modificabile"></i>
                            </label>
                            <input
                              type="text"
                              value={socCode}
                              disabled
                              readOnly
                              className={lockedInputClass}
                            />
                            <p className="text-[10px] text-neutral-500 dark:text-neutral-400 mt-1">
                              Codice FITAV assegnato dall&apos;amministratore.
                            </p>
                          </div>

                          {/* Sponsor Ufficiale integrated inside the form */}
                          <div
                            className={`sm:col-span-2 rounded-2xl p-4 border space-y-3 ${
                              isMySocietyPro
                                ? 'bg-amber-50/70 dark:bg-amber-500/10 border-amber-300/80 dark:border-amber-500/30'
                                : 'bg-neutral-50 dark:bg-neutral-950/50 border-neutral-200 dark:border-neutral-800'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="text-xs font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                                  <i className={`fas ${isMySocietyPro ? 'fa-handshake' : 'fa-lock'} text-[11px]`}></i>
                                  <span>Sponsor Ufficiale</span>
                                </div>
                                <p className="text-[11px] text-neutral-600 dark:text-neutral-400 mt-0.5">
                                  Mostrato sulla scheda società, nel portale risultati live e sulla locandina QR PDF.
                                </p>
                              </div>
                              <ProBadge size="xs" />
                            </div>

                            {isMySocietyPro ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                                <div>
                                  <label className="text-[11px] font-bold text-amber-800 dark:text-amber-300 block mb-1">
                                    Nome Sponsor (opzionale)
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={120}
                                    value={sponsorName}
                                    onChange={(e) => setSponsorName(e.target.value)}
                                    disabled={!canEditClubCard}
                                    placeholder="Es: Armeria Rossi"
                                    className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-amber-300/80 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-amber-500 outline-none"
                                  />
                                </div>
                                <div>
                                  <label className="text-[11px] font-bold text-amber-800 dark:text-amber-300 block mb-1">
                                    Sito Web Sponsor (opzionale)
                                  </label>
                                  <input
                                    type="url"
                                    maxLength={500}
                                    value={sponsorUrl}
                                    onChange={(e) => setSponsorUrl(e.target.value)}
                                    disabled={!canEditClubCard}
                                    placeholder="https://www.esempio.it"
                                    className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-amber-300/80 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-amber-500 outline-none"
                                  />
                                </div>
                                <div className="sm:col-span-2 flex flex-wrap items-center gap-3 pt-1">
                                  {sponsorLogo ? (
                                    <div className="h-12 w-24 rounded-xl bg-[#ffffff] border border-amber-300/70 p-1.5 flex items-center justify-center shrink-0">
                                      <img
                                        src={sponsorLogo}
                                        alt="Anteprima logo sponsor"
                                        className="max-h-full max-w-full object-contain"
                                      />
                                    </div>
                                  ) : (
                                    <div className="h-12 w-24 rounded-xl bg-[#ffffff] dark:bg-neutral-950 border border-dashed border-amber-300/80 dark:border-neutral-700 flex items-center justify-center text-neutral-400 text-xs shrink-0">
                                      <i className="fas fa-image"></i>
                                    </div>
                                  )}
                                  <label className="px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-800 dark:text-amber-300 text-xs font-bold cursor-pointer transition-colors">
                                    <i className="fas fa-upload mr-1.5"></i>
                                    {sponsorLogo ? 'Cambia logo sponsor' : 'Carica logo sponsor'}
                                    <input
                                      type="file"
                                      accept="image/png,image/jpeg,image/webp,image/gif"
                                      onChange={handleSponsorLogoChange}
                                      className="hidden"
                                    />
                                  </label>
                                  {sponsorLogo && (
                                    <button
                                      type="button"
                                      onClick={() => setSponsorLogo('')}
                                      className="px-3 py-2 rounded-xl bg-[#ffffff] dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 hover:bg-red-500/15 text-neutral-600 dark:text-neutral-300 hover:text-red-600 dark:hover:text-red-400 text-xs font-bold transition-colors"
                                    >
                                      <i className="fas fa-trash-alt mr-1"></i>
                                      Rimuovi
                                    </button>
                                  )}
                                  <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
                                    PNG, JPG, WEBP o GIF
                                  </span>
                                </div>
                                {sponsorName.trim() && isSafeHttpUrl(sponsorUrl) && (
                                  <div className="sm:col-span-2 text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                                    <i className="fas fa-link"></i>
                                    <a
                                      href={sponsorUrl.trim()}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="hover:underline truncate"
                                    >
                                      Anteprima link: {sponsorName.trim()}
                                    </a>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="text-xs text-neutral-500 dark:text-neutral-400">
                                {sponsorName ? (
                                  <span>Sponsor attuale: <strong>{sponsorName}</strong></span>
                                ) : (
                                  <span>Attiva il Piano PRO per inserire il tuo sponsor ufficiale.</span>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Club Details */}
                          <div>
                            <label className={labelClass}>{t('email')}</label>
                            <input
                              type="email"
                              value={socEmail}
                              onChange={(e) => setSocEmail(e.target.value)}
                              disabled={!canEditClubCard}
                              className={fieldInputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>{t('website_label')}</label>
                            <input
                              type="url"
                              value={socWebsite}
                              onChange={(e) => setSocWebsite(e.target.value)}
                              disabled={!canEditClubCard}
                              placeholder="https://..."
                              className={fieldInputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>{t('maps_link_label')}</label>
                            <input
                              type="url"
                              value={socGoogleMapsLink}
                              onChange={(e) => setSocGoogleMapsLink(e.target.value)}
                              disabled={!canEditClubCard}
                              placeholder="https://goo.gl/maps/..."
                              className={fieldInputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>{t('contact_name_label')}</label>
                            <input
                              type="text"
                              value={socContactName}
                              onChange={(e) => setSocContactName(e.target.value)}
                              disabled={!canEditClubCard}
                              className={fieldInputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>{t('address_label')}</label>
                            <input
                              type="text"
                              value={socAddress}
                              onChange={(e) => setSocAddress(e.target.value)}
                              disabled={!canEditClubCard}
                              className={fieldInputClass}
                            />
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className={labelClass}>{t('city_label')}</label>
                              <input
                                type="text"
                                value={socCity}
                                onChange={(e) => setSocCity(e.target.value)}
                                disabled={!canEditClubCard}
                                className={fieldInputClass}
                              />
                            </div>
                            <div>
                              <label className={labelClass}>{t('region_label')}</label>
                              <input
                                type="text"
                                value={socRegion}
                                onChange={(e) => setSocRegion(e.target.value)}
                                disabled={!canEditClubCard}
                                className={fieldInputClass}
                              />
                            </div>
                            <div>
                              <label className={labelClass}>{t('zip_label')}</label>
                              <input
                                type="text"
                                value={socZip}
                                onChange={(e) => setSocZip(e.target.value)}
                                disabled={!canEditClubCard}
                                className={fieldInputClass}
                              />
                            </div>
                          </div>
                          <div>
                            <label className={labelClass}>{t('landline_label')}</label>
                            <input
                              type="tel"
                              value={socPhone}
                              onChange={(e) => setSocPhone(e.target.value)}
                              disabled={!canEditClubCard}
                              className={fieldInputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>{t('mobile_label')}</label>
                            <input
                              type="tel"
                              value={socMobile}
                              onChange={(e) => setSocMobile(e.target.value)}
                              disabled={!canEditClubCard}
                              className={fieldInputClass}
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className={labelClass}>{t('opening_hours_label')}</label>
                            <input
                              type="text"
                              value={socOpeningHours}
                              onChange={(e) => setSocOpeningHours(e.target.value)}
                              disabled={!canEditClubCard}
                              placeholder={t('opening_hours_placeholder')}
                              className={fieldInputClass}
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className={labelClass}>{t('available_disciplines_label')}</label>
                            <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
                              {Object.values(Discipline)
                                .filter((d) => d !== Discipline.TRAINING)
                                .map((discValue) => {
                                  const legacyKey = discValue === Discipline.SK_ISSF ? 'SK_ISSF' : discValue;
                                  const isChecked =
                                    socDisciplines.includes(discValue) || socDisciplines.includes(legacyKey);
                                  return (
                                    <label
                                      key={discValue}
                                      className={`flex flex-col items-center justify-center p-2 rounded-xl border transition-all ${
                                        canEditClubCard ? 'cursor-pointer' : 'cursor-not-allowed opacity-70'
                                      } ${
                                        isChecked
                                          ? 'bg-orange-600/15 border-orange-600 text-orange-600 dark:text-orange-400'
                                          : 'bg-neutral-50 dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        className="hidden"
                                        checked={isChecked}
                                        disabled={!canEditClubCard}
                                        onChange={(e) => {
                                          if (!canEditClubCard) return;
                                          if (e.target.checked) {
                                            setSocDisciplines([
                                              ...socDisciplines.filter((d) => d !== legacyKey && d !== discValue),
                                              discValue,
                                            ]);
                                          } else {
                                            setSocDisciplines(
                                              socDisciplines.filter((d) => d !== discValue && d !== legacyKey)
                                            );
                                          }
                                        }}
                                      />
                                      <span className="text-xs font-black">{discValue}</span>
                                    </label>
                                  );
                                })}
                            </div>
                          </div>

                          <div>
                            <label className={labelClass}>{t('latitude_label')}</label>
                            <input
                              type="text"
                              value={socLat}
                              onChange={(e) => setSocLat(e.target.value)}
                              disabled={!canEditClubCard}
                              placeholder="Es: 41.9028"
                              className={fieldInputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>{t('longitude_label')}</label>
                            <input
                              type="text"
                              value={socLng}
                              onChange={(e) => setSocLng(e.target.value)}
                              disabled={!canEditClubCard}
                              placeholder="Es: 12.4964"
                              className={fieldInputClass}
                            />
                          </div>
                        </div>

                        <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap justify-end gap-3">
                          {canEditClubCard ? (
                            <button
                              type="submit"
                              disabled={isSavingSociety}
                              className="px-6 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 dark:hover:bg-orange-500 text-[#ffffff] text-xs font-bold transition-colors disabled:opacity-60 flex items-center gap-2"
                            >
                              <i className={`fas ${isSavingSociety ? 'fa-spinner fa-spin' : 'fa-save'}`}></i>
                              <span>{isSavingSociety ? 'Salvataggio...' : 'Salva Modifiche Società'}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={requestingPro || proRequested}
                              onClick={() => handleRequestProUpgrade('Modifica Scheda Società')}
                              className={`px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-colors flex items-center gap-2 ${
                                proRequested
                                  ? 'bg-emerald-600 text-[#ffffff] cursor-default'
                                  : 'bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-[#ffffff]'
                              }`}
                            >
                              <i className={`fas ${proRequested ? 'fa-check' : 'fa-crown'}`}></i>
                              <span>{proRequested ? 'Richiesta inviata' : 'Richiedi Piano PRO'}</span>
                            </button>
                          )}
                        </div>
                      </>
                    );
                  })()}
                </form>

                {/* Right Column: Password, Language, Notifications */}
                <div className="space-y-6 h-fit">
                  <ChangePasswordCard token={token} theme="console" />

                  <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-3">
                    <div>
                      <h3 className="text-base font-bold text-neutral-900 dark:text-[#ffffff] flex items-center gap-2">
                        <i className="fas fa-globe text-orange-500 text-sm"></i>
                        <span>Lingua Interfaccia</span>
                      </h3>
                      <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
                        Scegli la lingua della console società.
                      </p>
                    </div>
                    <select
                      value={profileLanguage}
                      disabled={isSavingLanguage}
                      onChange={(e) => handleLanguageChange(e.target.value)}
                      className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-sm text-neutral-900 dark:text-[#ffffff] focus:border-orange-600 outline-none disabled:opacity-60"
                    >
                      <option value="it">Italiano</option>
                      <option value="en">English</option>
                    </select>
                  </div>

                  <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4">
                    <div>
                      <h3 className="text-base font-bold text-neutral-900 dark:text-[#ffffff] flex items-center gap-2">
                        <i className="fas fa-bell text-orange-500 text-sm"></i>
                        <span>Notifiche Personali</span>
                      </h3>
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

                    <PushNotificationCard
                      token={token || (currentUser ? 'session' : '')}
                      globalEnabled={personalNotificationSettings.global_enabled}
                      compact
                    />
                  </div>
                </div>
              </div>

              {/* Esportazione Dati Società (JSON & Excel) */}
              <section className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-neutral-900 dark:text-[#ffffff]">
                      Esportazione Dati Società (JSON &amp; Excel)
                    </h3>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                      Scarica esclusivamente i dati della tua società: profilo del circolo, tiratori iscritti, squadre, gare gestite e risultati dei tuoi tiratori. Nessun dato globale o di altri club viene incluso.
                    </p>
                  </div>
                  <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 tabular-nums shrink-0">
                    {stats.users || totalUsers} tiratori · {stats.teams || teams.length} squadre · {events.filter((e) => e.location === currentUser?.society).length} gare
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={exportingSocietyData !== null}
                    onClick={handleExportSocietyExcel}
                    className="flex items-center justify-center gap-2.5 bg-emerald-600 hover:bg-emerald-700 text-[#ffffff] text-xs font-bold py-3.5 px-4 rounded-xl transition-colors whitespace-nowrap disabled:opacity-60 shadow-sm"
                  >
                    <i className={`fas ${exportingSocietyData === 'excel' ? 'fa-spinner fa-spin' : 'fa-file-excel'}`}></i>
                    <span>
                      {exportingSocietyData === 'excel' ? 'Generazione Excel...' : 'Esporta Excel (.xlsx)'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={exportingSocietyData !== null}
                    onClick={handleExportSocietyJson}
                    className="flex items-center justify-center gap-2.5 bg-neutral-100 dark:bg-neutral-950 hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-800 dark:text-[#ffffff] text-xs font-bold py-3.5 px-4 rounded-xl border border-neutral-200 dark:border-neutral-800 transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    <i className={`fas ${exportingSocietyData === 'json' ? 'fa-spinner fa-spin' : 'fa-file-code'} text-orange-600 dark:text-orange-400`}></i>
                    <span>
                      {exportingSocietyData === 'json' ? 'Generazione JSON...' : 'Esporta JSON Società'}
                    </span>
                  </button>
                </div>

                <div className="text-[11px] text-neutral-500 dark:text-neutral-400 flex items-center gap-2">
                  <i className="fas fa-shield-alt text-emerald-600 dark:text-emerald-400"></i>
                  <span>
                    Il file Excel organizza i dati in 5 fogli separati: Società, Tiratori, Squadre, Gare Gestite e Risultati Tiratori.
                  </span>
                </div>
              </section>

              {/* Archivio Snapshot Società (solo PRO, compressi gzip, ultimi 5) */}
              <SnapshotArchiveCard
                token={token}
                scope="society"
                isPro={isMySocietyPro}
                onRestored={() => {
                  onRefresh?.();
                }}
              />

              {/* FAQ & Installation Guide */}
              <div className="pt-4">
                <FAQSection role="society" theme="console" onReplayTour={onReplayTour} />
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
        show={
          (currentTab === 'events' || (currentTab === 'results' && resultsMode === 'events')) &&
          hasSectionAccess(appSettings, 'society_gare', currentUser) &&
          !hideEventsFab
        }
        label={t('new_event') || 'Nuovo Evento'}
        onClick={() => setEventsNewTrigger((prev) => prev + 1)}
      />
    </div>
  );
};

export default SocietyConsole;
