
import React from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { motion, useScroll, useMotionValueEvent } from 'motion/react';
import { hasSectionAccess } from '../lib/sectionAccess';

interface BottomNavigationProps {
  currentView: string;
  currentTab?: string | null;
  onNavigate: (view: any, tab?: string) => void;
  user?: any;
  appSettings?: any;
}

const BottomNavigation: React.FC<BottomNavigationProps> = ({ currentView, currentTab, onNavigate, user, appSettings }) => {
  const { t } = useLanguage();
  const [isVisible, setIsVisible] = React.useState(true);
  const { scrollY } = useScroll();

  useMotionValueEvent(scrollY, "change", (latest) => {
    const previous = scrollY.getPrevious() || 0;
    const diff = latest - previous;

    if (Math.abs(diff) > 5) {
      if (diff > 0 && latest > 50) {
        setIsVisible(false);
      } else if (diff < 0) {
        setIsVisible(true);
      }
    }
  });

  const canSeeLeTueGare =
    hasSectionAccess(appSettings, 'le_tue_gare', user) ||
    hasSectionAccess(appSettings, 'report', user) ||
    hasSectionAccess(appSettings, 'challenges', user) ||
    hasSectionAccess(appSettings, 'ai_coach', user);

  const canSeeWarehouse = hasSectionAccess(appSettings, 'warehouse', user);

  const canSeeGare =
    hasSectionAccess(appSettings, 'gare_calendario', user) ||
    hasSectionAccess(appSettings, 'gare_iscrizione', user) ||
    (user?.role === 'admin' && hasSectionAccess(appSettings, 'gare_risultati', user)) ||
    hasSectionAccess(appSettings, 'gare_regionali', user) ||
    (user?.role === 'society' && hasSectionAccess(appSettings, 'society_gare', user));

  const canSeeMySociety =
    user?.role === 'admin' ||
    (user?.role === 'society' &&
      (hasSectionAccess(appSettings, 'society_gare', user) ||
        hasSectionAccess(appSettings, 'society_shooters', user) ||
        hasSectionAccess(appSettings, 'society_teams', user) ||
        hasSectionAccess(appSettings, 'society_halloffame', user) ||
        hasSectionAccess(appSettings, 'ai_coach', user)));

  const canSeeManageEvents =
    user?.role === 'society' &&
    (hasSectionAccess(appSettings, 'society_gare', user) ||
      hasSectionAccess(appSettings, 'gare_risultati', user));

  const canSeeSocieties = hasSectionAccess(appSettings, 'societies', user);

  const navItems: { id: string; tab?: string; label: string; icon: string }[] = [];

  if (user?.role === 'admin') {
    navItems.push({ id: 'admin', tab: 'overview', label: 'ADMIN', icon: 'fa-user-shield' });
  }

  if (canSeeMySociety && user?.role === 'society') {
    navItems.push({ id: 'la-mia-societa', tab: 'overview', label: 'CONSOLE', icon: 'fa-user-shield' });
  }

  if (user?.role !== 'society' && canSeeLeTueGare) {
    navItems.push({ id: 'le-tue-gare', label: t('your_results'), icon: 'fa-list-ul' });
  }

  if (user?.role !== 'society' && canSeeWarehouse) {
    navItems.push({ id: 'warehouse', label: t('warehouse'), icon: 'fa-box-open' });
  }

  if (canSeeGare) {
    navItems.push(
      user?.role === 'society'
        ? { id: 'la-mia-societa', tab: 'events', label: t('events'), icon: 'fa-calendar-alt' }
        : { id: 'gare', label: t('events'), icon: 'fa-calendar-alt' }
    );
  }

  if (canSeeManageEvents) {
    navItems.push({
      id: 'la-mia-societa',
      tab: 'results',
      label: 'LE MIE GARE',
      icon: 'fa-tasks',
    });
  }

  if (canSeeSocieties) {
    navItems.push(
      user?.role === 'society'
        ? { id: 'la-mia-societa', tab: 'societies', label: t('societies'), icon: 'fa-building' }
        : { id: 'societies', label: t('societies'), icon: 'fa-building' }
    );
  }

  if (hasSectionAccess(appSettings, 'public_portal', user)) {
    navItems.push(
      user?.role === 'society'
        ? {
            id: 'la-mia-societa',
            tab: 'portal',
            label: t('results_portal') || 'RISULTATI ONLINE',
            icon: 'fa-trophy',
          }
        : {
            id: 'public-portal',
            label: t('results_portal') || 'RISULTATI ONLINE',
            icon: 'fa-trophy',
          }
    );
  }

  const normalizeTab = (tab?: string | null) => {
    if (!tab) return 'overview';
    if (tab === 'event-results') return 'results';
    if (tab === 'regionali') return 'regional-championships';
    if (tab === 'settings' || tab === 'system' || tab === 'settings-tab') return 'profile';
    return tab;
  };

  const resolvedTab = normalizeTab(currentTab);
  const isResultsTab = resolvedTab === 'results';
  const dedicatedSocietyTabs = new Set(['events', 'results', 'societies', 'portal']);

  return (
    <motion.nav 
      initial={false}
      animate={{ y: isVisible ? 0 : 100 }}
      transition={{ duration: 0.3, ease: 'easeInOut' }}
      className="sm:hidden fixed bottom-0 left-0 right-0 bg-[#ffffff]/95 dark:bg-neutral-950/95 backdrop-blur-xl border-t border-neutral-200 dark:border-neutral-800 z-[1000] pb-safe shadow-[0_-4px_20px_rgba(0,0,0,0.06)] dark:shadow-[0_-4px_20px_rgba(0,0,0,0.35)]"
    >
      <div className="flex items-center justify-around h-16 px-1 overflow-x-auto no-scrollbar scroll-shadows">
        {navItems.map((item) => {
          let isActive = false;
          if (user?.role === 'society' && item.id === 'la-mia-societa') {
            if (currentView === 'la-mia-societa') {
              if (item.tab === 'overview') {
                isActive = !dedicatedSocietyTabs.has(resolvedTab);
              } else {
                isActive = resolvedTab === item.tab;
              }
            }
          } else {
            isActive = item.tab
              ? currentView === item.id && (item.tab === 'results' ? isResultsTab : !isResultsTab)
              : currentView === item.id;
          }
          return (
            <button
              key={`${item.id}-${item.tab || 'default'}`}
              onClick={() => {
                onNavigate(item.id, item.tab);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`flex flex-col items-center justify-center flex-1 min-w-[66px] transition-all active:scale-95 ${
                isActive ? 'text-[#c2410c] dark:text-[#fb923c]' : 'text-neutral-500 dark:text-neutral-400'
              }`}
            >
              <div className={`relative flex items-center justify-center w-10 h-8 mb-0.5 rounded-xl transition-all ${
                isActive ? 'bg-orange-600/10' : ''
              }`}>
                <i className={`fas ${item.icon} text-base`}></i>
              </div>
              <span className={`text-[10px] font-bold uppercase tracking-tight truncate w-full text-center px-1 ${
                isActive ? 'text-[#c2410c] dark:text-[#fb923c]' : 'text-neutral-500 dark:text-neutral-400'
              }`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </motion.nav>
  );
};

export default BottomNavigation;
