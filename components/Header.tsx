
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

  const rawMenuItems = user?.role === 'society' ? [
    { id: 'home', label: t('home'), icon: 'fa-home', visible: true },
    { id: 'gare', label: t('events'), icon: 'fa-calendar-alt', visible: canSeeGare },
    { id: 'public-portal', label: t('results_portal') || 'Risultati Online', icon: 'fa-trophy', visible: canSeePublicPortal },
    { id: 'la-mia-societa', label: t('managed_races'), icon: 'fa-building', visible: canSeeMySociety },
    { id: 'societies', label: t('societies'), icon: 'fa-shield-alt', visible: canSeeSocieties },
  ] : user?.role === 'admin' ? [
    { id: 'home', label: t('home'), icon: 'fa-home', visible: true },
    { id: 'admin', tab: 'overview', label: 'Console Admin', icon: 'fa-user-shield', visible: true },
    { id: 'le-tue-gare', label: t('your_results'), icon: 'fa-list-ul', visible: true },
    { id: 'warehouse', label: t('warehouse'), icon: 'fa-box-open', visible: true },
    { id: 'gare', label: t('events'), icon: 'fa-calendar-alt', visible: true },
    { id: 'public-portal', label: t('results_portal') || 'Risultati Online', icon: 'fa-trophy', visible: true },
    { id: 'la-mia-societa', label: t('managed_races'), icon: 'fa-building', visible: true },
    { id: 'societies', label: t('societies'), icon: 'fa-shield-alt', visible: true },
  ] : [
    { id: 'home', label: t('home'), icon: 'fa-home', visible: true },
    { id: 'le-tue-gare', label: t('your_results'), icon: 'fa-list-ul', visible: canSeeLeTueGare },
    { id: 'warehouse', label: t('warehouse'), icon: 'fa-box-open', visible: canSeeWarehouse },
    { id: 'gare', label: t('events'), icon: 'fa-calendar-alt', visible: canSeeGare },
    { id: 'public-portal', label: t('results_portal') || 'Risultati Online', icon: 'fa-trophy', visible: canSeePublicPortal },
    { id: 'societies', label: t('societies'), icon: 'fa-shield-alt', visible: canSeeSocieties },
  ];

  const menuItems = rawMenuItems.filter(item => item.visible);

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
        ></div>
      )}

      {/* Sidebar for Desktop/Tablet */}
      <div 
        className={`fixed inset-y-0 left-0 w-72 bg-neutral-950 [.light-theme_&]:bg-[#ffffff] border-r border-neutral-800 [.light-theme_&]:border-neutral-200 z-[1200] transform transition-transform duration-300 ease-in-out shadow-xl ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="flex flex-col h-full">
          <div className="h-16 flex items-center justify-between px-6 border-b border-neutral-800 [.light-theme_&]:border-neutral-200">
            <h2 className="text-xs font-bold tracking-wider text-neutral-500 [.light-theme_&]:text-neutral-500 uppercase">{t('menu')}</h2>
            <button 
              onClick={() => setIsSidebarOpen(false)}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-white [.light-theme_&]:hover:text-neutral-900 hover:bg-neutral-900 [.light-theme_&]:hover:bg-neutral-100 transition-colors"
            >
              <i className="fas fa-times text-xs"></i>
            </button>
          </div>
          <nav className="flex-1 py-6 px-4 space-y-1.5 overflow-y-auto no-scrollbar">
            {menuItems.map((item) => (
              <button 
                key={item.id}
                onClick={() => {
                  onNavigate(item.id, (item as any).tab);
                  setIsSidebarOpen(false);
                }} 
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all group ${
                  currentView === item.id 
                    ? 'bg-orange-600 text-white shadow-sm' 
                    : 'text-neutral-400 [.light-theme_&]:text-neutral-600 hover:text-neutral-100 [.light-theme_&]:hover:text-neutral-900 bg-transparent hover:bg-neutral-900/60 [.light-theme_&]:hover:bg-neutral-100'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                    currentView === item.id 
                      ? 'bg-white/15' 
                      : 'bg-neutral-900 [.light-theme_&]:bg-neutral-100 group-hover:bg-neutral-800 [.light-theme_&]:group-hover:bg-neutral-200/70'
                  }`}>
                    <i className={`fas ${item.icon} text-xs transition-colors ${
                      currentView === item.id 
                        ? 'text-white' 
                        : 'text-neutral-400 [.light-theme_&]:text-neutral-500 group-hover:text-orange-600'
                    }`}></i>
                  </div>
                  <span>{item.label}</span>
                </div>
                <i className={`fas fa-chevron-right text-[9px] transition-all ${
                  currentView === item.id
                    ? 'text-white/80 opacity-100'
                    : 'text-neutral-600 [.light-theme_&]:text-neutral-400 opacity-0 group-hover:opacity-100'
                }`}></i>
              </button>
            ))}
          </nav>
          
          {/* Footer of Sidebar */}
          <div className="p-4 border-t border-neutral-800 [.light-theme_&]:border-neutral-200 space-y-3">
            <div className="px-1">
              <div className="text-[10px] font-bold text-neutral-500 uppercase tracking-[0.15em] mb-2 px-1">{t('language_label') || 'Lingua'}</div>
              <div className="flex gap-1.5 p-1 bg-neutral-900 [.light-theme_&]:bg-neutral-100 rounded-xl border border-neutral-800 [.light-theme_&]:border-neutral-200">
                <button 
                  onClick={() => setLanguage('it')}
                  className={`flex-1 py-1.5 rounded-lg text-[10px] font-bold tracking-wider transition-all ${
                    language === 'it' 
                      ? 'bg-orange-600 text-white shadow-sm' 
                      : 'text-neutral-400 [.light-theme_&]:text-neutral-600 hover:text-neutral-200 [.light-theme_&]:hover:text-neutral-900'
                  }`}
                >
                  ITA
                </button>
                <button 
                  onClick={() => setLanguage('en')}
                  className={`flex-1 py-1.5 rounded-lg text-[10px] font-bold tracking-wider transition-all ${
                    language === 'en' 
                      ? 'bg-orange-600 text-white shadow-sm' 
                      : 'text-neutral-400 [.light-theme_&]:text-neutral-600 hover:text-neutral-200 [.light-theme_&]:hover:text-neutral-900'
                  }`}
                >
                  ENG
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <header 
        className={`fixed top-0 left-0 right-0 bg-neutral-950/95 [.light-theme_&]:bg-[#ffffff]/95 backdrop-blur-xl border-b border-neutral-800 [.light-theme_&]:border-neutral-200 z-[1100] transition-all duration-300 ${!isHeaderVisible ? '-translate-y-full' : 'translate-y-0'}`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Row 1: Logo and User Actions */}
        <div className="flex items-center justify-between h-16">
          <div className="flex items-center gap-2 sm:gap-4">
            {/* Hamburger Menu Button - Desktop/Tablet Only */}
            {(currentView !== 'public-portal' || user) && (
              <button 
                onClick={() => setIsSidebarOpen(true)}
                className="hidden sm:flex h-9 px-3.5 rounded-xl items-center gap-2 bg-neutral-900 [.light-theme_&]:bg-[#ffffff] text-neutral-300 [.light-theme_&]:text-neutral-700 border border-neutral-800 [.light-theme_&]:border-neutral-200 hover:border-orange-500/50 hover:text-orange-600 transition-all active:scale-95 group"
                title={t('menu')}
              >
                <i className="fas fa-bars text-neutral-400 group-hover:text-orange-600 transition-colors text-xs"></i>
                <span className="text-xs font-bold uppercase tracking-wider">{t('menu')}</span>
              </button>
            )}

            <div className="hidden lg:flex items-center gap-1">
              <button 
                onClick={onGoBack} 
                disabled={!canGoBack}
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all ${canGoBack ? 'bg-neutral-900 [.light-theme_&]:bg-[#ffffff] text-neutral-300 [.light-theme_&]:text-neutral-700 hover:bg-neutral-800 [.light-theme_&]:hover:bg-neutral-100 border border-neutral-800 [.light-theme_&]:border-neutral-200' : 'bg-neutral-900/30 [.light-theme_&]:bg-neutral-100/60 text-neutral-700 [.light-theme_&]:text-neutral-300 border border-neutral-800/30 [.light-theme_&]:border-neutral-200/60 cursor-not-allowed'}`}
                title={t('previous')}
              >
                <i className="fas fa-chevron-left text-xs"></i>
              </button>
              <button 
                onClick={onGoForward} 
                disabled={!canGoForward}
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all ${canGoForward ? 'bg-neutral-900 [.light-theme_&]:bg-[#ffffff] text-neutral-300 [.light-theme_&]:text-neutral-700 hover:bg-neutral-800 [.light-theme_&]:hover:bg-neutral-100 border border-neutral-800 [.light-theme_&]:border-neutral-200' : 'bg-neutral-900/30 [.light-theme_&]:bg-neutral-100/60 text-neutral-700 [.light-theme_&]:text-neutral-300 border border-neutral-800/30 [.light-theme_&]:border-neutral-200/60 cursor-not-allowed'}`}
                title={t('next')}
              >
                <i className="fas fa-chevron-right text-xs"></i>
              </button>
            </div>
            <button 
              onClick={() => {
                if (currentView === 'public-portal' && !user) return;
                onNavigate('home');
              }}
              className={`flex items-center gap-3 hover:opacity-80 transition-opacity active:scale-95 ${currentView === 'public-portal' && !user ? 'cursor-default' : ''}`}
            >
              <img src="/icon.svg" alt="Clay Performance" className="w-9 h-9 rounded-lg shrink-0 shadow-sm" />
              <div className="text-left">
                <h1 className="text-base sm:text-lg font-black tracking-tight text-white [.light-theme_&]:text-neutral-900 leading-tight sm:leading-none text-left">
                  Clay <br className="sm:hidden" /> <span className="text-[#c2410c] dark:text-[#fb923c]">Performance</span>
                </h1>
              </div>
            </button>
          </div>

          <div className="flex items-center gap-2 sm:gap-4 relative profile-dropdown-container">
            {(currentView !== 'public-portal' || user) ? (
              <>
                <button 
                  onClick={() => {
                    if (!isProfileOpen) {
                      window.dispatchEvent(new CustomEvent('clay-tracker-close-menus'));
                      onRefreshUser?.();
                    }
                    setIsProfileOpen(!isProfileOpen);
                  }}
                  className={`flex items-center gap-2 sm:gap-3 px-2 sm:px-3 py-1.5 rounded-xl border transition-all active:scale-95 group ${currentView === 'admin' || isProfileOpen ? 'bg-orange-600 border-orange-500 shadow-sm' : 'bg-neutral-900 [.light-theme_&]:bg-[#ffffff] border-neutral-800 [.light-theme_&]:border-neutral-200 hover:border-orange-500/50'}`}
                >
                  <div className="hidden sm:block text-right">
                    <div className={`text-[10px] font-bold uppercase tracking-wider ${currentView === 'admin' || isProfileOpen ? 'text-orange-100' : 'text-neutral-500'}`}>
                      {user?.role === 'admin'
                        ? ((user?.is_super_admin || String(user?.email || '').trim().toLowerCase() === 'snecaj@gmail.com') ? 'Super Admin' : t('admin_role'))
                        : user?.role === 'society'
                          ? t('society_role')
                          : t('shooter_role')}
                    </div>
                    <div className={`text-sm font-bold ${currentView === 'admin' || isProfileOpen ? 'text-white' : 'text-neutral-200 [.light-theme_&]:text-neutral-800'}`}>
                      {user?.name} {user?.surname}
                    </div>
                  </div>
                  
                  {/* Explicit Label for Mobile */}
                  <span className={`sm:hidden text-[10px] font-bold uppercase tracking-wider ${currentView === 'admin' || isProfileOpen ? 'text-white' : 'text-neutral-500'}`}>
                    {isProfileOpen ? t('close_menu') : t('open_menu')}
                  </span>

                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all overflow-hidden ${currentView === 'admin' || isProfileOpen ? 'bg-white/20 text-white' : 'bg-neutral-800 [.light-theme_&]:bg-neutral-100 text-neutral-400 group-hover:text-orange-600'}`}>
                    {user?.avatar ? (
                      <img src={user.avatar} alt="Avatar" className="w-full h-full object-cover" />
                    ) : (
                      <i className={`fas ${user?.role === 'admin' ? 'fa-users-cog' : 'fa-user'}`}></i>
                    )}
                  </div>
                  <i className={`fas fa-chevron-down text-[10px] transition-transform duration-200 ${isProfileOpen ? 'rotate-180 text-white' : 'text-neutral-500'}`}></i>
                </button>

                {/* Profile Dropdown Menu */}
                {isProfileOpen && (
                  <div className="absolute top-full right-0 mt-2 w-64 bg-neutral-900 [.light-theme_&]:bg-[#ffffff] border border-neutral-800 [.light-theme_&]:border-neutral-200 rounded-2xl shadow-xl py-2 z-[1100] animate-in fade-in slide-in-from-top-2 duration-200 transition-colors">
                    <div className="px-4 py-3 border-b border-neutral-800 [.light-theme_&]:border-neutral-200 mb-1">
                      <div className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-1">{t('account')}</div>
                      <div className="text-sm font-bold text-white [.light-theme_&]:text-neutral-900 truncate">{user?.email}</div>
                      {user && !user.email_verified && (
                        <div className="text-[9px] font-bold text-orange-600 uppercase flex items-center gap-1 mt-1 font-mono">
                          <i className="fas fa-exclamation-triangle"></i>
                          {t('email_not_verified_label')}
                        </div>
                      )}
                    </div>
                    
                    <button 
                      onClick={() => {
                        if (user?.role === 'admin') {
                          onNavigate('admin', 'profile');
                        } else {
                          onNavigate('profile');
                        }
                        setIsProfileOpen(false);
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-semibold text-neutral-300 [.light-theme_&]:text-neutral-700 hover:bg-neutral-800 [.light-theme_&]:hover:bg-neutral-100 hover:text-white [.light-theme_&]:hover:text-neutral-900 transition-colors"
                    >
                      <i className="fas fa-user-circle w-5 text-neutral-500"></i>
                      {t('your_profile')}
                    </button>

                    {canSeePublicPortal && (
                      <div className="px-4 py-2 flex gap-1.5">
                        <button 
                          onClick={() => { onNavigate('public-portal'); setIsProfileOpen(false); }}
                          className="flex-1 flex items-center justify-center gap-2 py-2.5 px-3 bg-orange-600/10 text-orange-600 dark:text-orange-400 rounded-xl hover:bg-orange-600 hover:text-white transition-all text-[10px] font-bold uppercase tracking-wider border border-orange-500/20"
                          title={t('results_portal')}
                        >
                          <i className="fas fa-external-link-alt"></i>
                          {t('results_portal')}
                        </button>
                        <button 
                          onClick={() => {
                            const portalUrl = `${window.location.origin}/portal`;
                            navigator.clipboard.writeText(portalUrl).then(() => {
                              triggerToast(t('portal_link_copied'), 'success');
                            });
                          }}
                          className="px-3.5 flex items-center justify-center bg-neutral-800 [.light-theme_&]:bg-neutral-100 text-neutral-400 [.light-theme_&]:text-neutral-600 rounded-xl hover:bg-neutral-700 [.light-theme_&]:hover:bg-neutral-200 hover:text-white [.light-theme_&]:hover:text-neutral-900 transition-all border border-neutral-700 [.light-theme_&]:border-neutral-200 active:scale-95"
                          title={t('copy_portal_link')}
                        >
                          <i className="fas fa-copy"></i>
                        </button>
                      </div>
                    )}

                    {/* Language Selector in Profile Menu */}
                    <div className="px-4 py-2 border-t border-neutral-800 [.light-theme_&]:border-neutral-200 mt-1">
                        <div className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-2">{t('language_label') || 'Lingua'}</div>
                        <div className="flex gap-2">
                          <button 
                            onClick={() => { setLanguage('it'); setIsProfileOpen(false); }}
                            className={`flex-1 py-2 rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all ${language === 'it' ? 'bg-orange-600 text-white shadow-sm' : 'bg-neutral-800 [.light-theme_&]:bg-neutral-100 text-neutral-400 [.light-theme_&]:text-neutral-600 hover:text-neutral-200 [.light-theme_&]:hover:text-neutral-900'}`}
                          >
                            Italiano
                          </button>
                          <button 
                            onClick={() => { setLanguage('en'); setIsProfileOpen(false); }}
                            className={`flex-1 py-2 rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all ${language === 'en' ? 'bg-orange-600 text-white shadow-sm' : 'bg-neutral-800 [.light-theme_&]:bg-neutral-100 text-neutral-400 [.light-theme_&]:text-neutral-600 hover:text-neutral-200 [.light-theme_&]:hover:text-neutral-900'}`}
                          >
                            English
                          </button>
                        </div>
                      </div>
                    

                    {(user?.role === 'admin' || user?.role === 'society') && (
                      <div className="py-1 border-t border-neutral-800 [.light-theme_&]:border-neutral-200 mt-1">
                        <div className="px-4 py-1.5 text-[10px] font-bold text-neutral-500 uppercase tracking-wider">{t('management')}</div>
                        {user?.role === 'admin' ? (
                          <>
                            <button 
                              onClick={() => { onNavigate('admin', 'overview'); setIsProfileOpen(false); }}
                              className="w-full flex items-center gap-3 px-4 py-2 text-xs font-semibold text-neutral-300 [.light-theme_&]:text-neutral-700 hover:bg-orange-600 hover:text-white transition-colors"
                            >
                              <i className="fas fa-user-shield w-5 text-orange-500"></i>
                              Console Admin
                            </button>
                            <button 
                              onClick={() => { onNavigate('admin', 'releases'); setIsProfileOpen(false); }}
                              className="w-full flex items-center gap-3 px-4 py-2 text-xs font-semibold text-neutral-300 [.light-theme_&]:text-neutral-700 hover:bg-orange-600 hover:text-white transition-colors"
                            >
                              <i className="fas fa-sliders-h w-5 text-orange-500"></i>
                              Rilascio Sezioni
                            </button>
                            <button 
                              onClick={() => { onNavigate('admin', 'profile'); setIsProfileOpen(false); }}
                              className="w-full flex items-center gap-3 px-4 py-2 text-xs font-semibold text-neutral-300 [.light-theme_&]:text-neutral-700 hover:bg-neutral-800 [.light-theme_&]:hover:bg-neutral-100 hover:text-white [.light-theme_&]:hover:text-neutral-900 transition-colors"
                            >
                              <i className="fas fa-user-cog w-5 text-neutral-500"></i>
                              Profilo & Sistema
                            </button>
                          </>
                        ) : (
                          <>
                            <button 
                              onClick={() => { onNavigate('la-mia-societa', 'overview'); setIsProfileOpen(false); }}
                              className="w-full flex items-center gap-3 px-4 py-2 text-xs font-semibold text-neutral-300 [.light-theme_&]:text-neutral-700 hover:bg-orange-600 hover:text-white transition-colors"
                            >
                              <i className="fas fa-building w-5 text-orange-500"></i>
                              Console Società
                            </button>
                            <button 
                              onClick={() => { onNavigate('la-mia-societa', 'profile'); setIsProfileOpen(false); }}
                              className="w-full flex items-center gap-3 px-4 py-2 text-xs font-semibold text-neutral-300 [.light-theme_&]:text-neutral-700 hover:bg-neutral-800 [.light-theme_&]:hover:bg-neutral-100 hover:text-white [.light-theme_&]:hover:text-neutral-900 transition-colors"
                            >
                              <i className="fas fa-user-cog w-5 text-neutral-500"></i>
                              Profilo & Sistema
                            </button>
                          </>
                        )}
                      </div>
                    )}

                    {(canSeePrivacy || canSeeTerms) && (
                      <div className="py-1 border-t border-neutral-800 [.light-theme_&]:border-neutral-200 mt-1">
                        <div className="px-4 py-1 text-[10px] font-bold text-neutral-500 uppercase tracking-wider">
                          {language === 'it' ? 'Informative' : 'Legal'}
                        </div>
                        {canSeePrivacy && (
                          <button
                            type="button"
                            onClick={() => { onNavigate('privacy'); setIsProfileOpen(false); }}
                            className="w-full flex items-center gap-3 px-4 py-2 text-xs font-semibold text-neutral-300 [.light-theme_&]:text-neutral-700 hover:bg-neutral-800 [.light-theme_&]:hover:bg-neutral-100 hover:text-white [.light-theme_&]:hover:text-neutral-900 transition-colors"
                          >
                            <i className="fas fa-user-shield w-5 text-neutral-500"></i>
                            {language === 'it' ? 'Informativa Privacy' : 'Privacy Policy'}
                          </button>
                        )}
                        {canSeeTerms && (
                          <button
                            type="button"
                            onClick={() => { onNavigate('terms'); setIsProfileOpen(false); }}
                            className="w-full flex items-center gap-3 px-4 py-2 text-xs font-semibold text-neutral-300 [.light-theme_&]:text-neutral-700 hover:bg-neutral-800 [.light-theme_&]:hover:bg-neutral-100 hover:text-white [.light-theme_&]:hover:text-neutral-900 transition-colors"
                          >
                            <i className="fas fa-file-contract w-5 text-neutral-500"></i>
                            {language === 'it' ? "Termini d'uso" : 'Terms of Service'}
                          </button>
                        )}
                      </div>
                    )}

                    <div className="border-t border-neutral-800 [.light-theme_&]:border-neutral-200 mt-1 pt-1">
                      <button 
                        onClick={() => { onLogout?.(); setIsProfileOpen(false); }}
                        className="w-full flex items-center gap-3 px-4 py-2.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors"
                      >
                        <i className="fas fa-sign-out-alt w-5"></i>
                        {t('logout')}
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <button 
                onClick={() => onLoginClick ? onLoginClick() : window.location.href = '/'}
                className="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 transition-all shadow-sm active:scale-95"
              >
                {t('login')}
              </button>
            )}

            {!user && (
              <button 
                onClick={() => setLanguage(language === 'it' ? 'en' : 'it')} 
                className="w-9 h-9 rounded-xl bg-neutral-900 [.light-theme_&]:bg-[#ffffff] border border-neutral-800 [.light-theme_&]:border-neutral-200 flex items-center justify-center text-xs font-bold text-neutral-400 [.light-theme_&]:text-neutral-600 hover:text-orange-600 hover:border-orange-500/50 transition-all active:scale-95"
                title={language === 'it' ? 'Switch to English' : 'Passa all\'Italiano'}
              >
                {language.toUpperCase()}
              </button>
            )}

            <button 
              onClick={toggleTheme} 
              className="w-9 h-9 rounded-xl bg-neutral-900 [.light-theme_&]:bg-[#ffffff] border border-neutral-800 [.light-theme_&]:border-neutral-200 flex items-center justify-center text-neutral-400 [.light-theme_&]:text-neutral-600 hover:text-orange-600 hover:border-orange-500/50 transition-all active:scale-95"
              title={isLightMode ? (language === 'it' ? "Passa al tema scuro" : "Switch to dark mode") : (language === 'it' ? "Passa al tema chiaro" : "Switch to light mode")}
            >
              <i className={`fas ${isLightMode ? 'fa-moon' : 'fa-sun'} text-xs`}></i>
            </button>

            {(currentView !== 'public-portal' || user) && (
              <NotificationBell 
                token={user ? 'session' : ''} 
                onToggle={handleNotificationToggle}
              />
            )}
          </div>
        </div>

        {/* Navigation was here - moved to sidebar */}
      </div>
    </header>
    </>
  );
};

export default Header;
