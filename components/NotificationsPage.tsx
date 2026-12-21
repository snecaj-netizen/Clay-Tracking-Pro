import React from 'react';
import NotificationsManager from './NotificationsManager';
import { useLanguage } from '../contexts/LanguageContext';

interface NotificationsPageProps {
  token: string;
  userRole: string;
}

const NotificationsPage: React.FC<NotificationsPageProps> = ({ token, userRole }) => {
  const { t } = useLanguage();
  return (
    <div className="space-y-4">
      {/* Sticky Header Section */}
      <div className="sticky top-[var(--header-top)] z-40 bg-[#ffffff]/95 dark:bg-neutral-950/95 backdrop-blur-md -mx-4 px-4 py-2 sm:py-2.5 space-y-2 border-b border-neutral-200 dark:border-neutral-800 transition-all duration-300">
        <div className="flex items-center justify-between">
          <h2 className="text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight flex items-center gap-2">
            <i className="fas fa-bell text-[#c2410c] dark:text-[#fb923c]"></i>
            {t('notifications_label')}
          </h2>
        </div>
      </div>

      <div className="pt-2">
        <NotificationsManager 
          token={token} 
          userRole={userRole} 
        />
      </div>
    </div>
  );
};

export default NotificationsPage;
