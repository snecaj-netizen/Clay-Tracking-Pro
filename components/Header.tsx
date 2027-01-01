
import React, { useState, useEffect, useCallback } from 'react';
import NotificationBell from './NotificationBell';
import { useLanguage } from '../contexts/LanguageContext';
import { useUI } from '../contexts/UIContext';
import { hasSectionAccess, getSectionConfig } from '../lib/sectionAccess';

interface HeaderProps {
  currentView: string;
  onNavigate: (view: any, tab?: string) => void;
  onLogout?: () => void;
  user?: any;
  appSettings?: any;
  canGoBack?: boolean;
  canGoForward?: boolean;
  onGoBack?: () => void;
  onGoForward?: () => void;
  onLoginClick?: () => void;
  onRefreshUser?: () => void;
}

const Header: React.FC<HeaderProps> = ({ currentView, onNavigate, onLogout, user, appSettings, canGoBack, canGoForward, onGoBack, onGoForward, onLoginClick, onRefreshUser }) => {
  const { language, setLanguage, t } = useLanguage();
  const { triggerToast, isHeaderVisible } = useUI();
  const [isLightMode, setIsLightMode] = useState(true);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  useEffect(() => {
    // Update CSS variable based on header visibility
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
    const handleCloseAllMenus = () => {
      setIsProfileOpen(false);
      setIsNotificationOpen(false);
      setIsSidebarOpen(false);
    };

    window.addEventListener('clay-tracker-close-menus', handleCloseAllMenus);
    return () => window.removeEventListener('clay-tracker-close-menus', handleCloseAllMenus);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('.profile-dropdown-container')) {
        setIsProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsProfileOpen(false);
        setIsNotificationOpen(false);
        setIsSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    const savedTheme = localStorage.getItem('theme');
    // Default to light theme if no preference is saved
    if (savedTheme === 'dark') {
      setIsLightMode(false);
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light-theme');
    } else {
      setIsLightMode(true);
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light-theme');
    }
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

  const handleNotificationToggle = useCallback((isOpen: boolean) => {
    setIsNotificationOpen(isOpen);
  }, []);

  const canSeeGare =
    hasSectionAccess(appSettings, 'gare_calendario', user) ||
    hasSectionAccess(appSettings, 'gare_iscrizione', user) ||
    (user?.role === 'admin' && hasSectionAccess(appSettings, 'gare_risultati', user)) ||
    hasSectionAccess(appSettings, 'gare_regionali', user) ||
    (user?.role === 'society' && hasSectionAccess(appSettings, 'society_gare', user));

  const canSeeLeTueGare =
    hasSectionAccess(appSettings, 'le_tue_gare', user) ||
    hasSectionAccess(appSettings, 'report', user) ||
    hasSectionAccess(appSettings, 'challenges', user) ||
    hasSectionAccess(appSettings, 'community', user) ||
    hasSectionAccess(appSettings, 'ai_coach', user);

  const canSeeWarehouse = hasSectionAccess(appSettings, 'warehouse', user);
  const canSeeSocieties = hasSectionAccess(appSettings, 'societies', user);
  const canSeePublicPortal = hasSectionAccess(appSettings, 'public_portal', user);
  const canSeeMySociety =
    user?.role === 'admin' ||
    (user?.role === 'society' &&
      (hasSectionAccess(appSettings, 'society_gare', user) ||
        hasSectionAccess(appSettings, 'society_shooters', user) ||
        hasSectionAccess(appSettings, 'society_teams', user) ||
        hasSectionAccess(appSettings, 'society_halloffame', user) ||
        hasSectionAccess(appSettings, 'ai_coach', user)));

  const canSeePrivacy = Boolean(getSectionConfig(appSettings, 'privacy_policy').globalEnabled) || user?.role === 'admin';
  const canSeeTerms = Boolean(getSectionConfig(appSettings, 'terms_of_service').globalEnabled) || user?.role === 'admin';

  const isAnyMenuOpen = isProfileOpen || isNotificationOpen || isSidebarOpen;
  const isIt = language !== 'en';
  const portalSubtitle = user?.role === 'society'
    ? t('society_portal')
    : user?.role === 'admin'
      ? 'Console Amministratore'
      : t('shooter_portal');

  const navGroups: {
    label: string;
    items: { id: string; tab?: string; label: string; icon: string; visible: boolean }[];
  }[] = user?.role === 'society'
    ? [
        {
          label: isIt ? 'Principale' : 'Main',
          items: [
            { id: 'home', label: t('home'), icon: 'fa-home', visible: true },
            { id: 'la-mia-societa', label: t('managed_races'), icon: 'fa-building', visible: canSeeMySociety },
          ],
        },
        {
          label: isIt ? 'Gare & Portale' : 'Events & Portal',
          items: [
            { id: 'gare', label: t('events'), icon: 'fa-calendar-alt', visible: canSeeGare },
            { id: 'public-portal', label: t('results_portal') || 'Risultati Online', icon: 'fa-trophy', visible: canSeePublicPortal },
            { id: 'societies', label: t('societies'), icon: 'fa-shield-alt', visible: canSeeSocieties },
          ],
        },
      ]
    : user?.role === 'admin'
      ? [
          {
            label: isIt ? 'Principale' : 'Main',
            items: [
              { id: 'home', label: t('home'), icon: 'fa-home', visible: true },
              { id: 'admin', tab: 'overview', label: 'Console Admin', icon: 'fa-user-shield', visible: true },
            ],
          },
          {
            label: isIt ? 'Attività Tiratore' : 'Shooter Area',
            items: [
              { id: 'le-tue-gare', label: t('your_results'), icon: 'fa-list-ul', visible: true },
              { id: 'warehouse', label: t('warehouse'), icon: 'fa-box-open', visible: true },
            ],
          },
          {
            label: isIt ? 'Gare & Portale' : 'Events & Portal',
            items: [
              { id: 'gare', label: t('events'), icon: 'fa-calendar-alt', visible: true },
              { id: 'public-portal', label: t('results_portal') || 'Risultati Online', icon: 'fa-trophy', visible: true },
              { id: 'societies', label: t('societies'), icon: 'fa-shield-alt', visible: true },
            ],
          },
          {
            label: isIt ? 'Account' : 'Account',
            items: [
              { id: 'notifications', label: isIt ? 'Notifiche' : 'Notifications', icon: 'fa-bell', visible: Boolean(user) },
              { id: 'admin', tab: 'profile', label: isIt ? 'Profilo & Sistema' : 'Profile & System', icon: 'fa-user-cog', visible: Boolean(user) },
            ],
          },
        ]
      : [
          {
            label: isIt ? 'Principale' : 'Main',
            items: [
              { id: 'home', label: t('home'), icon: 'fa-home', visible: true },
              { id: 'le-tue-gare', label: t('your_results'), icon: 'fa-list-ul', visible: canSeeLeTueGare },
              { id: 'warehouse', label: t('warehouse'), icon: 'fa-box-open', visible: canSeeWarehouse },
            ],
          },
          {
            label: isIt ? 'Gare & Portale' : 'Events & Portal',
            items: [
              { id: 'gare', label: t('events'), icon: 'fa-calendar-alt', visible: canSeeGare },
              { id: 'public-portal', label: t('results_portal') || 'Risultati Online', icon: 'fa-trophy', visible: canSeePublicPortal },
              { id: 'societies', label: t('societies'), icon: 'fa-shield-alt', visible: canSeeSocieties },
            ],
          },
          {
            label: isIt ? 'Account' : 'Account',
            items: [
              { id: 'profile', label: t('your_profile'), icon: 'fa-user-circle', visible: Boolean(user) },
              { id: 'notifications', label: isIt ? 'Notifiche' : 'Notifications', icon: 'fa-bell', visible: Boolean(user) },
            ],
          },
        ];

  const visibleNavGroups = navGroups
    .map((group) => ({ ...group, items: group.items.filter((i) => i.visible) }))
    .filter((group) => group.items.length > 0);

  return (
    <>
      {isAnyMenuOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-[2px] z-[1080] animate-in fade-in duration-200"
          onClick={() => {
            setIsProfileOpen(false);
            setIsNotificationOpen(false);
            setIsSidebarOpen(false);
            window.dispatchEvent(new CustomEvent('clay-tracker-close-menus'));
          }}
        />
      )}

      {/* Sidebar Menu Drawer for Desktop/Tablet */}
      <aside
        aria-label={t('menu')}
        className={`fixed inset-y-0 left-0 w-72 bg-[#ffffff] dark:bg-neutral-950 border-r border-neutral-200 dark:border-neutral-800 z-[1200] transform transition-transform duration-200 ease-out shadow-2xl ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex flex-col h-full">
          {/* Brand Header */}
          <div className="h-16 px-5 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <img src="/icon.svg" alt="Clay Performance" className="w-9 h-9 rounded-xl shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-extrabold tracking-tight uppercase text-neutral-900 dark:text-[#ffffff] truncate">
                  Clay <span className="text-[#c2410c] dark:text-[#fb923c]">Performance</span>
                </div>
                <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 truncate">
                  {portalSubtitle}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsSidebarOpen(false)}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors shrink-0"
              aria-label={isIt ? 'Chiudi menu' : 'Close menu'}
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
                    const isActive =
                      item.id === 'admin'
                        ? currentView === 'admin' && item.tab === 'overview'
                        : currentView === item.id;
                    return (
                      <button
                        key={`${item.id}-${item.tab || 'default'}`}
                        type="button"
                        onClick={() => {
                          onNavigate(item.id, item.tab);
                          setIsSidebarOpen(false);
                        }}
                        className={`group w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors text-left whitespace-nowrap ${
                          isActive
                            ? 'bg-orange-600 text-[#ffffff]'
                            : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] hover:bg-neutral-100 dark:hover:bg-neutral-900'
                        }`}
                      >
                        <i
                          className={`fas ${item.icon} w-4 text-center transition-colors shrink-0 ${
                            isActive
                              ? 'text-[#ffffff]'
                              : 'text-neutral-400 dark:text-neutral-500 group-hover:text-[#c2410c] dark:group-hover:text-[#fb923c]'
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
          <div className="px-3 py-2.5 border-t border-neutral-200 dark:border-neutral-800 shrink-0">
            <div className="flex items-center justify-between gap-1.5">
              <div className="inline-flex items-center p-0.5 rounded-lg bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shrink-0">
                <button
                  type="button"
                  onClick={() => setLanguage('it')}
                  className={`px-2 py-1 rounded-md text-[10px] font-bold transition-colors ${
                    language === 'it'
                      ? 'bg-orange-600 text-[#ffffff]'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                  }`}
                >
                  ITA
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage('en')}
                  className={`px-2 py-1 rounded-md text-[10px] font-bold transition-colors ${
                    language === 'en'
                      ? 'bg-orange-600 text-[#ffffff]'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                  }`}
                >
                  ENG
                </button>
              </div>

              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="inline-flex items-center justify-center gap-1.5 h-7 px-2.5 rounded-lg bg-neutral-100 dark:bg-neutral-900 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-[11px] font-medium text-neutral-700 dark:text-neutral-300 transition-colors whitespace-nowrap"
                  title={isLightMode ? (isIt ? 'Tema scuro' : 'Dark mode') : (isIt ? 'Tema chiaro' : 'Light mode')}
                >
                  <i className={`fas ${isLightMode ? 'fa-moon' : 'fa-sun'} text-[10px] text-[#c2410c] dark:text-[#fb923c]`}></i>
                  <span>{isLightMode ? (isIt ? 'Scuro' : 'Dark') : (isIt ? 'Chiaro' : 'Light')}</span>
                </button>
                {user && onLogout && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsSidebarOpen(false);
                      onLogout();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 h-7 px-2.5 rounded-lg bg-neutral-100 dark:bg-neutral-900 hover:bg-red-50 dark:hover:bg-red-950/60 border border-neutral-200 dark:border-neutral-800 hover:border-red-200 dark:hover:border-red-900/60 text-[11px] font-medium text-red-600 dark:text-red-400 transition-colors whitespace-nowrap"
                  >
                    <i className="fas fa-sign-out-alt text-[10px]"></i>
                    <span>{t('logout')}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </aside>

      <header
        className={`fixed top-0 left-0 right-0 bg-[#ffffff]/95 dark:bg-neutral-950/95 backdrop-blur-md border-b border-neutral-200 dark:border-neutral-800 z-[1100] transition-transform duration-300 ${
          !isHeaderVisible ? '-translate-y-full' : 'translate-y-0'
        }`}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 gap-3">
            {/* Left Zone: Menu Button + History Nav + Brand */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              {(currentView !== 'public-portal' || user) && (
                <button
                  type="button"
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent('clay-tracker-close-menus'));
                    setIsSidebarOpen(true);
                  }}
                  className="hidden sm:inline-flex h-9 px-3.5 rounded-xl items-center gap-2 bg-neutral-100 dark:bg-neutral-900 hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-800 hover:border-orange-500/40 hover:text-[#c2410c] dark:hover:text-[#fb923c] transition-colors whitespace-nowrap shrink-0"
                  title={t('menu')}
                  aria-label={t('menu')}
                >
                  <i className="fas fa-bars text-xs"></i>
                  <span className="text-xs font-semibold">{t('menu')}</span>
                </button>
              )}

              <div className="hidden lg:inline-flex items-center rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-100/70 dark:bg-neutral-900/70 overflow-hidden divide-x divide-neutral-200 dark:divide-neutral-800 shrink-0">
                <button
                  type="button"
                  onClick={onGoBack}
                  disabled={!canGoBack}
                  className={`w-8 h-9 flex items-center justify-center transition-colors ${
                    canGoBack
                      ? 'text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 hover:text-[#c2410c] dark:hover:text-[#fb923c]'
                      : 'text-neutral-300 dark:text-neutral-700 cursor-not-allowed'
                  }`}
                  title={t('previous')}
                  aria-label={t('previous')}
                >
                  <i className="fas fa-chevron-left text-[11px]"></i>
                </button>
                <button
                  type="button"
                  onClick={onGoForward}
                  disabled={!canGoForward}
                  className={`w-8 h-9 flex items-center justify-center transition-colors ${
                    canGoForward
                      ? 'text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 hover:text-[#c2410c] dark:hover:text-[#fb923c]'
                      : 'text-neutral-300 dark:text-neutral-700 cursor-not-allowed'
                  }`}
                  title={t('next')}
                  aria-label={t('next')}
                >
                  <i className="fas fa-chevron-right text-[11px]"></i>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (currentView === 'public-portal' && !user) return;
                  onNavigate('home');
                }}
                className={`flex items-center gap-2.5 min-w-0 hover:opacity-85 transition-opacity ${
                  currentView === 'public-portal' && !user ? 'cursor-default' : ''
                }`}
              >
                <img src="/icon.svg" alt="Clay Performance" className="w-8 h-8 rounded-lg shrink-0" />
                <div className="min-w-0 text-left">
                  <span className="block text-sm sm:text-base font-black tracking-tight uppercase text-neutral-900 dark:text-[#ffffff] whitespace-nowrap truncate">
                    Clay <span className="text-[#c2410c] dark:text-[#fb923c]">Performance</span>
                  </span>
                </div>
              </button>
            </div>

            {/* Right Zone: Profile, Theme, Notifications */}
            <div className="flex items-center gap-2 shrink-0 relative profile-dropdown-container">
              {(currentView !== 'public-portal' || user) ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isProfileOpen) {
                        window.dispatchEvent(new CustomEvent('clay-tracker-close-menus'));
                        onRefreshUser?.();
                      }
                      setIsProfileOpen(!isProfileOpen);
                    }}
                    className={`flex items-center gap-2 sm:gap-2.5 h-9 pl-2 pr-2.5 sm:pl-3 sm:pr-2.5 rounded-xl border transition-colors ${
                      isProfileOpen
                        ? 'bg-orange-600/10 border-orange-500/40 text-[#c2410c] dark:text-[#fb923c]'
                        : 'bg-neutral-100 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 hover:border-orange-500/40'
                    }`}
                  >
                    <div className="hidden sm:block text-right leading-tight">
                      <div className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                        {user?.role === 'admin'
                          ? ((user?.is_super_admin || String(user?.email || '').trim().toLowerCase() === 'snecaj@gmail.com') ? 'Super Admin' : t('admin_role'))
                          : user?.role === 'society'
                            ? t('society_role')
                            : t('shooter_role')}
                      </div>
                      <div className="text-xs font-semibold text-neutral-900 dark:text-[#ffffff] max-w-[140px] truncate">
                        {user?.name} {user?.surname}
                      </div>
                    </div>

                    <span className="sm:hidden text-[11px] font-semibold text-neutral-700 dark:text-neutral-200">
                      {isProfileOpen ? t('close_menu') : t('open_menu')}
                    </span>

                    <div className="w-7 h-7 rounded-lg bg-[#ffffff] dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center overflow-hidden text-neutral-500 dark:text-neutral-400 shrink-0">
                      {user?.avatar ? (
                        <img src={user.avatar} alt="Avatar" className="w-full h-full object-cover" />
                      ) : (
                        <i className={`fas ${user?.role === 'admin' ? 'fa-user-shield' : 'fa-user'} text-[11px]`}></i>
                      )}
                    </div>
                    <i className={`fas fa-chevron-down text-[9px] text-neutral-500 dark:text-neutral-400 transition-transform duration-200 ${isProfileOpen ? 'rotate-180' : ''}`}></i>
                  </button>

                  {/* Profile Dropdown Menu */}
                  {isProfileOpen && (
                    <div className="absolute top-full right-0 mt-2 w-64 bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-xl py-2 z-[1100] animate-in fade-in slide-in-from-top-2 duration-200">
                      <div className="px-4 py-2.5 border-b border-neutral-200 dark:border-neutral-800 mb-1">
                        <div className="text-[10px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">{t('account')}</div>
                        <div className="text-xs font-bold text-neutral-900 dark:text-[#ffffff] truncate mt-0.5">{user?.email}</div>
                        {user && !user.email_verified && (
                          <div className="text-[10px] font-semibold text-[#c2410c] dark:text-[#fb923c] flex items-center gap-1 mt-1">
                            <i className="fas fa-exclamation-triangle text-[9px]"></i>
                            <span>{t('email_not_verified_label')}</span>
                          </div>
                        )}
                      </div>

                      <div className="px-2 space-y-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (user?.role === 'admin') {
                              onNavigate('admin', 'profile');
                            } else {
                              onNavigate('profile');
                            }
                            setIsProfileOpen(false);
                          }}
                          className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 hover:text-neutral-900 dark:hover:text-[#ffffff] transition-colors text-left"
                        >
                          <i className="fas fa-user-circle w-4 text-center text-neutral-400 dark:text-neutral-500"></i>
                          <span>{t('your_profile')}</span>
                        </button>
                      </div>

                      {canSeePublicPortal && (
                        <div className="px-3 py-2 flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onNavigate('public-portal');
                              setIsProfileOpen(false);
                            }}
                            className="flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 bg-orange-600/10 text-[#c2410c] dark:text-[#fb923c] rounded-xl hover:bg-orange-600 hover:text-[#ffffff] transition-colors text-[11px] font-semibold border border-orange-500/20 whitespace-nowrap"
                            title={t('results_portal')}
                          >
                            <i className="fas fa-external-link-alt text-[10px]"></i>
                            <span>{t('results_portal')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const portalUrl = `${window.location.origin}/portal`;
                              navigator.clipboard.writeText(portalUrl).then(() => {
                                triggerToast(t('portal_link_copied'), 'success');
                              });
                            }}
                            className="px-3 flex items-center justify-center bg-neutral-100 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 rounded-xl hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-[#ffffff] transition-colors border border-neutral-200 dark:border-neutral-800"
                            title={t('copy_portal_link')}
                          >
                            <i className="fas fa-copy text-xs"></i>
                          </button>
                        </div>
                      )}

                      {/* Language Selector */}
                      <div className="px-3 py-2 border-t border-neutral-200 dark:border-neutral-800 mt-1">
                        <div className="text-[10px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1.5 px-1">
                          {t('language_label') || 'Lingua'}
                        </div>
                        <div className="flex gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
                          <button
                            type="button"
                            onClick={() => { setLanguage('it'); setIsProfileOpen(false); }}
                            className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                              language === 'it'
                                ? 'bg-orange-600 text-[#ffffff]'
                                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                            }`}
                          >
                            Italiano
                          </button>
                          <button
                            type="button"
                            onClick={() => { setLanguage('en'); setIsProfileOpen(false); }}
                            className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                              language === 'en'
                                ? 'bg-orange-600 text-[#ffffff]'
                                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                            }`}
                          >
                            English
                          </button>
                        </div>
                      </div>

                      {(user?.role === 'admin' || user?.role === 'society') && (
                        <div className="px-2 py-1.5 border-t border-neutral-200 dark:border-neutral-800 mt-1 space-y-0.5">
                          <div className="px-2.5 py-1 text-[10px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                            {t('management')}
                          </div>
                          {user?.role === 'admin' ? (
                            <>
                              <button
                                type="button"
                                onClick={() => { onNavigate('admin', 'overview'); setIsProfileOpen(false); }}
                                className="group w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-orange-600 hover:text-[#ffffff] transition-colors text-left"
                              >
                                <i className="fas fa-user-shield w-4 text-center text-[#c2410c] dark:text-[#fb923c] group-hover:text-[#ffffff]"></i>
                                <span>Console Admin</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => { onNavigate('admin', 'releases'); setIsProfileOpen(false); }}
                                className="group w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-orange-600 hover:text-[#ffffff] transition-colors text-left"
                              >
                                <i className="fas fa-sliders-h w-4 text-center text-[#c2410c] dark:text-[#fb923c] group-hover:text-[#ffffff]"></i>
                                <span>Rilascio Sezioni</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => { onNavigate('admin', 'profile'); setIsProfileOpen(false); }}
                                className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 hover:text-neutral-900 dark:hover:text-[#ffffff] transition-colors text-left"
                              >
                                <i className="fas fa-user-cog w-4 text-center text-neutral-400 dark:text-neutral-500"></i>
                                <span>Profilo &amp; Sistema</span>
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => { onNavigate('la-mia-societa', 'overview'); setIsProfileOpen(false); }}
                                className="group w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-orange-600 hover:text-[#ffffff] transition-colors text-left"
                              >
                                <i className="fas fa-building w-4 text-center text-[#c2410c] dark:text-[#fb923c] group-hover:text-[#ffffff]"></i>
                                <span>Console Società</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => { onNavigate('la-mia-societa', 'profile'); setIsProfileOpen(false); }}
                                className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 hover:text-neutral-900 dark:hover:text-[#ffffff] transition-colors text-left"
                              >
                                <i className="fas fa-user-cog w-4 text-center text-neutral-400 dark:text-neutral-500"></i>
                                <span>Profilo &amp; Sistema</span>
                              </button>
                            </>
                          )}
                        </div>
                      )}

                      {(canSeePrivacy || canSeeTerms) && (
                        <div className="px-2 py-1.5 border-t border-neutral-200 dark:border-neutral-800 mt-1 space-y-0.5">
                          <div className="px-2.5 py-1 text-[10px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                            {isIt ? 'Informative' : 'Legal'}
                          </div>
                          {canSeePrivacy && (
                            <button
                              type="button"
                              onClick={() => { onNavigate('privacy'); setIsProfileOpen(false); }}
                              className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 hover:text-neutral-900 dark:hover:text-[#ffffff] transition-colors text-left"
                            >
                              <i className="fas fa-user-shield w-4 text-center text-neutral-400 dark:text-neutral-500"></i>
                              <span>{isIt ? 'Informativa Privacy' : 'Privacy Policy'}</span>
                            </button>
                          )}
                          {canSeeTerms && (
                            <button
                              type="button"
                              onClick={() => { onNavigate('terms'); setIsProfileOpen(false); }}
                              className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 hover:text-neutral-900 dark:hover:text-[#ffffff] transition-colors text-left"
                            >
                              <i className="fas fa-file-contract w-4 text-center text-neutral-400 dark:text-neutral-500"></i>
                              <span>{isIt ? "Termini d'uso" : 'Terms of Service'}</span>
                            </button>
                          )}
                        </div>
                      )}

                      <div className="border-t border-neutral-200 dark:border-neutral-800 mt-1 pt-1 px-2">
                        <button
                          type="button"
                          onClick={() => { onLogout?.(); setIsProfileOpen(false); }}
                          className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 transition-colors text-left"
                        >
                          <i className="fas fa-sign-out-alt w-4 text-center"></i>
                          <span>{t('logout')}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => onLoginClick ? onLoginClick() : window.location.href = '/'}
                  className="h-9 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-[#ffffff] text-xs font-bold transition-colors whitespace-nowrap"
                >
                  {t('login')}
                </button>
              )}

              {!user && (
                <button
                  type="button"
                  onClick={() => setLanguage(language === 'it' ? 'en' : 'it')}
                  className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-900 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-xs font-bold text-neutral-700 dark:text-neutral-300 hover:text-[#c2410c] dark:hover:text-[#fb923c] transition-colors shrink-0"
                  title={language === 'it' ? 'Switch to English' : "Passa all'Italiano"}
                >
                  {language.toUpperCase()}
                </button>
              )}

              <button
                type="button"
                onClick={toggleTheme}
                className="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-900 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:text-[#c2410c] dark:hover:text-[#fb923c] transition-colors shrink-0"
                title={isLightMode ? (isIt ? 'Passa al tema scuro' : 'Switch to dark mode') : (isIt ? 'Passa al tema chiaro' : 'Switch to light mode')}
                aria-label={isLightMode ? (isIt ? 'Passa al tema scuro' : 'Switch to dark mode') : (isIt ? 'Passa al tema chiaro' : 'Switch to light mode')}
              >
                <i className={`fas ${isLightMode ? 'fa-moon' : 'fa-sun'} text-xs`}></i>
              </button>

              {(currentView !== 'public-portal' || user) && (
                <NotificationBell
                  token={user ? 'session' : ''}
                  onToggle={handleNotificationToggle}
                  buttonClassName="w-9 h-9 rounded-xl bg-neutral-100 dark:bg-neutral-900 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:text-[#c2410c] hover:border-orange-500/50 dark:hover:text-[#fb923c] flex items-center justify-center transition-colors relative text-xs shrink-0"
                  onOpenNotifications={() => onNavigate('notifications')}
                />
              )}
            </div>
          </div>
        </div>
      </header>
    </>
  );
};

export default Header;
