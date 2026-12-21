
import React from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { motion, useScroll, useMotionValueEvent } from 'motion/react';
import { hasSectionAccess } from '../lib/sectionAccess';

interface BottomNavigationProps {
  currentView: string;
  onNavigate: (view: any, tab?: string) => void;
  user?: any;
  appSettings?: any;
}

const BottomNavigation: React.FC<BottomNavigationProps> = ({ currentView, onNavigate, user, appSettings }) => {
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
    hasSectionAccess(appSettings, 'gare_risultati', user) ||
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

  const canSeePublicPortal = hasSectionAccess(appSettings, 'public_portal', user);
  const canSeeSocieties = hasSectionAccess(appSettings, 'societies', user);

  const navItems: { id: string; tab?: string; label: string; icon: string }[] = [];

  if (user?.role === 'admin') {
    navItems.push({ id: 'admin', tab: 'overview', label: 'Admin', icon: 'fa-user-shield' });
  }

  if (user?.role !== 'society' && canSeeLeTueGare) {
    navItems.push({ id: 'le-tue-gare', label: t('your_results'), icon: 'fa-list-ul' });
  }

  if (user?.role !== 'society' && canSeeWarehouse) {
    navItems.push({ id: 'warehouse', label: t('warehouse'), icon: 'fa-box-open' });
  }

  if (canSeeGare) {
    navItems.push({ id: 'gare', label: t('events'), icon: 'fa-calendar-alt' });
  }

  if (canSeePublicPortal) {
    navItems.push({ id: 'public-portal', label: t('results') || 'Risultati', icon: 'fa-trophy' });
  }

  if (canSeeMySociety && user?.role === 'society') {
    navItems.push({ id: 'la-mia-societa', tab: 'overview', label: 'CONSOLE', icon: 'fa-user-shield' });
  }

  if (canSeeSocieties) {
    navItems.push({ id: 'societies', label: t('societies'), icon: 'fa-building' });
  }

  return (
    <motion.nav 
      initial={false}
      animate={{ y: isVisible ? 0 : 100 }}
      transition={{ duration: 0.3, ease: 'easeInOut' }}
      className="sm:hidden fixed bottom-0 left-0 right-0 bg-neutral-950/95 [.light-theme_&]:bg-[#ffffff]/95 backdrop-blur-xl border-t border-neutral-800 [.light-theme_&]:border-neutral-200 z-[1000] pb-safe shadow-[0_-4px_20px_rgba(0,0,0,0.08)]"
    >
      <div className="flex items-center justify-around h-16 px-1 overflow-x-auto no-scrollbar scroll-shadows">
        {navItems.map((item) => {
          const isActive = currentView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                onNavigate(item.id, item.tab);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`flex flex-col items-center justify-center flex-1 min-w-[66px] transition-all active:scale-95 ${
                isActive ? 'text-orange-600' : 'text-neutral-500'
              }`}
            >
              <div className={`relative flex items-center justify-center w-10 h-8 mb-0.5 rounded-xl transition-all ${
                isActive ? 'bg-orange-600/10' : ''
              }`}>
                <i className={`fas ${item.icon} text-base`}></i>
              </div>
              <span className={`text-[10px] font-bold tracking-tight truncate w-full text-center px-1 ${
                isActive ? 'text-orange-600' : 'text-neutral-500'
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
