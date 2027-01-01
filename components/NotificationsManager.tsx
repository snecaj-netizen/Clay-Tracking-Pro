import React, { useState, useEffect } from 'react';
import SocietySearch from './SocietySearch';
import ShooterSearch from './ShooterSearch';
import PushNotificationCard from './PushNotificationCard';
import { useUI } from '../contexts/UIContext';
import { useLanguage } from '../contexts/LanguageContext';

interface NotificationsManagerProps {
  token: string;
  userRole: string;
}

export default function NotificationsManager({ token, userRole }: NotificationsManagerProps) {
  const { triggerConfirm, triggerToast } = useUI();
  const { t } = useLanguage();
  const [notifications, setNotifications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [societies, setSocieties] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'list' | 'control'>('list');
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const [personalGlobalEnabled, setPersonalGlobalEnabled] = useState(true);
  
  // Control Panel States
  const [globalEnabled, setGlobalEnabled] = useState(true);
  const [mutedEntities, setMutedEntities] = useState<{id: string, name: string, type: 'society' | 'shooter'}[]>([]);
  const [templates, setTemplates] = useState({
    new_competition: "Nuova gara pubblicata: {competition_name} presso {society_name}!",
    score_update: "Risultati aggiornati per {competition_name}. Controlla la tua posizione!",
    new_challenge: "{shooter_name} ti ha sfidato! Accetta la sfida nel tuo profilo.",
    challenge_completed: "Sfida completata! {winner_name} ha vinto contro {loser_name}!",
    competition_reminder: "Com'è andata oggi a {competition_name}? Inserisci il risultato per vedere come cambia la tua media!"
  });
  const [rateLimit, setRateLimit] = useState(5); // max per day
  const [showMuteForm, setShowMuteForm] = useState(false);
  const [muteId, setMuteId] = useState('');
  const [muteType, setMuteType] = useState<'society' | 'shooter'>('society');
  
  // Admin Specific Settings
  const [blockOtherUsersNotifications, setBlockOtherUsersNotifications] = useState(false);
  const [adminCompactMode, setAdminCompactMode] = useState(false);
  
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [singleUserQuery, setSingleUserQuery] = useState('');
  const [singleUserOpen, setSingleUserOpen] = useState(false);

  // Form states
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [targetType, setTargetType] = useState('all_shooters');
  const [targetId, setTargetId] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [sendPush, setSendPush] = useState(true);
  const [sendEmail, setSendEmail] = useState(false);
  const [sendResult, setSendResult] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [emailStatus, setEmailStatus] = useState<{ configured: boolean; provider?: 'resend' | 'smtp' | 'none'; verified: boolean | null; from: string; error?: string } | null>(null);
  const [checkingEmail, setCheckingEmail] = useState(false);
  const [sending, setSending] = useState(false);
  const [showSendForm, setShowSendForm] = useState(false);
  const [selectedNotifications, setSelectedNotifications] = useState<number[]>([]);

  const isAdmin = userRole === 'admin';

  useEffect(() => {
    fetchNotifications();
    fetchPersonalSettings();
    if (isAdmin) {
      fetchSocieties();
      fetchUsers();
      fetchSettings();
    }

    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'CLAY_PUSH_RECEIVED') {
        fetchNotifications();
      }
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }
    return () => {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [token, isAdmin]);

  const fetchPersonalSettings = async () => {
    try {
      const res = await fetch('/api/notification-settings', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setPersonalGlobalEnabled(data.global_enabled !== false);
      }
    } catch {
      // ignore transient error
    }
  };

  const togglePersonalNotifications = async () => {
    const next = !personalGlobalEnabled;
    try {
      const res = await fetch('/api/notification-settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ global_enabled: next, muted_entities: [] })
      });
      if (res.ok) {
        setPersonalGlobalEnabled(next);
        triggerToast(t('settings_saved_success'), 'success');
        window.dispatchEvent(new CustomEvent('clay-push-status-updated'));
      } else {
        triggerToast(t('settings_save_error'), 'error');
      }
    } catch {
      triggerToast(t('settings_save_error'), 'error');
    }
  };

  const fetchSettings = async () => {
    try {
      const res = await fetch('/api/admin/notification-settings', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setGlobalEnabled(data.global_enabled);
        setRateLimit(data.rate_limit);
        if (data.templates) setTemplates(data.templates);
        if (data.muted_entities) setMutedEntities(data.muted_entities);
        setBlockOtherUsersNotifications(!data.admin_notifications_enabled);
        setAdminCompactMode(data.admin_compact_mode);
      }
    } catch (err) {
      if (err instanceof Error && err.message !== 'Failed to fetch') {
        console.error('Error fetching notification settings:', err);
      }
    }
  };

  const handleSaveSettings = async () => {
    try {
      const res = await fetch('/api/admin/notification-settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          global_enabled: globalEnabled,
          rate_limit: rateLimit,
          templates,
          muted_entities: mutedEntities,
          admin_notifications_enabled: !blockOtherUsersNotifications,
          admin_compact_mode: adminCompactMode
        })
      });

      if (res.ok) {
        triggerToast(t('settings_saved_success'), 'success');
      } else {
        const data = await res.json();
        triggerToast(data.error || t('settings_save_error'), 'error');
      }
    } catch (err) {
      console.error('Error saving notification settings:', err);
      triggerToast(t('error_save_generic'), 'error');
    }
  };

  const fetchUsers = async () => {
    try {
      const res = await fetch('/api/admin/users?lite=true', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : (data.users || []);
        setAllUsers(list);
        setUsers(list.filter((u: any) => u.role !== 'society'));
      }
    } catch (err) {
      if (err instanceof Error && err.message !== 'Failed to fetch') {
        console.error('Error fetching users:', err);
      }
    }
  };

  const fetchSocieties = async () => {
    try {
      const res = await fetch('/api/societies', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setSocieties(data);
      }
    } catch (err) {
      if (err instanceof Error && err.message !== 'Failed to fetch') {
        console.error('Error fetching societies:', err);
      }
    }
  };

  const checkEmailStatus = async (verify = false) => {
    if (!isAdmin) return;
    setCheckingEmail(true);
    try {
      const res = await fetch(`/api/admin/email-status${verify ? '?verify=1' : ''}`, {
        headers: { 'Authorization': `Bearer ${token}` },
        cache: 'no-store'
      });
      if (res.ok) {
        const data = await res.json();
        setEmailStatus(data);
      }
    } catch {
      // ignore network blips
    } finally {
      setCheckingEmail(false);
    }
  };

  useEffect(() => {
    if (showSendForm && isAdmin && !emailStatus) {
      checkEmailStatus(false);
    }
  }, [showSendForm, isAdmin]);

  const applyDomainMigrationPreset = () => {
    setTitle('Clay Performance ha un nuovo indirizzo ufficiale!');
    setBody(
      [
        'Abbiamo attivato il nuovo dominio ufficiale: https://www.clayperformance.it',
        '',
        'Se avevi salvato l\'app usando il vecchio link di Railway, ti consigliamo di aggiornarla subito per ricevere tutti gli aggiornamenti e la nuova icona:',
        '',
        '1) Elimina la vecchia icona di Clay Performance dalla schermata Home.',
        '2) Apri https://www.clayperformance.it nel browser.',
        '3) Salvala di nuovo sulla Home:',
        '   • iPhone (Safari): tocca Condividi → Aggiungi a Home.',
        '   • Android (Chrome): tocca il menu (⋮) → Installa app / Aggiungi a schermata Home.',
        '4) Effettua l\'accesso con le tue credenziali abituali (tutti i tuoi dati e risultati sono già lì).',
        '',
        'Per qualsiasi domanda puoi rispondere direttamente a questa email o scrivere a info@clayperformance.it.',
      ].join('\n')
    );
    setSendPush(true);
    setSendEmail(true);
    setTargetType('all_users');
    setTargetId('');
    setSingleUserQuery('');
    setSendResult(null);
  };

  const getUserDisplayName = (u: any) => {
    if (!u) return '';
    if (u.role === 'society') return String(u.name || u.society || 'Società').trim();
    return `${String(u.surname || '').trim()} ${String(u.name || '').trim()}`.trim() || String(u.email || `Utente #${u.id}`);
  };

  const executeSendNotification = async () => {
    setSending(true);
    setSendResult(null);
    try {
      const res = await fetch('/api/admin/notifications/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          title,
          body,
          targetType,
          targetId,
          scheduledAt: scheduledAt || null,
          sendPush,
          sendEmail,
        })
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const hasEmailIssue = Boolean(sendEmail && (data.smtpConfigured === false || Number(data.failedEmailCount || 0) > 0));
        if (!hasEmailIssue) {
          setTitle('');
          setBody('');
          setScheduledAt('');
          setTargetId('');
          setSingleUserQuery('');
        }
        setSendResult({
          type: hasEmailIssue ? 'error' : 'success',
          text: data.message || 'Comunicazione inviata con successo.'
        });
        fetchNotifications();
      } else {
        setSendResult({
          type: 'error',
          text: data.error || t('send_error_msg')
        });
      }
    } catch (err) {
      console.error('Error sending notification:', err);
      setSendResult({
        type: 'error',
        text: t('error_send_generic')
      });
    } finally {
      setSending(false);
    }
  };

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !body || !isAdmin) return;
    if (!sendPush && !sendEmail) {
      setSendResult({ type: 'error', text: 'Seleziona almeno un canale di invio (notifica o email).' });
      return;
    }
    if ((targetType === 'specific_society' || targetType === 'shooters_of_society' || targetType === 'specific_user') && !targetId) {
      setSendResult({ type: 'error', text: 'Seleziona il destinatario specifico prima di inviare.' });
      return;
    }

    if (sendEmail && targetType !== 'specific_user' && targetType !== 'specific_society') {
      const targetLabel =
        targetType === 'all_users'
          ? 'tutti gli utenti (tiratori + società)'
          : targetType === 'all_shooters'
            ? 'tutti i tiratori'
            : targetType === 'all_societies'
              ? 'tutte le società'
              : targetType === 'shooters_of_society'
                ? `tutti i tiratori della società ${targetId}`
                : 'tutti i destinatari selezionati';
      triggerConfirm(
        'Conferma invio email massivo',
        `Stai per inviare una email da info@clayperformance.it a ${targetLabel}. Le email segnaposto o gli account sospesi verranno saltati automaticamente. Vuoi procedere?`,
        executeSendNotification,
        'Invia adesso',
        'primary'
      );
      return;
    }

    await executeSendNotification();
  };

  const fetchNotifications = async () => {
    try {
      const endpoint = isAdmin ? '/api/admin/notifications' : '/api/notifications';
      const res = await fetch(endpoint, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setNotifications(data);
      }
    } catch (err) {
      if (err instanceof Error && err.message !== 'Failed to fetch') {
        console.error('Error fetching notifications:', err);
      }
    } finally {
      setLoading(false);
    }
  };

  const markAsRead = async (id: number) => {
    try {
      const endpoint = isAdmin ? `/api/admin/notifications/${id}/read` : `/api/notifications/${id}/read`;
      const res = await fetch(endpoint, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
      }
    } catch (err) {
      if (err instanceof Error && err.message !== 'Failed to fetch') {
        console.error('Error marking notification as read:', err);
      }
    }
  };

  const handleMarkAllAsRead = async () => {
    if (markingAllRead) return;
    setMarkingAllRead(true);
    try {
      const endpoint = isAdmin ? '/api/admin/notifications/read-all' : '/api/notifications/read-all';
      const res = await fetch(endpoint, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        setNotifications(prev => prev.map(n => ({ ...n, read: true })));
        triggerToast('Tutte le notifiche segnate come lette.', 'success');
      }
    } catch {
      triggerToast('Errore durante l’aggiornamento delle notifiche.', 'error');
    } finally {
      setMarkingAllRead(false);
    }
  };

  const handleOpenNotification = (notif: any) => {
    if (!notif.read) {
      markAsRead(notif.id);
    }
    if (notif.url && String(notif.url).startsWith('/') && notif.url !== '/notifications') {
      window.history.pushState({}, '', notif.url);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  const getNotifIconMeta = (notif: any) => {
    const text = `${notif?.title || ''} ${notif?.url || ''}`.toLowerCase();
    if (text.includes('sfid') || text.includes('challenge')) {
      return { icon: 'fa-bolt', tone: 'bg-rose-500/15 border-rose-500/30 text-rose-400' };
    }
    if (text.includes('risultat') || text.includes('classifica') || text.includes('hall')) {
      return { icon: 'fa-trophy', tone: 'bg-amber-500/15 border-amber-500/30 text-amber-400' };
    }
    if (text.includes('gara') || text.includes('iscriz') || text.includes('/events') || text.includes('/gare')) {
      return { icon: 'fa-calendar-check', tone: 'bg-sky-500/15 border-sky-500/30 text-sky-400' };
    }
    if (text.includes('broadcast') || text.includes('admin')) {
      return { icon: 'fa-bullhorn', tone: 'bg-orange-500/15 border-orange-500/30 text-orange-400' };
    }
    return { icon: 'fa-bell', tone: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400' };
  };

  const deleteNotification = async (id: number) => {
    triggerConfirm(
      t('delete_notification_title'),
      t('confirm_delete_notification'),
      async () => {
        try {
          const endpoint = isAdmin ? `/api/admin/notifications/${id}` : `/api/notifications/${id}`;
          const res = await fetch(endpoint, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (res.ok) {
            setNotifications(prev => prev.filter(n => n.id !== id));
            setSelectedNotifications(prev => prev.filter(nId => nId !== id));
          }
        } catch (err) {
          console.error('Error deleting notification:', err);
        }
      },
      t('delete_btn'),
      'danger'
    );
  };

  const handleBulkDelete = () => {
    if (selectedNotifications.length === 0) return;
    triggerConfirm(
      t('delete_notifications_title'),
      t('confirm_delete_notifications_count').replace('{{count}}', selectedNotifications.length.toString()),
      async () => {
        setLoading(true);
        try {
          const endpoint = isAdmin ? '/api/admin/notifications/bulk-delete' : '/api/notifications/bulk-delete';
          await fetch(endpoint, {
            method: 'POST',
            headers: { 
              'Authorization': `Bearer ${token}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ ids: selectedNotifications })
          });
          await fetchNotifications();
          setSelectedNotifications([]);
          triggerToast('Notifiche selezionate eliminate.', 'info');
        } catch (err) {
          console.error('Error deleting notifications:', err);
          triggerToast(t('delete_error_msg'), 'error');
        } finally {
          setLoading(false);
        }
      },
      t('delete_btn'),
      'danger'
    );
  };

  const handleAddMute = () => {
    if (!muteId) return;
    const name = muteType === 'society' 
      ? societies.find(s => s.id === muteId)?.name || `${t('society')} #${muteId}`
      : `${t('shooter')} #${muteId}`;
    
    setMutedEntities([...mutedEntities, { id: muteId, name, type: muteType }]);
    setMuteId('');
    setShowMuteForm(false);
  };

  const removeMute = (id: string) => {
    setMutedEntities(mutedEntities.filter(e => e.id !== id));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <i className="fas fa-spinner fa-spin text-orange-500 text-2xl"></i>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight flex items-center gap-2.5">
            <i className="fas fa-bell text-[#c2410c] dark:text-[#fb923c]"></i>
            <span>{t('notifications_management')}</span>
          </h2>
          <p className="text-xs sm:text-sm font-medium text-neutral-500 dark:text-neutral-400 mt-0.5">
            {isAdmin ? t('notifications_desc_admin') : t('notifications_desc_user')}
          </p>
        </div>
        
        {isAdmin && (
          <div className="grid grid-cols-2 sm:flex w-full sm:w-auto max-w-full bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 self-start sm:self-auto">
            <button 
              onClick={() => setActiveTab('list')}
              className={`px-3 sm:px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${activeTab === 'list' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
            >
              <i className="fas fa-list text-[11px]"></i> <span>{t('list_label')}</span>
            </button>
            <button 
              onClick={() => setActiveTab('control')}
              className={`px-3 sm:px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${activeTab === 'control' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
            >
              <i className="fas fa-cog text-[11px]"></i>
              <span className="sm:hidden">Controllo</span>
              <span className="hidden sm:inline">{t('control_panel_label')}</span>
            </button>
          </div>
        )}
      </div>

      {activeTab === 'list' ? (
        <>
          {/* Push & Device Diagnostics Card */}
          <div className="mb-4 space-y-3">
            <PushNotificationCard token={token} globalEnabled={isAdmin ? globalEnabled : personalGlobalEnabled} />

            {!isAdmin && (
              <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
                <div>
                  <p className="text-xs font-bold text-neutral-900 dark:text-[#ffffff]">Ricezione notifiche sull&apos;account</p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    {personalGlobalEnabled ? 'Attive su gare, risultati e avvisi' : 'Notifiche momentaneamente sospese'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={togglePersonalNotifications}
                  className={`w-11 h-6 rounded-full relative transition-colors shrink-0 ${personalGlobalEnabled ? 'bg-emerald-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
                >
                  <span className={`absolute top-1 w-4 h-4 rounded-full bg-[#ffffff] transition-all ${personalGlobalEnabled ? 'left-6' : 'left-1'}`} />
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2 flex-wrap">
              {isAdmin && (
                <button
                  onClick={() => setShowSendForm(!showSendForm)}
                  className="bg-orange-600 hover:bg-orange-700 text-[#ffffff] text-xs font-bold px-3.5 py-2 rounded-xl transition-colors flex items-center gap-2"
                >
                  <i className={`fas ${showSendForm ? 'fa-times' : 'fa-paper-plane'} text-[11px]`}></i>
                  {showSendForm ? t('cancel_label') : t('send_notification_btn')}
                </button>
              )}

              {/* All / Unread filter pills */}
              <div className="inline-flex bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setFilterMode('all')}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${filterMode === 'all' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
                >
                  Tutte ({notifications.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('unread')}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors flex items-center gap-1.5 ${filterMode === 'unread' ? 'bg-orange-600 text-[#ffffff]' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'}`}
                >
                  <span>Non lette</span>
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold leading-none ${filterMode === 'unread' ? 'bg-black/20 text-[#ffffff]' : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300'}`}>
                    {notifications.filter(n => !n.read).length}
                  </span>
                </button>
              </div>

              {notifications.some(n => !n.read) && (
                <button
                  type="button"
                  onClick={handleMarkAllAsRead}
                  disabled={markingAllRead}
                  className="px-3 py-2 rounded-xl bg-[#ffffff] dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-200 transition-colors flex items-center gap-1.5 disabled:opacity-50"
                >
                  <i className={`fas ${markingAllRead ? 'fa-spinner fa-spin' : 'fa-check-double text-emerald-600 dark:text-emerald-400'}`}></i>
                  <span>Segna tutte lette</span>
                </button>
              )}
            </div>

            {notifications.length > 0 && (
              <div className="relative w-full lg:w-64">
                <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 dark:text-neutral-500 text-xs"></i>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cerca nelle notifiche..."
                  className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl pl-8 pr-8 py-2 text-xs text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:border-orange-500 outline-none transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-800 dark:hover:text-[#ffffff]"
                  >
                    <i className="fas fa-times text-xs"></i>
                  </button>
                )}
              </div>
            )}
          </div>

          {sendResult && (
            <div className={`mb-4 p-4 rounded-2xl border flex items-start justify-between gap-3 ${sendResult.type === 'success' ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300' : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-500/40 text-red-800 dark:text-red-300'}`}>
              <div className="flex items-start gap-2.5 text-xs font-bold">
                <i className={`fas ${sendResult.type === 'success' ? 'fa-check-circle' : 'fa-exclamation-triangle'} mt-0.5`}></i>
                <span>{sendResult.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setSendResult(null)}
                className="text-current opacity-70 hover:opacity-100"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>
          )}

          {isAdmin && showSendForm && (
            <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 mb-6 animate-in fade-in slide-in-from-top-4 duration-300">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-neutral-200 dark:border-neutral-800">
                <p className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Invia notifica o email
                </p>
                <button
                  type="button"
                  onClick={applyDomainMigrationPreset}
                  className="px-3 py-1.5 rounded-xl bg-orange-500/10 hover:bg-orange-500/20 border border-orange-500/30 text-[#c2410c] dark:text-[#fb923c] text-[11px] font-bold transition-colors flex items-center gap-1.5"
                >
                  <i className="fas fa-wand-magic-sparkles"></i>
                  Modello cambio dominio
                </button>
              </div>

              <form onSubmit={handleSendNotification} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">{t('title_label')} / Oggetto Email</label>
                    <input 
                      type="text" 
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={t('notification_title_placeholder')}
                      className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-500 outline-none transition-colors"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">{t('recipients_label')}</label>
                    <select 
                      value={targetType}
                      onChange={(e) => {
                        setTargetType(e.target.value);
                        setTargetId('');
                        setSingleUserQuery('');
                        setSingleUserOpen(false);
                      }}
                      className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-500 outline-none transition-colors appearance-none"
                    >
                      <option value="all_users">Tutti gli utenti (Tiratori + Società)</option>
                      <option value="all_shooters">{t('all_shooters')}</option>
                      <option value="all_societies">{t('all_societies')}</option>
                      <option value="specific_society">{t('specific_society')}</option>
                      <option value="shooters_of_society">{t('shooters_of_society')}</option>
                      <option value="specific_user">Singolo utente</option>
                    </select>
                  </div>
                </div>

                {(targetType === 'specific_society' || targetType === 'shooters_of_society') && (
                  <div className="space-y-1.5 animate-in fade-in slide-in-from-top-2 duration-200">
                    <label className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">{t('society_label')}</label>
                    <SocietySearch 
                      value={targetId}
                      onChange={setTargetId}
                      societies={societies}
                      placeholder={t('select_society_placeholder')}
                      required
                    />
                  </div>
                )}

                {targetType === 'specific_user' && (
                  <div className="space-y-1.5 animate-in fade-in slide-in-from-top-2 duration-200 relative">
                    <label className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">Cerca utente o società</label>
                    <div className="relative">
                      <input
                        type="text"
                        value={singleUserQuery}
                        onChange={(e) => {
                          setSingleUserQuery(e.target.value);
                          setTargetId('');
                          setSingleUserOpen(true);
                        }}
                        onFocus={() => setSingleUserOpen(true)}
                        placeholder="Nome, cognome, email o società..."
                        className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-500 outline-none transition-colors pr-10"
                      />
                      {singleUserQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setSingleUserQuery('');
                            setTargetId('');
                            setSingleUserOpen(true);
                          }}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-800 dark:hover:text-[#ffffff]"
                        >
                          <i className="fas fa-times"></i>
                        </button>
                      )}
                    </div>
                    {singleUserOpen && (
                      <div className="absolute z-50 left-0 right-0 mt-1 bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-xl max-h-60 overflow-y-auto">
                        {allUsers
                          .filter((u) => {
                            const q = singleUserQuery.trim().toLowerCase();
                            if (!q) return true;
                            const safeEmail = u.email && !String(u.email).endsWith('@noemail.fitav.local') ? String(u.email) : '';
                            return `${u.surname || ''} ${u.name || ''} ${u.society || ''} ${safeEmail} ${u.shooter_code || ''}`.toLowerCase().includes(q);
                          })
                          .slice(0, 60)
                          .map((u) => {
                            const hasRealEmail = u.email && !String(u.email).endsWith('@noemail.fitav.local');
                            const displayName = getUserDisplayName(u);
                            return (
                              <button
                                key={u.id}
                                type="button"
                                onClick={() => {
                                  setTargetId(String(u.id));
                                  setSingleUserQuery(`${displayName}${hasRealEmail ? ` (${u.email})` : ' (nessuna email)'}`);
                                  setSingleUserOpen(false);
                                }}
                                className="w-full text-left px-4 py-2.5 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 last:border-0 transition-colors"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="font-bold text-neutral-900 dark:text-[#ffffff] truncate">{displayName}</p>
                                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                                      {hasRealEmail ? u.email : 'Nessuna email reale disponibile'}
                                      {u.society && u.role !== 'society' ? ` • ${u.society}` : ''}
                                    </p>
                                  </div>
                                  <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${u.role === 'society' ? 'bg-blue-500/15 text-blue-700 dark:text-blue-400' : u.role === 'admin' ? 'bg-orange-500/15 text-[#c2410c] dark:text-[#fb923c]' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'}`}>
                                    {u.role === 'society' ? 'Società' : u.role === 'admin' ? 'Admin' : 'Tiratore'}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                      </div>
                    )}
                    {targetId && (() => {
                      const selected = allUsers.find((u) => String(u.id) === String(targetId));
                      const hasRealEmail = selected?.email && !String(selected.email).endsWith('@noemail.fitav.local');
                      if (selected && !hasRealEmail && sendEmail) {
                        return (
                          <p className="text-[11px] text-amber-700 dark:text-amber-400 font-semibold ml-1">
                            Attenzione: questo utente non ha un indirizzo email valido salvato, riceverà solo l&apos;eventuale notifica in-app.
                          </p>
                        );
                      }
                      return null;
                    })()}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">{t('message_label')}</label>
                  <textarea 
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder={t('notification_body_placeholder')}
                    className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-500 outline-none transition-colors min-h-[140px] resize-y"
                    required
                  />
                </div>

                {/* Channels */}
                <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 space-y-2.5">
                  <p className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Canali di invio</p>
                  <div className="flex flex-col sm:flex-row gap-3 sm:gap-6">
                    <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                      <input
                        type="checkbox"
                        checked={sendPush}
                        onChange={(e) => setSendPush(e.target.checked)}
                        className="w-4 h-4 accent-orange-600 rounded"
                      />
                      <span><i className="fas fa-bell text-[#c2410c] dark:text-[#fb923c] mr-1.5"></i>Notifica in-app / Push</span>
                    </label>
                    <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                      <input
                        type="checkbox"
                        checked={sendEmail}
                        onChange={(e) => setSendEmail(e.target.checked)}
                        className="w-4 h-4 accent-orange-600 rounded"
                      />
                      <span><i className="fas fa-envelope text-[#c2410c] dark:text-[#fb923c] mr-1.5"></i>Invia anche via Email</span>
                    </label>
                  </div>
                  {sendEmail && (
                    <div className="space-y-2 pt-1">
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        Le email partono da <strong className="text-neutral-800 dark:text-neutral-200">{emailStatus?.from || 'info@clayperformance.it'}</strong> (escludendo automaticamente indirizzi segnaposto e account sospesi).
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        {emailStatus && (
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                            !emailStatus.configured || emailStatus.verified === false
                              ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-500/40 text-red-700 dark:text-red-300'
                              : emailStatus.verified === true
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                                : 'bg-neutral-100 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300'
                          }`}>
                            <i className={`fas ${!emailStatus.configured || emailStatus.verified === false ? 'fa-exclamation-triangle' : 'fa-check-circle'}`}></i>
                            {!emailStatus.configured
                              ? 'Servizio email non configurato su questo server'
                              : emailStatus.verified === true
                                ? `Connessione ${emailStatus.provider === 'resend' ? 'Resend' : 'SMTP'} verificata`
                                : emailStatus.verified === false
                                  ? `Errore ${emailStatus.provider === 'resend' ? 'Resend' : 'SMTP'}: ${emailStatus.error || 'verifica fallita'}`
                                  : `${emailStatus.provider === 'resend' ? 'Resend API' : 'SMTP'} configurato`}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => checkEmailStatus(true)}
                          disabled={checkingEmail}
                          className="px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 text-[10px] font-bold uppercase tracking-wider transition-colors disabled:opacity-50"
                        >
                          {checkingEmail ? 'Verifica...' : 'Verifica email'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">{t('scheduling_optional')}</label>
                    <input 
                      type="datetime-local" 
                      value={scheduledAt}
                      onChange={(e) => setScheduledAt(e.target.value)}
                      className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-500 outline-none transition-colors"
                    />
                    <p className="text-[10px] text-neutral-500 dark:text-neutral-400 italic ml-1">{t('leave_empty_now')}</p>
                  </div>
                  <div className="flex items-end">
                    <button 
                      type="submit"
                      disabled={sending || (!sendPush && !sendEmail)}
                      className="w-full bg-orange-600 hover:bg-orange-700 disabled:opacity-50 disabled:cursor-not-allowed text-[#ffffff] text-xs font-bold uppercase py-3 rounded-xl transition-colors flex items-center justify-center gap-2"
                    >
                      {sending ? (
                        <i className="fas fa-spinner fa-spin"></i>
                      ) : (
                        <i className="fas fa-paper-plane"></i>
                      )}
                      {scheduledAt ? t('schedule_notification_btn') : t('send_now_btn')}
                    </button>
                  </div>
                </div>

                {sendResult && (
                  <div className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 ${sendResult.type === 'success' ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300' : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-500/40 text-red-800 dark:text-red-300'}`}>
                    <div className="flex items-start gap-2.5 text-xs font-bold">
                      <i className={`fas ${sendResult.type === 'success' ? 'fa-check-circle' : 'fa-exclamation-triangle'} mt-0.5`}></i>
                      <span>{sendResult.text}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSendResult(null)}
                      className="text-current opacity-70 hover:opacity-100"
                    >
                      <i className="fas fa-times"></i>
                    </button>
                  </div>
                )}
              </form>
            </div>
          )}

          {(() => {
            const q = searchQuery.trim().toLowerCase();
            const filteredNotifications = notifications.filter((n) => {
              if (filterMode === 'unread' && n.read) return false;
              if (q && !`${n.title || ''} ${n.body || ''}`.toLowerCase().includes(q)) return false;
              return true;
            });

            return (
              <div className="grid gap-3">
                {filteredNotifications.length > 0 && (
                  <div className="flex items-center justify-between bg-[#ffffff] dark:bg-neutral-900 p-3 rounded-2xl border border-neutral-200 dark:border-neutral-800">
                    <label className="flex items-center gap-2 cursor-pointer group px-2">
                      <div className="relative flex items-center justify-center">
                        <input
                          type="checkbox"
                          className="peer sr-only"
                          checked={selectedNotifications.length === filteredNotifications.length && filteredNotifications.length > 0}
                          onChange={() => {
                            if (selectedNotifications.length === filteredNotifications.length) {
                              setSelectedNotifications([]);
                            } else {
                              setSelectedNotifications(filteredNotifications.map(n => n.id));
                            }
                          }}
                        />
                        <div className="w-5 h-5 rounded border-2 border-neutral-300 dark:border-neutral-600 peer-checked:bg-orange-600 peer-checked:border-orange-600 transition-colors flex items-center justify-center">
                          <i className="fas fa-check text-[#ffffff] text-[10px] opacity-0 peer-checked:opacity-100 transition-opacity"></i>
                        </div>
                      </div>
                      <span className="text-xs font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider group-hover:text-neutral-900 dark:group-hover:text-[#ffffff] transition-colors">
                        {t('select_all_label')}
                      </span>
                    </label>

                    {selectedNotifications.length > 0 && (
                      <button
                        onClick={handleBulkDelete}
                        className="px-3.5 py-1.5 bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-[#ffffff] rounded-xl text-xs font-bold transition-colors flex items-center gap-2"
                      >
                        <i className="fas fa-trash-alt"></i>
                        {t('delete_selected_label').replace('{{count}}', selectedNotifications.length.toString())}
                      </button>
                    )}
                  </div>
                )}

                {filteredNotifications.length === 0 ? (
                  <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-10 text-center space-y-2">
                    <i className="fas fa-bell-slash text-neutral-400 dark:text-neutral-600 text-3xl mb-1"></i>
                    <p className="text-neutral-600 dark:text-neutral-300 font-bold text-sm">
                      {filterMode === 'unread' ? 'Nessuna notifica non letta' : q ? 'Nessun risultato trovato' : t('no_notifications_found')}
                    </p>
                  </div>
                ) : (
                  filteredNotifications.map(notif => {
                    const isSelected = selectedNotifications.includes(notif.id);
                    const iconMeta = getNotifIconMeta(notif);
                    const hasOpenLink = Boolean(notif.url && String(notif.url).startsWith('/') && notif.url !== '/notifications');
                    return (
                      <div
                        key={notif.id}
                        className={`bg-[#ffffff] dark:bg-neutral-900 border rounded-2xl transition-colors hover:border-neutral-300 dark:hover:border-neutral-700 ${isSelected ? 'ring-2 ring-orange-500 border-orange-500' : 'border-neutral-200 dark:border-neutral-800'} ${notif.read ? 'opacity-75' : 'border-l-4 border-l-orange-600'} ${adminCompactMode && isAdmin ? 'p-2.5' : 'p-4'}`}
                      >
                        <div className="flex justify-between items-start gap-3">
                          <div className="flex items-start gap-3 flex-1 min-w-0">
                            <label className="relative flex items-center justify-center cursor-pointer mt-1 shrink-0">
                              <input
                                type="checkbox"
                                className="peer sr-only"
                                checked={isSelected}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedNotifications([...selectedNotifications, notif.id]);
                                  } else {
                                    setSelectedNotifications(selectedNotifications.filter(id => id !== notif.id));
                                  }
                                }}
                              />
                              <div className={`rounded border-2 border-neutral-300 dark:border-neutral-600 bg-neutral-50 dark:bg-neutral-950 peer-checked:bg-orange-600 peer-checked:border-orange-600 transition-colors flex items-center justify-center ${adminCompactMode && isAdmin ? 'w-4 h-4' : 'w-5 h-5'}`}>
                                <i className={`fas fa-check text-[#ffffff] opacity-0 peer-checked:opacity-100 transition-opacity ${adminCompactMode && isAdmin ? 'text-[8px]' : 'text-[10px]'}`}></i>
                              </div>
                            </label>

                            {(!adminCompactMode || !isAdmin) && (
                              <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 text-xs mt-0.5 ${iconMeta.tone}`}>
                                <i className={`fas ${iconMeta.icon}`}></i>
                              </div>
                            )}

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-1">
                                <h3 className={`font-bold text-neutral-900 dark:text-[#ffffff] truncate ${adminCompactMode && isAdmin ? 'text-xs' : 'text-sm'}`}>{notif.title}</h3>
                                {!notif.read && <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0"></span>}
                              </div>
                              {(!adminCompactMode || !isAdmin) && (
                                <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed mb-2.5 whitespace-pre-line">{notif.body}</p>
                              )}
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                                {isAdmin && (notif.user_name || notif.user_surname) && (
                                  <div className={`flex items-center gap-1.5 text-neutral-500 dark:text-neutral-400 font-semibold uppercase tracking-wider ${adminCompactMode ? 'text-[8px]' : 'text-[10px]'}`}>
                                    <i className="fas fa-user text-[#c2410c] dark:text-[#fb923c]/80"></i>
                                    {t('recipient_label')}: <span className="text-neutral-700 dark:text-neutral-300">{notif.user_name} {notif.user_surname}</span>
                                  </div>
                                )}
                                <div className={`flex items-center gap-1.5 text-neutral-500 dark:text-neutral-400 font-semibold uppercase tracking-wider ${adminCompactMode ? 'text-[8px]' : 'text-[10px]'}`}>
                                  <i className="fas fa-calendar text-[#c2410c] dark:text-[#fb923c]/80"></i>
                                  {new Date(notif.created_at).toLocaleString()}
                                </div>
                                {hasOpenLink && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenNotification(notif)}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-orange-500/10 hover:bg-orange-500/20 border border-orange-500/25 text-[#c2410c] dark:text-[#fb923c] text-[10px] font-bold transition-colors"
                                  >
                                    <span>Apri sezione</span>
                                    <i className="fas fa-arrow-right text-[8px]"></i>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex gap-1.5 shrink-0">
                            {!notif.read && (
                              <button
                                onClick={() => markAsRead(notif.id)}
                                className={`rounded-lg bg-orange-500/10 text-[#c2410c] dark:text-[#fb923c] flex items-center justify-center hover:bg-orange-600 hover:text-[#ffffff] transition-colors ${adminCompactMode && isAdmin ? 'w-6 h-6' : 'w-8 h-8'}`}
                                title={t('mark_as_read_tooltip')}
                              >
                                <i className={`fas fa-check ${adminCompactMode && isAdmin ? 'text-[8px]' : 'text-[10px]'}`}></i>
                              </button>
                            )}
                            <button
                              onClick={() => deleteNotification(notif.id)}
                              className={`rounded-lg bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 flex items-center justify-center hover:bg-red-600 hover:text-[#ffffff] transition-colors ${adminCompactMode && isAdmin ? 'w-6 h-6' : 'w-8 h-8'}`}
                              title={t('delete_tooltip')}
                            >
                              <i className={`fas fa-trash ${adminCompactMode && isAdmin ? 'text-[8px]' : 'text-[10px]'}`}></i>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            );
          })()}
        </>
      ) : (
        <div className="space-y-4 animate-in fade-in slide-in-from-right-4 duration-300">
          {/* Global Controls */}
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
              <div>
                <h3 className="text-base font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight">{t('global_status_label')}</h3>
                <p className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">{t('global_status_desc')}</p>
              </div>
              <button 
                onClick={() => setGlobalEnabled(!globalEnabled)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none self-start sm:self-auto ${globalEnabled ? 'bg-orange-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
              >
                <span className={`inline-block h-4 w-4 transform rounded-full bg-[#ffffff] transition-transform ${globalEnabled ? 'translate-x-6' : 'translate-x-1'}`} />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">{t('daily_limit_label')}</label>
                <div className="flex items-center gap-4">
                  <input 
                    type="range" 
                    min="1" 
                    max="20" 
                    value={rateLimit}
                    onChange={(e) => setRateLimit(parseInt(e.target.value))}
                    className="flex-1 accent-orange-600"
                  />
                  <span className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 px-3 py-1 rounded-lg text-xs font-bold text-[#c2410c] dark:text-[#fb923c] w-12 text-center">
                    {rateLimit}
                  </span>
                </div>
                <p className="text-[10px] text-neutral-500 dark:text-neutral-400 italic">{t('daily_limit_desc')}</p>
              </div>
            </div>
          </div>

          {/* Admin Specific Settings */}
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5">
            <h3 className="text-base font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight mb-4">{t('admin_personal_settings')}</h3>
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">{t('block_others_notifications')}</p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 font-medium">{t('block_others_desc')}</p>
                </div>
                <button 
                  onClick={() => setBlockOtherUsersNotifications(!blockOtherUsersNotifications)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none self-start sm:self-auto ${blockOtherUsersNotifications ? 'bg-red-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
                >
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-[#ffffff] transition-transform ${blockOtherUsersNotifications ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">{t('compact_mode_label')}</p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 font-medium">{t('compact_mode_desc')}</p>
                </div>
                <button 
                  onClick={() => setAdminCompactMode(!adminCompactMode)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none self-start sm:self-auto ${adminCompactMode ? 'bg-orange-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
                >
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-[#ffffff] transition-transform ${adminCompactMode ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
              </div>
            </div>
          </div>

          {/* Template Management */}
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5">
            <h3 className="text-base font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight mb-4">{t('template_management_label')}</h3>
            <div className="space-y-4">
              {Object.entries(templates).map(([key, value]) => (
                <div key={key} className="space-y-1.5">
                  <label className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">
                    {key.replace(/_/g, ' ')}
                  </label>
                  <textarea 
                    value={value}
                    onChange={(e) => setTemplates({...templates, [key]: e.target.value})}
                    className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-500 outline-none transition-colors min-h-[60px] resize-none"
                  />
                </div>
              ))}
              <div className="p-3 bg-orange-500/10 border border-orange-500/20 rounded-xl">
                <p className="text-[10px] text-[#c2410c] dark:text-[#fb923c] font-bold uppercase tracking-wider mb-1">{t('placeholders_available')}</p>
                <p className="text-[11px] text-neutral-600 dark:text-neutral-400 italic">
                  {'{competition_name}'}, {'{society_name}'}, {'{shooter_name}'}, {'{winner_name}'}, {'{loser_name}'}
                </p>
              </div>
            </div>
          </div>

          {/* Muted Entities */}
          <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
              <div>
                <h3 className="text-base font-extrabold text-neutral-900 dark:text-[#ffffff] tracking-tight">{t('suspensions_mute_label')}</h3>
                <p className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">{t('suspensions_mute_desc')}</p>
              </div>
              <button 
                onClick={() => setShowMuteForm(!showMuteForm)}
                className="bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 border border-neutral-200 dark:border-neutral-700 text-neutral-800 dark:text-[#ffffff] text-xs font-bold px-3 py-1.5 rounded-xl transition-colors self-start sm:self-auto"
              >
                {showMuteForm ? t('close_label') : t('add_label')}
              </button>
            </div>

            {showMuteForm && (
              <div className="mb-5 p-4 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl space-y-4 animate-in fade-in slide-in-from-top-2 duration-200">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">{t('type_label')}</label>
                    <select 
                      value={muteType}
                      onChange={(e) => setMuteType(e.target.value as any)}
                      className="w-full bg-[#ffffff] dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-3.5 py-2 text-neutral-900 dark:text-[#ffffff] text-sm focus:border-orange-500 outline-none appearance-none"
                    >
                      <option value="society">{t('society')}</option>
                      <option value="shooter">{t('shooter')}</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-1">{t('entity_id_label')}</label>
                    <div className="flex gap-2">
                      {muteType === 'society' ? (
                        <SocietySearch 
                          value={muteId}
                          onChange={setMuteId}
                          societies={societies}
                          placeholder={t('search_society_placeholder')}
                          className="flex-1"
                        />
                      ) : (
                        <ShooterSearch 
                          value={muteId}
                          onChange={setMuteId}
                          shooters={users}
                          placeholder={t('search_shooter_placeholder')}
                          className="flex-1"
                          useId
                        />
                      )}
                      <button 
                        onClick={handleAddMute}
                        className="bg-orange-600 hover:bg-orange-700 text-[#ffffff] px-4 rounded-xl transition-colors h-[42px] mt-auto"
                      >
                        <i className="fas fa-plus"></i>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2">
              {mutedEntities.length === 0 ? (
                <p className="text-xs text-neutral-500 dark:text-neutral-400 italic text-center py-4">{t('no_suspensions_active')}</p>
              ) : (
                mutedEntities.map((entity) => (
                  <div key={entity.id} className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl">
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${entity.type === 'society' ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400' : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'}`}>
                        <i className={`fas ${entity.type === 'society' ? 'fa-building' : 'fa-user'}`}></i>
                      </div>
                      <div>
                        <p className="text-xs font-bold text-neutral-900 dark:text-[#ffffff]">{entity.name}</p>
                        <p className="text-[10px] font-semibold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">{entity.type === 'society' ? t('society') : t('shooter')} ID: {entity.id}</p>
                      </div>
                    </div>
                    <button 
                      onClick={() => removeMute(entity.id)}
                      className="text-neutral-400 hover:text-red-600 dark:hover:text-red-400 transition-colors p-2"
                    >
                      <i className="fas fa-times"></i>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="flex justify-end mt-4">
            <button 
              onClick={handleSaveSettings}
              className="w-full sm:w-auto bg-orange-600 hover:bg-orange-700 text-[#ffffff] text-xs font-bold uppercase px-6 py-3 rounded-xl transition-colors"
            >
              {t('save_configuration_btn')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
