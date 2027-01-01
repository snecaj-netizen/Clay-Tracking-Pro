import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Users,
  MessageCircle,
  Shield,
  Plus,
  Send,
  Calendar,
  MapPin,
  Trophy,
  Share2,
  Check,
  X,
  Clock,
  RefreshCw,
  Trash2,
  UserPlus,
  LogOut,
  Ban,
  Flag,
  Settings,
  Swords,
  Lock,
  Sparkles,
  Search,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  ArrowLeft,
} from 'lucide-react';
import { useUI } from '../contexts/UIContext';
import { CommunityConfig, DEFAULT_COMMUNITY_CONFIG } from '../lib/communityConfig';
import { Discipline } from '../types';
import SocietySearch from './SocietySearch';

interface CommunityHubProps {
  user: any;
  token: string;
  societies?: any[];
  onOpenChallengesTab?: () => void;
}

type SubTab = 'groups' | 'direct' | 'settings';

const PROPOSAL_DISCIPLINES = [
  Discipline.FO,
  Discipline.CK,
  Discipline.SP,
  Discipline.SK,
  Discipline.FU,
  Discipline.EL,
  Discipline.TC,
];

const formatShortTime = (iso?: string | null) => {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('it-IT', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
};

const parseMeta = (raw: any): any => {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const getInitials = (label?: string | null) => {
  const parts = String(label || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'C';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
};

const checkIsMobileViewport = () =>
  typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches;

const CHAT_FONT_STORAGE_KEY = 'community_chat_font_step';
const CHAT_FONT_SIZES = [
  { label: 'Piccolo', className: 'text-xs' },
  { label: 'Normale', className: 'text-sm' },
  { label: 'Medio', className: 'text-base' },
  { label: 'Grande', className: 'text-lg' },
  { label: 'Molto grande', className: 'text-xl' },
] as const;

const readStoredChatFontStep = (): number => {
  try {
    if (typeof window === 'undefined') return 1;
    const raw = window.localStorage.getItem(CHAT_FONT_STORAGE_KEY);
    if (raw === null) return 1;
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed < CHAT_FONT_SIZES.length) return parsed;
    return 1;
  } catch {
    return 1;
  }
};

export const CommunityHub: React.FC<CommunityHubProps> = ({
  user,
  token,
  societies = [],
  onOpenChallengesTab,
}) => {
  const { triggerToast, triggerConfirm } = useUI();
  const isAdmin = user?.role === 'admin';

  const authHeaders = useCallback(
    (json = false): Record<string, string> => ({
      'X-Requested-With': 'fetch',
      ...(json ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }),
    [token]
  );

  const [subTab, setSubTab] = useState<SubTab>('groups');
  const [config, setConfig] = useState<CommunityConfig>(DEFAULT_COMMUNITY_CONFIG);
  const [configDraft, setConfigDraft] = useState<CommunityConfig>(DEFAULT_COMMUNITY_CONFIG);
  const [allowInvites, setAllowInvites] = useState(true);
  const [todaySent, setTodaySent] = useState(0);
  const [pendingInvitesCount, setPendingInvitesCount] = useState(0);
  const [unreadDmCount, setUnreadDmCount] = useState(0);
  const [blockedUsers, setBlockedUsers] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);

  // Groups state
  const [groups, setGroups] = useState<any[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [groupDetail, setGroupDetail] = useState<any | null>(null);
  const [loadingGroup, setLoadingGroup] = useState(false);
  const [isMobile, setIsMobile] = useState<boolean>(checkIsMobileViewport);
  const [showProposalsStrip, setShowProposalsStrip] = useState<boolean>(() => !checkIsMobileViewport());
  const [showShareMenu, setShowShareMenu] = useState(false);
  const [chatFontStep, setChatFontStep] = useState<number>(readStoredChatFontStep);
  const [groupMessageText, setGroupMessageText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  // Modals state
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [selectedInvitees, setSelectedInvitees] = useState<any[]>([]);
  const [shooterSearchQ, setShooterSearchQ] = useState('');
  const [shooterResults, setShooterResults] = useState<any[]>([]);
  const [searchingShooters, setSearchingShooters] = useState(false);

  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showMembersModal, setShowMembersModal] = useState(false);

  const [showProposalModal, setShowProposalModal] = useState(false);
  const [propTitle, setPropTitle] = useState('');
  const [propDiscipline, setPropDiscipline] = useState<string>(Discipline.CK);
  const [propLocation, setPropLocation] = useState('');
  const [propDate, setPropDate] = useState('');
  const [propTime, setPropTime] = useState('10:00');
  const [propNotes, setPropNotes] = useState('');

  const [altProposal, setAltProposal] = useState<any | null>(null);
  const [altDate, setAltDate] = useState('');
  const [altTime, setAltTime] = useState('');
  const [altLocation, setAltLocation] = useState('');
  const [altNote, setAltNote] = useState('');

  // Share Event / Result modal
  const [shareModalMode, setShareModalMode] = useState<'event' | 'result' | null>(null);
  const [shareSources, setShareSources] = useState<{ events: any[]; competitions: any[] }>({ events: [], competitions: [] });
  const [shareEventSquadNote, setShareEventSquadNote] = useState('');
  const [shareSearch, setShareSearch] = useState('');

  // Direct messages state
  const [threads, setThreads] = useState<any[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<number | null>(null);
  const [dmMessages, setDmMessages] = useState<any[]>([]);
  const [dmText, setDmText] = useState('');
  const [showNewDmModal, setShowNewDmModal] = useState(false);
  const [reportModal, setReportModal] = useState<{ targetUserId?: number; groupId?: number; messageId?: number; label: string } | null>(null);
  const [reportReason, setReportReason] = useState('');

  const groupMessagesEndRef = useRef<HTMLDivElement | null>(null);
  const dmMessagesEndRef = useRef<HTMLDivElement | null>(null);
  const lastGroupMsgIdRef = useRef<number>(0);

  const fetchConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/community/config', { headers: authHeaders() });
      if (!res.ok) return;
      const data = await res.json();
      if (data.config) {
        setConfig(data.config);
        setConfigDraft(data.config);
      }
      setAllowInvites(data.allow_community_invites !== false);
      setTodaySent(Number(data.todayMessagesSent || 0));
      setPendingInvitesCount(Number(data.pendingInvites || 0));
      setUnreadDmCount(Number(data.unreadDirectMessages || 0));
      setBlockedUsers(Array.isArray(data.blockedUsers) ? data.blockedUsers : []);
    } catch {
      // ignore transient network errors
    } finally {
      setLoadingConfig(false);
    }
  }, [authHeaders]);

  const fetchGroups = useCallback(async () => {
    try {
      const res = await fetch('/api/community/groups', { headers: authHeaders() });
      if (!res.ok) return;
      const rows = await res.json();
      if (Array.isArray(rows)) {
        setGroups(rows);
        setPendingInvitesCount(rows.filter((g: any) => g.my_status === 'pending').length);
      }
    } catch {
      // ignore
    }
  }, [authHeaders]);

  const fetchGroupDetail = useCallback(
    async (groupId: number, incremental = false) => {
      if (!incremental) setLoadingGroup(true);
      try {
        const afterParam = incremental && lastGroupMsgIdRef.current > 0 ? `?afterId=${lastGroupMsgIdRef.current}` : '';
        const res = await fetch(`/api/community/groups/${groupId}${afterParam}`, { headers: authHeaders() });
        if (!res.ok) return;
        const data = await res.json();
        if (incremental && afterParam) {
          setGroupDetail((prev: any) => {
            if (!prev || prev.group?.id !== groupId) return data;
            const incoming = Array.isArray(data.messages) ? data.messages : [];
            const existingIds = new Set((prev.messages || []).map((m: any) => m.id));
            const merged = [...(prev.messages || []), ...incoming.filter((m: any) => !existingIds.has(m.id))];
            if (merged.length > 0) lastGroupMsgIdRef.current = merged[merged.length - 1].id;
            return { ...prev, members: data.members, proposals: data.proposals, messages: merged, limits: data.limits };
          });
        } else {
          setGroupDetail(data);
          const msgs = Array.isArray(data.messages) ? data.messages : [];
          lastGroupMsgIdRef.current = msgs.length > 0 ? msgs[msgs.length - 1].id : 0;
        }
        if (data.limits) setConfig(data.limits);
        if (typeof data.todayMessagesSent === 'number') setTodaySent(data.todayMessagesSent);
      } catch {
        // ignore
      } finally {
        if (!incremental) setLoadingGroup(false);
      }
    },
    [authHeaders]
  );

  const fetchThreads = useCallback(async () => {
    try {
      const res = await fetch('/api/community/direct-threads', { headers: authHeaders() });
      if (!res.ok) return;
      const rows = await res.json();
      if (Array.isArray(rows)) {
        setThreads(rows);
        setUnreadDmCount(rows.reduce((sum: number, t: any) => sum + Number(t.unread_count || 0), 0));
      }
    } catch {
      // ignore
    }
  }, [authHeaders]);

  const fetchThreadMessages = useCallback(
    async (threadId: number) => {
      try {
        const res = await fetch(`/api/community/direct-threads/${threadId}/messages`, { headers: authHeaders() });
        if (!res.ok) return;
        const data = await res.json();
        setDmMessages(Array.isArray(data.messages) ? data.messages : []);
        setThreads((prev) =>
          prev.map((t) => (t.id === threadId ? { ...t, unread_count: 0 } : t))
        );
      } catch {
        // ignore
      }
    },
    [authHeaders]
  );

  const fetchReports = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await fetch('/api/community/admin/reports', { headers: authHeaders() });
      if (!res.ok) return;
      const rows = await res.json();
      setReports(Array.isArray(rows) ? rows : []);
    } catch {
      // ignore
    }
  }, [authHeaders, isAdmin]);

  useEffect(() => {
    void fetchConfig();
    void fetchGroups();
    void fetchThreads();
    if (isAdmin) void fetchReports();
  }, [fetchConfig, fetchGroups, fetchThreads, fetchReports, isAdmin]);

  // Shooter search debounce (used by Create Group / Invite / New DM modals)
  useEffect(() => {
    const anyModal = showCreateGroup || showInviteModal || showNewDmModal;
    if (!anyModal) return;
    const handle = window.setTimeout(async () => {
      setSearchingShooters(true);
      try {
        const res = await fetch(`/api/community/shooters?q=${encodeURIComponent(shooterSearchQ.trim())}`, {
          headers: authHeaders(),
        });
        if (!res.ok) return;
        const rows = await res.json();
        setShooterResults(Array.isArray(rows) ? rows : []);
      } catch {
        // ignore
      } finally {
        setSearchingShooters(false);
      }
    }, 250);
    return () => window.clearTimeout(handle);
  }, [shooterSearchQ, showCreateGroup, showInviteModal, showNewDmModal, authHeaders]);

  // Select group
  useEffect(() => {
    if (selectedGroupId) {
      lastGroupMsgIdRef.current = 0;
      void fetchGroupDetail(selectedGroupId, false);
    } else {
      setGroupDetail(null);
    }
  }, [selectedGroupId, fetchGroupDetail]);

  // Lightweight polling ONLY while chat is visible (12s interval)
  useEffect(() => {
    if (subTab !== 'groups' || !selectedGroupId) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchGroupDetail(selectedGroupId, true);
      }
    }, 12000);
    return () => window.clearInterval(timer);
  }, [subTab, selectedGroupId, fetchGroupDetail]);

  useEffect(() => {
    if (selectedThreadId) {
      void fetchThreadMessages(selectedThreadId);
    } else {
      setDmMessages([]);
    }
  }, [selectedThreadId, fetchThreadMessages]);

  useEffect(() => {
    if (subTab !== 'direct' || !selectedThreadId) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchThreadMessages(selectedThreadId);
      }
    }, 12000);
    return () => window.clearInterval(timer);
  }, [subTab, selectedThreadId, fetchThreadMessages]);

  // Track mobile breakpoint (< lg) for WhatsApp-style fullscreen chat view
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Persist chat text size preference
  useEffect(() => {
    try {
      window.localStorage.setItem(CHAT_FONT_STORAGE_KEY, String(chatFontStep));
    } catch {
      // ignore storage errors
    }
  }, [chatFontStep]);

  // Collapse proposals strip and share menu whenever opening another group on mobile
  useEffect(() => {
    setShowShareMenu(false);
    if (isMobile) setShowProposalsStrip(false);
  }, [selectedGroupId, isMobile]);

  // Scroll to bottom when new messages arrive or chat opens
  useEffect(() => {
    if (!groupDetail?.group?.id) return;
    groupMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [groupDetail?.group?.id, groupDetail?.messages?.length, isMobile]);

  useEffect(() => {
    if (!selectedThreadId) return;
    dmMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [selectedThreadId, dmMessages.length, isMobile]);

  const handleToggleAllowInvites = async () => {
    const next = !allowInvites;
    setAllowInvites(next);
    try {
      const res = await fetch('/api/community/privacy', {
        method: 'PUT',
        headers: authHeaders(true),
        body: JSON.stringify({ allow_community_invites: next }),
      });
      if (!res.ok) throw new Error('Errore nel salvataggio');
      triggerToast(
        next ? 'Inviti e messaggi diretti attivati' : 'Inviti e messaggi diretti disattivati',
        'success'
      );
    } catch {
      setAllowInvites(!next);
      triggerToast('Errore nel salvataggio della preferenza privacy', 'error');
    }
  };

  const handleSaveAdminConfig = async () => {
    setSavingConfig(true);
    try {
      const res = await fetch('/api/community/admin/config', {
        method: 'PUT',
        headers: authHeaders(true),
        body: JSON.stringify(configDraft),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Errore nel salvataggio');
      setConfig(data.config);
      setConfigDraft(data.config);
      triggerToast('Limiti e regole Community salvati', 'success');
    } catch (err: any) {
      triggerToast(err.message || 'Errore nel salvataggio', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    try {
      const res = await fetch('/api/community/groups', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({
          name: newGroupName.trim(),
          description: newGroupDesc.trim(),
          memberIds: selectedInvitees.map((s) => s.id),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Errore creazione gruppo');
      triggerToast(
        data.invitedCount > 0
          ? `Gruppo creato! ${data.invitedCount} inviti inviati.`
          : 'Gruppo creato con successo!',
        'success'
      );
      setShowCreateGroup(false);
      setNewGroupName('');
      setNewGroupDesc('');
      setSelectedInvitees([]);
      setShooterSearchQ('');
      await fetchGroups();
      if (data.group?.id) setSelectedGroupId(data.group.id);
    } catch (err: any) {
      triggerToast(err.message || 'Errore creazione gruppo', 'error');
    }
  };

  const handleRespondInvite = async (groupId: number, accept: boolean) => {
    try {
      const res = await fetch(`/api/community/groups/${groupId}/respond`, {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ accept }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Errore risposta invito');
      triggerToast(accept ? 'Sei entrato nel gruppo!' : 'Invito rifiutato', 'success');
      await fetchGroups();
      if (accept) setSelectedGroupId(groupId);
      else if (selectedGroupId === groupId) setSelectedGroupId(null);
    } catch (err: any) {
      triggerToast(err.message || 'Errore', 'error');
    }
  };

  const handleInviteMore = async () => {
    if (!selectedGroupId || selectedInvitees.length === 0) return;
    try {
      const res = await fetch(`/api/community/groups/${selectedGroupId}/invite`, {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ memberIds: selectedInvitees.map((s) => s.id) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Errore invio inviti');
      triggerToast(`${data.invitedCount} inviti inviati`, 'success');
      setShowInviteModal(false);
      setSelectedInvitees([]);
      setShooterSearchQ('');
      await fetchGroupDetail(selectedGroupId, false);
    } catch (err: any) {
      triggerToast(err.message || 'Errore invio inviti', 'error');
    }
  };

  const handleSendGroupMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedGroupId || !groupMessageText.trim() || sendingMsg) return;
    setSendingMsg(true);
    try {
      const res = await fetch(`/api/community/groups/${selectedGroupId}/messages`, {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ message_type: 'text', content: groupMessageText.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Errore invio messaggio');
      setGroupMessageText('');
      if (typeof data.todayMessagesSent === 'number') setTodaySent(data.todayMessagesSent);
      await fetchGroupDetail(selectedGroupId, true);
      void fetchGroups();
    } catch (err: any) {
      triggerToast(err.message || 'Errore invio messaggio', 'error');
    } finally {
      setSendingMsg(false);
    }
  };

  const openShareModal = async (mode: 'event' | 'result') => {
    setShareModalMode(mode);
    setShareSearch('');
    setShareEventSquadNote('');
    try {
      const res = await fetch('/api/community/share-sources', { headers: authHeaders() });
      if (!res.ok) return;
      const data = await res.json();
      setShareSources({
        events: Array.isArray(data.events) ? data.events : [],
        competitions: Array.isArray(data.competitions) ? data.competitions : [],
      });
    } catch {
      // ignore
    }
  };

  const handleShareItem = async (itemId: string) => {
    if (!selectedGroupId || !shareModalMode) return;
    try {
      const payload =
        shareModalMode === 'event'
          ? { message_type: 'event_share', eventId: itemId, squadNote: shareEventSquadNote.trim() }
          : { message_type: 'result_share', competitionId: itemId };
      const res = await fetch(`/api/community/groups/${selectedGroupId}/messages`, {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Errore condivisione');
      triggerToast(
        shareModalMode === 'event' ? 'Gara condivisa nel gruppo!' : 'Risultato condiviso nel gruppo!',
        'success'
      );
      setShareModalMode(null);
      if (typeof data.todayMessagesSent === 'number') setTodaySent(data.todayMessagesSent);
      await fetchGroupDetail(selectedGroupId, true);
    } catch (err: any) {
      triggerToast(err.message || 'Errore condivisione', 'error');
    }
  };

  const handleCreateProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroupId || !propTitle.trim() || !propDate) return;
    if (!propLocation.trim()) {
      triggerToast('Seleziona un Campo / TAV dall\'elenco', 'error');
      return;
    }
    try {
      const res = await fetch(`/api/community/groups/${selectedGroupId}/proposals`, {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({
          title: propTitle.trim(),
          discipline: propDiscipline,
          location: propLocation.trim(),
          proposed_date: propDate,
          proposed_time: propTime,
          notes: propNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Errore creazione proposta');
      triggerToast('Proposta inviata al gruppo!', 'success');
      setShowProposalModal(false);
      setPropTitle('');
      setPropLocation('');
      setPropNotes('');
      await fetchGroupDetail(selectedGroupId, false);
    } catch (err: any) {
      triggerToast(err.message || 'Errore creazione proposta', 'error');
    }
  };

  const handleRespondProposal = async (
    proposalId: number,
    response: 'accepted' | 'declined' | 'alternative',
    altPayload?: { alternative_date?: string; alternative_time?: string; alternative_location?: string; note?: string }
  ) => {
    try {
      const res = await fetch(`/api/community/proposals/${proposalId}/respond`, {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ response, ...(altPayload || {}) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Errore nella risposta');
      triggerToast(
        response === 'accepted'
          ? 'Presenza confermata!'
          : response === 'declined'
            ? 'Assenza registrata'
            : 'Alternativa inviata al gruppo!',
        'success'
      );
      setAltProposal(null);
      setAltDate('');
      setAltTime('');
      setAltLocation('');
      setAltNote('');
      if (selectedGroupId) await fetchGroupDetail(selectedGroupId, false);
    } catch (err: any) {
      triggerToast(err.message || 'Errore', 'error');
    }
  };

  const handleVoteAlternative = async (proposalId: number, altUserId: number, vote: 'accepted' | 'declined') => {
    try {
      const res = await fetch(`/api/community/proposals/${proposalId}/alternatives/${altUserId}/vote`, {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ vote }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Errore nel voto');
      triggerToast(vote === 'accepted' ? 'Alternativa approvata!' : 'Preferenza registrata', 'success');
      if (selectedGroupId) await fetchGroupDetail(selectedGroupId, false);
    } catch (err: any) {
      triggerToast(err.message || 'Errore', 'error');
    }
  };

  const handleApplyAlternative = (proposalId: number, altUserId: number, summary: string) => {
    triggerConfirm(
      'Applica alternativa',
      `Vuoi aggiornare la proposta principale con questa alternativa (${summary})? Tutti i membri riceveranno una notifica Push per confermare la nuova data/luogo.`,
      async () => {
        try {
          const res = await fetch(`/api/community/proposals/${proposalId}/alternatives/${altUserId}/apply`, {
            method: 'POST',
            headers: authHeaders(),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || 'Errore nell\'applicazione');
          triggerToast('Proposta aggiornata con l\'alternativa!', 'success');
          if (selectedGroupId) await fetchGroupDetail(selectedGroupId, false);
        } catch (err: any) {
          triggerToast(err.message || 'Errore', 'error');
        }
      },
      'Applica',
      'primary'
    );
  };

  const handleLaunchChallenge = async (proposalId: number) => {
    try {
      const res = await fetch(`/api/community/proposals/${proposalId}/launch-challenge`, {
        method: 'POST',
        headers: authHeaders(true),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Errore avvio sfida');
      triggerToast(
        data.alreadyLaunched
          ? 'Sfida già creata! Apertura in corso...'
          : `Sfida tra Amici avviata con ${data.participantsCount || 0} tiratori!`,
        'success'
      );
      if (selectedGroupId) await fetchGroupDetail(selectedGroupId, false);
      onOpenChallengesTab?.();
    } catch (err: any) {
      triggerToast(err.message || 'Errore avvio sfida', 'error');
    }
  };

  const handleLeaveOrDeleteGroup = async (isCreator: boolean) => {
    if (!selectedGroupId || !groupDetail?.group) return;
    triggerConfirm(
      isCreator ? 'Elimina gruppo' : 'Esci dal gruppo',
      isCreator
        ? `Vuoi eliminare definitivamente il gruppo "${groupDetail.group.name}" e tutta la sua chat?`
        : `Vuoi uscire dal gruppo "${groupDetail.group.name}"?`,
      async () => {
        try {
          const url = isCreator
            ? `/api/community/groups/${selectedGroupId}`
            : `/api/community/groups/${selectedGroupId}/members/${user.id}`;
          const res = await fetch(url, { method: 'DELETE', headers: authHeaders() });
          if (!res.ok) throw new Error('Operazione non riuscita');
          triggerToast(isCreator ? 'Gruppo eliminato' : 'Sei uscito dal gruppo', 'success');
          setSelectedGroupId(null);
          await fetchGroups();
        } catch {
          triggerToast('Errore durante l\'operazione', 'error');
        }
      },
      isCreator ? 'Elimina' : 'Esci',
      'danger'
    );
  };

  const handleStartDirectThread = async (targetUser: any) => {
    try {
      const res = await fetch('/api/community/direct-threads', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ targetUserId: targetUser.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Impossibile aprire la chat');
      setShowNewDmModal(false);
      setShooterSearchQ('');
      await fetchThreads();
      if (data.thread?.id) {
        setSelectedThreadId(data.thread.id);
        setSubTab('direct');
      }
    } catch (err: any) {
      triggerToast(err.message || 'Errore', 'error');
    }
  };

  const handleSendDirectMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedThreadId || !dmText.trim() || sendingMsg) return;
    setSendingMsg(true);
    try {
      const res = await fetch(`/api/community/direct-threads/${selectedThreadId}/messages`, {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ content: dmText.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Errore invio messaggio');
      setDmText('');
      if (typeof data.todayMessagesSent === 'number') setTodaySent(data.todayMessagesSent);
      await fetchThreadMessages(selectedThreadId);
      void fetchThreads();
    } catch (err: any) {
      triggerToast(err.message || 'Errore invio', 'error');
    } finally {
      setSendingMsg(false);
    }
  };

  const handleDeleteGroupMessage = (messageId: number) => {
    if (!selectedGroupId) return;
    triggerConfirm(
      'Elimina messaggio',
      'Vuoi eliminare definitivamente questo messaggio dalla chat del gruppo?',
      async () => {
        try {
          const res = await fetch(`/api/community/groups/${selectedGroupId}/messages/${messageId}`, {
            method: 'DELETE',
            headers: authHeaders(),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || 'Errore eliminazione');
          setGroupDetail((prev: any) =>
            prev
              ? { ...prev, messages: (prev.messages || []).filter((m: any) => Number(m.id) !== Number(messageId)) }
              : prev
          );
          triggerToast('Messaggio eliminato', 'success');
        } catch (err: any) {
          triggerToast(err.message || 'Errore nell\'eliminazione del messaggio', 'error');
        }
      },
      'Elimina',
      'danger'
    );
  };

  const handleDeleteDirectMessage = (messageId: number) => {
    if (!selectedThreadId) return;
    triggerConfirm(
      'Elimina messaggio diretto',
      'Vuoi eliminare definitivamente questo messaggio dalla conversazione?',
      async () => {
        try {
          const res = await fetch(`/api/community/direct-threads/${selectedThreadId}/messages/${messageId}`, {
            method: 'DELETE',
            headers: authHeaders(),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || 'Errore eliminazione');
          setDmMessages((prev) => prev.filter((m) => Number(m.id) !== Number(messageId)));
          void fetchThreads();
          triggerToast('Messaggio eliminato', 'success');
        } catch (err: any) {
          triggerToast(err.message || 'Errore nell\'eliminazione del messaggio', 'error');
        }
      },
      'Elimina',
      'danger'
    );
  };

  const handleDeleteDirectThread = (threadId: number, label: string) => {
    triggerConfirm(
      'Elimina conversazione',
      `Vuoi eliminare definitivamente l'intera conversazione con ${label} e tutti i suoi messaggi?`,
      async () => {
        try {
          const res = await fetch(`/api/community/direct-threads/${threadId}`, {
            method: 'DELETE',
            headers: authHeaders(),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || 'Errore eliminazione');
          setSelectedThreadId(null);
          setDmMessages([]);
          await fetchThreads();
          triggerToast('Conversazione eliminata', 'success');
        } catch (err: any) {
          triggerToast(err.message || 'Errore nell\'eliminazione della conversazione', 'error');
        }
      },
      'Elimina',
      'danger'
    );
  };

  const handleBlockUser = async (targetId: number, label: string) => {
    triggerConfirm(
      'Blocca utente',
      `Vuoi bloccare ${label}? Non potrà più inviarti messaggi diretti né invitarti in nuovi gruppi.`,
      async () => {
        try {
          const res = await fetch('/api/community/blocks', {
            method: 'POST',
            headers: authHeaders(true),
            body: JSON.stringify({ blockedId: targetId }),
          });
          if (!res.ok) throw new Error('Errore blocco');
          triggerToast('Utente bloccato', 'success');
          await fetchConfig();
          setSelectedThreadId(null);
          await fetchThreads();
        } catch {
          triggerToast('Errore nel blocco utente', 'error');
        }
      },
      'Blocca',
      'danger'
    );
  };

  const handleUnblockUser = async (targetId: number) => {
    try {
      const res = await fetch(`/api/community/blocks/${targetId}`, { method: 'DELETE', headers: authHeaders() });
      if (!res.ok) throw new Error('Errore sblocco');
      triggerToast('Utente sbloccato', 'success');
      await fetchConfig();
    } catch {
      triggerToast('Errore nello sblocco utente', 'error');
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportModal || !reportReason.trim()) return;
    try {
      const res = await fetch('/api/community/reports', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({
          targetUserId: reportModal.targetUserId,
          groupId: reportModal.groupId,
          messageId: reportModal.messageId,
          reason: reportReason.trim(),
        }),
      });
      if (!res.ok) throw new Error('Errore invio segnalazione');
      triggerToast('Segnalazione inviata agli amministratori', 'success');
      setReportModal(null);
      setReportReason('');
      if (isAdmin) void fetchReports();
    } catch {
      triggerToast('Errore nell\'invio della segnalazione', 'error');
    }
  };

  const activeThread = useMemo(
    () => threads.find((t) => t.id === selectedThreadId) || null,
    [threads, selectedThreadId]
  );

  const filteredShareEvents = useMemo(() => {
    const q = shareSearch.trim().toLowerCase();
    if (!q) return shareSources.events;
    return shareSources.events.filter((e) =>
      `${e.name || ''} ${e.location || ''} ${e.discipline || ''}`.toLowerCase().includes(q)
    );
  }, [shareSources.events, shareSearch]);

  const filteredShareCompetitions = useMemo(() => {
    const q = shareSearch.trim().toLowerCase();
    if (!q) return shareSources.competitions;
    return shareSources.competitions.filter((c) =>
      `${c.name || ''} ${c.location || ''} ${c.discipline || ''}`.toLowerCase().includes(q)
    );
  }, [shareSources.competitions, shareSearch]);

  const toggleInvitee = (s: any) => {
    setSelectedInvitees((prev) =>
      prev.some((p) => p.id === s.id) ? prev.filter((p) => p.id !== s.id) : [...prev, s]
    );
  };

  const remainingMessages = Math.max(0, config.maxMessagesPerDay - todaySent);
  const activeChatFont = CHAT_FONT_SIZES[chatFontStep] || CHAT_FONT_SIZES[1];
  const chatFontClass = activeChatFont.className;
  const isGroupChatFullscreen = isMobile && subTab === 'groups' && Boolean(selectedGroupId && groupDetail);
  const isDirectChatFullscreen = isMobile && subTab === 'direct' && Boolean(activeThread);
  const isAnyChatFullscreen = isGroupChatFullscreen || isDirectChatFullscreen;

  // Lock body scroll on mobile while fullscreen chat overlay is active
  useEffect(() => {
    if (!isAnyChatFullscreen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isAnyChatFullscreen]);

  const totalProposalsCount = groupDetail?.proposals?.length || 0;
  const totalPendingAltsCount = useMemo(() => {
    if (!groupDetail?.proposals) return 0;
    return groupDetail.proposals.reduce(
      (sum: number, p: any) => sum + (p.responses || []).filter((r: any) => r.response === 'alternative').length,
      0
    );
  }, [groupDetail?.proposals]);

  const groupChatPanel =
    selectedGroupId && groupDetail ? (
      <div
        className={
          isMobile
            ? 'fixed inset-0 z-[1150] h-[100dvh] w-full bg-white dark:bg-neutral-900 flex flex-col overflow-hidden'
            : 'rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden flex flex-col'
        }
      >
        {/* Group Header */}
        <div
          className={`shrink-0 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2 bg-neutral-50/90 dark:bg-neutral-950/90 ${
            isMobile ? 'px-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2.5' : 'p-4 flex-wrap'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {isMobile && (
              <button
                type="button"
                onClick={() => setSelectedGroupId(null)}
                className="p-2 -ml-1 rounded-xl text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 shrink-0 cursor-pointer"
                aria-label="Torna ai gruppi"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            {isMobile && (
              <div className="w-9 h-9 rounded-full bg-orange-600/15 text-orange-700 dark:text-orange-300 border border-orange-500/25 flex items-center justify-center text-xs font-black shrink-0">
                {getInitials(groupDetail.group.name)}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <h4 className="text-sm sm:text-base font-black text-neutral-900 dark:text-white truncate leading-tight">
                {groupDetail.group.name}
              </h4>
              <p className="text-[10px] sm:text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                {isMobile
                  ? `${groupDetail.members.filter((m: any) => m.status === 'accepted').length} membri`
                  : groupDetail.group.description || `${groupDetail.members.filter((m: any) => m.status === 'accepted').length} membri`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setPropDate(new Date().toISOString().split('T')[0]);
                setShowProposalModal(true);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-[10px] font-black uppercase tracking-wide cursor-pointer"
              title="Proponi allenamento o sfida"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Proponi</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedInvitees([]);
                setShooterSearchQ('');
                setShowInviteModal(true);
              }}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-[10px] font-bold uppercase cursor-pointer"
              title="Invita tiratori"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Invita</span>
            </button>
            <button
              type="button"
              onClick={() => setShowMembersModal(true)}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-[10px] font-bold uppercase cursor-pointer"
              title="Membri del gruppo"
            >
              <Users className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{groupDetail.members.filter((m: any) => m.status === 'accepted').length}</span>
            </button>
            <button
              type="button"
              onClick={() => handleLeaveOrDeleteGroup(Number(groupDetail.group.creator_id) === Number(user.id) || isAdmin)}
              className="p-1.5 rounded-lg border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 cursor-pointer"
              title={Number(groupDetail.group.creator_id) === Number(user.id) || isAdmin ? 'Elimina gruppo' : 'Esci dal gruppo'}
            >
              {Number(groupDetail.group.creator_id) === Number(user.id) || isAdmin ? (
                <Trash2 className="w-3.5 h-3.5" />
              ) : (
                <LogOut className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Proposals strip (starts closed on mobile) */}
        {totalProposalsCount > 0 && (
          <div className="shrink-0 border-b border-neutral-200 dark:border-neutral-800 bg-orange-50/40 dark:bg-neutral-950/40">
            <button
              type="button"
              onClick={() => setShowProposalsStrip((v) => !v)}
              className="w-full px-3.5 sm:px-4 py-2 flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-wider text-orange-700 dark:text-orange-400 cursor-pointer"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <Swords className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Proposte Allenamento &amp; Sfida ({totalProposalsCount})</span>
                {!showProposalsStrip && totalPendingAltsCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[9px] font-black shrink-0">
                    ↻ {totalPendingAltsCount} alt
                  </span>
                )}
              </span>
              {showProposalsStrip ? <ChevronUp className="w-3.5 h-3.5 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 shrink-0" />}
            </button>
            {showProposalsStrip && (
              <div className={`px-3 sm:px-4 pb-3 space-y-2 overflow-y-auto ${isMobile ? 'max-h-[45dvh]' : 'max-h-80'}`}>
                {groupDetail.proposals.map((p: any) => {
                  const myResp = (p.responses || []).find((r: any) => Number(r.user_id) === Number(user.id));
                  const accepted = (p.responses || []).filter((r: any) => r.response === 'accepted');
                  const declined = (p.responses || []).filter((r: any) => r.response === 'declined');
                  const alts = (p.responses || []).filter((r: any) => r.response === 'alternative');
                  return (
                    <div
                      key={p.id}
                      className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-3 space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-black text-neutral-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                            <span>{p.title}</span>
                            {p.discipline && (
                              <span className="px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 text-[9px] font-bold">
                                {p.discipline}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-neutral-600 dark:text-neutral-400 mt-0.5">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-orange-500" />
                              {p.location}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3 text-orange-500" />
                              {p.proposed_date} {p.proposed_time || ''}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 text-[10px] font-bold">
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                            ✓ {accepted.length}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-red-500/15 text-red-700 dark:text-red-300">
                            ✗ {declined.length}
                          </span>
                          {alts.length > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                              ↻ {alts.length}
                            </span>
                          )}
                        </div>
                      </div>
                      {p.notes && (
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400 italic">{p.notes}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => handleRespondProposal(p.id, 'accepted')}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase cursor-pointer transition-colors ${
                            myResp?.response === 'accepted'
                              ? 'bg-emerald-600 text-white'
                              : 'border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15'
                          }`}
                        >
                          Accetto
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRespondProposal(p.id, 'declined')}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase cursor-pointer transition-colors ${
                            myResp?.response === 'declined'
                              ? 'bg-red-600 text-white'
                              : 'border border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-500/15'
                          }`}
                        >
                          Rifiuto
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAltProposal(p);
                            setAltDate(p.proposed_date || '');
                            setAltTime(p.proposed_time || '');
                            setAltLocation(p.location || '');
                            setAltNote('');
                          }}
                          className="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 cursor-pointer"
                        >
                          Proponi alternativa
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLaunchChallenge(p.id)}
                          className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[10px] font-black uppercase cursor-pointer"
                        >
                          <Swords className="w-3 h-3" />
                          <span>Lancia Sfida tra Amici</span>
                        </button>
                      </div>
                      {alts.length > 0 && (
                        <div className="pt-2 mt-1 border-t border-dashed border-amber-400/40 space-y-1.5">
                          <div className="text-[10px] font-black uppercase tracking-wide text-amber-700 dark:text-amber-300">
                            Alternative proposte ({alts.length})
                          </div>
                          {alts.map((alt: any) => {
                            const altVotes = Array.isArray(alt.alt_votes) ? alt.alt_votes : [];
                            const altAcc = altVotes.filter((v: any) => v.vote === 'accepted');
                            const altDec = altVotes.filter((v: any) => v.vote === 'declined');
                            const myAltVote = altVotes.find((v: any) => Number(v.voter_id) === Number(user.id));
                            const canApplyAlt = Number(p.creator_id) === Number(user.id) || isAdmin;
                            const altSummary = [alt.alt_location, alt.alt_date, alt.alt_time].filter(Boolean).join(' · ');
                            return (
                              <div
                                key={`alt-${p.id}-${alt.user_id}`}
                                className="rounded-lg border border-amber-400/35 bg-amber-50/70 dark:bg-amber-500/10 p-2 space-y-1.5"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div className="min-w-0 text-[11px] space-y-0.5">
                                    <div className="font-black text-neutral-900 dark:text-white">
                                      {alt.name} {alt.surname}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-neutral-700 dark:text-neutral-300">
                                      {alt.alt_location && (
                                        <span className="inline-flex items-center gap-1">
                                          <MapPin className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                                          {alt.alt_location}
                                        </span>
                                      )}
                                      {(alt.alt_date || alt.alt_time) && (
                                        <span className="inline-flex items-center gap-1">
                                          <Clock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                                          {alt.alt_date || ''} {alt.alt_time || ''}
                                        </span>
                                      )}
                                    </div>
                                    {alt.note && (
                                      <p className="text-[10px] text-neutral-600 dark:text-neutral-400 italic">
                                        {alt.note}
                                      </p>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1 text-[10px] font-bold">
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                                      ✓ {altAcc.length}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-red-500/15 text-red-700 dark:text-red-300">
                                      ✗ {altDec.length}
                                    </span>
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleVoteAlternative(p.id, alt.user_id, 'accepted')}
                                    className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase cursor-pointer transition-colors ${
                                      myAltVote?.vote === 'accepted'
                                        ? 'bg-emerald-600 text-white'
                                        : 'border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15'
                                    }`}
                                  >
                                    Accetto
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleVoteAlternative(p.id, alt.user_id, 'declined')}
                                    className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase cursor-pointer transition-colors ${
                                      myAltVote?.vote === 'declined'
                                        ? 'bg-red-600 text-white'
                                        : 'border border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-500/15'
                                    }`}
                                  >
                                    Rifiuto
                                  </button>
                                  {canApplyAlt && (
                                    <button
                                      type="button"
                                      onClick={() => handleApplyAlternative(p.id, alt.user_id, altSummary || 'nuova proposta')}
                                      className="ml-auto px-2 py-0.5 rounded-md bg-amber-600 hover:bg-amber-500 text-white text-[9px] font-black uppercase cursor-pointer"
                                    >
                                      Applica alternativa
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Chat messages */}
        <div
          className={`space-y-2.5 overflow-y-auto bg-neutral-50/70 dark:bg-neutral-950/40 ${
            isMobile ? 'flex-1 min-h-0 px-3 py-3' : 'p-4 max-h-[420px] min-h-[260px]'
          }`}
        >
          {(groupDetail.messages || []).length === 0 ? (
            <p className="text-center text-xs text-neutral-400 py-10">Nessun messaggio ancora. Inizia la conversazione!</p>
          ) : (
            (groupDetail.messages || []).map((m: any) => {
              const meta = parseMeta(m.metadata);
              const isMine = Number(m.sender_id) === Number(user.id);
              if (m.message_type === 'system') {
                return (
                  <div key={m.id} className="text-center">
                    <span className="inline-block px-3 py-1 rounded-full bg-neutral-200/70 dark:bg-neutral-800/80 text-[10px] font-semibold text-neutral-600 dark:text-neutral-400">
                      {m.content}
                    </span>
                  </div>
                );
              }
              if (m.message_type === 'proposal') {
                return (
                  <div key={m.id} className="rounded-xl border border-orange-300 dark:border-orange-500/35 bg-orange-50 dark:bg-orange-500/10 p-3 text-xs">
                    <div className="font-black text-orange-700 dark:text-orange-300 uppercase text-[10px] flex items-center gap-1.5">
                      <Calendar className="w-3 h-3" />
                      <span>Proposta di {m.sender_name || 'Tiratore'}</span>
                    </div>
                    <p className="text-neutral-800 dark:text-neutral-200 font-semibold mt-1">{m.content}</p>
                  </div>
                );
              }
              return (
                <div key={m.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2 shadow-sm border ${
                      isMine
                        ? 'bg-orange-600 text-white border-orange-600 rounded-br-md'
                        : 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 border-neutral-200 dark:border-neutral-800 rounded-bl-md'
                    }`}
                  >
                    {!isMine && (
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className="text-[10px] font-black text-orange-600 dark:text-orange-400">
                          {m.sender_name} {m.sender_surname}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setReportModal({
                              targetUserId: m.sender_id,
                              groupId: groupDetail.group.id,
                              messageId: m.id,
                              label: `${m.sender_name || ''} ${m.sender_surname || ''}`.trim(),
                            })
                          }
                          className="text-neutral-400 hover:text-red-500 cursor-pointer"
                          title="Segnala messaggio"
                        >
                          <Flag className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    )}
                    {m.message_type === 'event_share' && meta ? (
                      <div className={`rounded-xl p-2.5 my-1 text-xs ${isMine ? 'bg-white/15' : 'bg-neutral-100 dark:bg-neutral-800'}`}>
                        <div className="flex items-center gap-1.5 font-black uppercase text-[9px] tracking-wider opacity-90">
                          <Calendar className="w-3 h-3" />
                          <span>{meta.squadNote ? 'Cerco compagni di batteria' : 'Gara condivisa'}</span>
                        </div>
                        <div className="font-black mt-0.5">{meta.name}</div>
                        <div className="text-[10px] opacity-85">
                          {meta.location} · {meta.start_date} {meta.discipline ? `· ${meta.discipline}` : ''}
                        </div>
                        {meta.squadNote && (
                          <div className="text-[11px] font-semibold mt-1">{meta.squadNote}</div>
                        )}
                      </div>
                    ) : m.message_type === 'result_share' && meta ? (
                      <div className={`rounded-xl p-2.5 my-1 text-xs ${isMine ? 'bg-white/15' : 'bg-neutral-100 dark:bg-neutral-800'}`}>
                        <div className="flex items-center gap-1.5 font-black uppercase text-[9px] tracking-wider opacity-90">
                          <Trophy className="w-3 h-3" />
                          <span>Risultato condiviso</span>
                        </div>
                        <div className="font-black mt-0.5">{meta.name}</div>
                        <div className="text-sm font-black mt-0.5">
                          {meta.score} / {meta.targets}
                          {Number(meta.targets) > 0 && (
                            <span className="text-[10px] font-bold opacity-85 ml-1.5">
                              ({((Number(meta.score) / Number(meta.targets)) * 100).toFixed(1)}%)
                            </span>
                          )}
                          {meta.position ? <span className="ml-2 text-[10px]">#{meta.position}°</span> : null}
                        </div>
                      </div>
                    ) : (
                      <p className={`${chatFontClass} whitespace-pre-wrap break-words leading-snug`}>{m.content}</p>
                    )}
                    <div className={`flex items-center gap-2 mt-1 ${isMine ? 'justify-end text-orange-100' : 'justify-between text-neutral-400'}`}>
                      <span className="text-[9px]">{formatShortTime(m.created_at)}</span>
                      {(isMine || isAdmin || Number(groupDetail.group.creator_id) === Number(user.id)) && (
                        <button
                          type="button"
                          onClick={() => handleDeleteGroupMessage(m.id)}
                          className={`p-0.5 rounded transition-colors cursor-pointer ${
                            isMine
                              ? 'text-orange-100/80 hover:text-white'
                              : 'text-neutral-400 hover:text-red-500'
                          }`}
                          title="Elimina messaggio"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={groupMessagesEndRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSendGroupMessage}
          className={`shrink-0 border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-2 ${
            isMobile ? 'px-2.5 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom))]' : 'p-3'
          }`}
        >
          {(!isMobile || showShareMenu) && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowShareMenu(false);
                    openShareModal('event');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-[10px] font-bold text-neutral-700 dark:text-neutral-300 hover:border-orange-500/50 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Condividi Gara</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowShareMenu(false);
                    openShareModal('result');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-[10px] font-bold text-neutral-700 dark:text-neutral-300 hover:border-orange-500/50 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer"
                >
                  <Trophy className="w-3.5 h-3.5" />
                  <span>Condividi Risultato</span>
                </button>
              </div>
              <span className="text-[10px] text-neutral-400 tabular-nums">
                {groupMessageText.length}/{config.maxMessageLength} · rimasti oggi: {remainingMessages}
              </span>
            </div>
          )}
          <div className="flex items-center gap-2">
            {isMobile && (
              <button
                type="button"
                onClick={() => setShowShareMenu((v) => !v)}
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 border transition-colors cursor-pointer ${
                  showShareMenu
                    ? 'bg-orange-600 text-white border-orange-600'
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 border-neutral-200 dark:border-neutral-700'
                }`}
                aria-label="Condividi gara o risultato"
              >
                {showShareMenu ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              </button>
            )}
            <input
              type="text"
              maxLength={config.maxMessageLength}
              value={groupMessageText}
              onChange={(e) => setGroupMessageText(e.target.value)}
              placeholder={isMobile ? 'Messaggio...' : 'Scrivi al gruppo (solo testo)...'}
              className={`flex-1 min-w-0 border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3.5 py-2.5 text-sm text-neutral-900 dark:text-white focus:border-orange-500 outline-none ${
                isMobile ? 'rounded-full' : 'rounded-xl py-2'
              }`}
            />
            <button
              type="submit"
              disabled={sendingMsg || !groupMessageText.trim()}
              className={`bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 shrink-0 cursor-pointer ${
                isMobile ? 'w-10 h-10 rounded-full' : 'px-4 py-2 rounded-xl'
              }`}
              aria-label="Invia messaggio"
            >
              <Send className="w-4 h-4" />
              {!isMobile && <span>Invia</span>}
            </button>
          </div>
        </form>
      </div>
    ) : null;

  const directChatPanel = activeThread ? (
    <div
      className={
        isMobile
          ? 'fixed inset-0 z-[1150] h-[100dvh] w-full bg-white dark:bg-neutral-900 flex flex-col overflow-hidden'
          : 'rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden flex flex-col'
      }
    >
      <div
        className={`shrink-0 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2 bg-neutral-50/90 dark:bg-neutral-950/90 ${
          isMobile ? 'px-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2.5' : 'p-4'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {isMobile && (
            <button
              type="button"
              onClick={() => setSelectedThreadId(null)}
              className="p-2 -ml-1 rounded-xl text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 shrink-0 cursor-pointer"
              aria-label="Torna alle chat dirette"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          {isMobile && (
            <div className="w-9 h-9 rounded-full bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 flex items-center justify-center text-xs font-black shrink-0">
              {getInitials(`${activeThread.other_name} ${activeThread.other_surname}`)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h4 className="text-sm font-black text-neutral-900 dark:text-white truncate leading-tight">
              {activeThread.other_name} {activeThread.other_surname}
            </h4>
            <p className="text-[10px] text-neutral-500 dark:text-neutral-400 truncate">
              {isMobile ? activeThread.other_society || 'Tiratore · Privato' : `${activeThread.other_society || 'Tiratore'} · Email e telefono nascosti`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() =>
              setReportModal({
                targetUserId: activeThread.other_user_id,
                label: `${activeThread.other_name} ${activeThread.other_surname}`,
              })
            }
            className="inline-flex items-center gap-1 p-2 sm:px-2.5 sm:py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-[10px] font-bold text-neutral-600 dark:text-neutral-300 hover:text-red-500 cursor-pointer"
            title="Segnala"
          >
            <Flag className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Segnala</span>
          </button>
          <button
            type="button"
            onClick={() =>
              handleBlockUser(activeThread.other_user_id, `${activeThread.other_name} ${activeThread.other_surname}`)
            }
            className="inline-flex items-center gap-1 p-2 sm:px-2.5 sm:py-1.5 rounded-lg border border-red-200 dark:border-red-500/30 text-[10px] font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 cursor-pointer"
            title="Blocca"
          >
            <Ban className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Blocca</span>
          </button>
          <button
            type="button"
            onClick={() =>
              handleDeleteDirectThread(activeThread.id, `${activeThread.other_name} ${activeThread.other_surname}`)
            }
            className="inline-flex items-center gap-1 p-2 sm:px-2.5 sm:py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-[10px] font-bold text-neutral-600 dark:text-neutral-300 hover:text-red-500 hover:border-red-300 dark:hover:border-red-500/40 cursor-pointer"
            title="Elimina conversazione"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Elimina</span>
          </button>
        </div>
      </div>

      <div
        className={`space-y-2.5 overflow-y-auto bg-neutral-50/70 dark:bg-neutral-950/40 ${
          isMobile ? 'flex-1 min-h-0 px-3 py-3' : 'p-4 max-h-[380px] min-h-[240px]'
        }`}
      >
        {dmMessages.length === 0 ? (
          <p className="text-center text-xs text-neutral-400 py-10">Scrivi il primo messaggio!</p>
        ) : (
          dmMessages.map((m) => {
            const isMine = Number(m.sender_id) === Number(user.id);
            return (
              <div key={m.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 border shadow-sm ${
                    isMine
                      ? 'bg-orange-600 text-white border-orange-600 rounded-br-md'
                      : 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white border-neutral-200 dark:border-neutral-800 rounded-bl-md'
                  }`}
                >
                  <p className={`${chatFontClass} whitespace-pre-wrap break-words leading-snug`}>{m.content}</p>
                  <div className={`flex items-center gap-2 mt-1 ${isMine ? 'justify-end text-orange-100' : 'justify-between text-neutral-400'}`}>
                    <span className="text-[9px]">{formatShortTime(m.created_at)}</span>
                    {(isMine || isAdmin) && (
                      <button
                        type="button"
                        onClick={() => handleDeleteDirectMessage(m.id)}
                        className={`p-0.5 rounded transition-colors cursor-pointer ${
                          isMine
                            ? 'text-orange-100/80 hover:text-white'
                            : 'text-neutral-400 hover:text-red-500'
                        }`}
                        title="Elimina messaggio"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={dmMessagesEndRef} />
      </div>

      <form
        onSubmit={handleSendDirectMessage}
        className={`shrink-0 border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-1.5 ${
          isMobile ? 'px-2.5 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom))]' : 'p-3'
        }`}
      >
        {(!isMobile || dmText.length > config.maxMessageLength * 0.7) && (
          <div className="text-right text-[10px] text-neutral-400 tabular-nums">
            {dmText.length}/{config.maxMessageLength}
          </div>
        )}
        <div className="flex items-center gap-2">
          <input
            type="text"
            maxLength={config.maxMessageLength}
            value={dmText}
            onChange={(e) => setDmText(e.target.value)}
            placeholder={isMobile ? 'Messaggio...' : 'Scrivi un messaggio privato...'}
            className={`flex-1 min-w-0 border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3.5 py-2.5 text-sm text-neutral-900 dark:text-white focus:border-orange-500 outline-none ${
              isMobile ? 'rounded-full' : 'rounded-xl py-2'
            }`}
          />
          <button
            type="submit"
            disabled={sendingMsg || !dmText.trim()}
            className={`bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 shrink-0 cursor-pointer ${
              isMobile ? 'w-10 h-10 rounded-full' : 'px-4 py-2 rounded-xl'
            }`}
            aria-label="Invia messaggio"
          >
            <Send className="w-4 h-4" />
            {!isMobile && <span>Invia</span>}
          </button>
        </div>
      </form>
    </div>
  ) : null;

  return (
    <div className="space-y-3 sm:space-y-4 pb-20 lg:pb-0">
      {/* Top Banner + Sub-Tabs */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-3 sm:p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-black text-neutral-900 dark:text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-orange-600 dark:text-orange-400 shrink-0" />
              <span className="truncate">Community &amp; Gruppi</span>
              {isAdmin && (
                <span className="hidden sm:inline-flex px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[9px] font-black uppercase tracking-wider shrink-0">
                  Test Admin
                </span>
              )}
            </h3>
            <p className="hidden sm:block text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
              Organizza allenamenti e sfide, condividi gare e risultati e contatta altri tiratori senza esporre email o telefono.
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] font-bold text-neutral-600 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-800/80 px-2.5 sm:px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 shrink-0 tabular-nums">
            <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>
              <span className="hidden sm:inline">Oggi: </span>
              <strong className="text-neutral-900 dark:text-white">{todaySent}</strong>/{config.maxMessagesPerDay}
            </span>
          </div>
        </div>

        <div className="mt-3 sm:mt-4 flex items-center gap-1.5 bg-neutral-100 dark:bg-neutral-950 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800">
          <button
            type="button"
            onClick={() => setSubTab('groups')}
            className={`flex-1 min-w-0 py-2.5 px-3 rounded-lg text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'groups'
                ? 'bg-orange-600 text-white shadow-sm'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span className="truncate">Gruppi</span>
            {pendingInvitesCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-cyan-500 text-neutral-950 leading-none shrink-0">
                {pendingInvitesCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('direct')}
            className={`flex-1 min-w-0 py-2.5 px-3 rounded-lg text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'direct'
                ? 'bg-orange-600 text-white shadow-sm'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">Diretti</span>
            {unreadDmCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-cyan-500 text-neutral-950 leading-none shrink-0">
                {unreadDmCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('settings')}
            aria-label="Impostazioni"
            title="Impostazioni"
            className={`shrink-0 h-[38px] min-w-[40px] px-2.5 sm:px-3.5 rounded-lg text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              subTab === 'settings'
                ? 'bg-orange-600 text-white shadow-sm'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Impostazioni</span>
          </button>
        </div>
      </div>

      {/* === TAB: GROUPS === */}
      {subTab === 'groups' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Sidebar list */}
          <div className="lg:col-span-4 space-y-3">
            <button
              type="button"
              onClick={() => {
                setSelectedInvitees([]);
                setShooterSearchQ('');
                setShowCreateGroup(true);
              }}
              className="hidden lg:flex w-full py-2.5 px-4 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-black text-xs uppercase tracking-wider items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Nuovo Gruppo Tiratori</span>
            </button>

            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden divide-y divide-neutral-200 dark:divide-neutral-800">
              {groups.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <Users className="w-9 h-9 mx-auto text-neutral-300 dark:text-neutral-700" />
                  <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">Nessun gruppo ancora</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Tocca + per creare un gruppo e invitare amici ad allenamenti e sfide.
                  </p>
                </div>
              ) : (
                groups.map((g) => {
                  const isPending = g.my_status === 'pending';
                  const isSelected = !isMobile && selectedGroupId === g.id;
                  return (
                    <div
                      key={g.id}
                      onClick={() => {
                        if (!isPending) setSelectedGroupId(g.id);
                      }}
                      className={`p-3.5 transition-colors ${
                        isPending
                          ? 'bg-cyan-50/70 dark:bg-cyan-950/25'
                          : isSelected
                            ? 'bg-orange-50 dark:bg-orange-500/10 border-l-4 border-l-orange-500 cursor-pointer'
                            : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/50 active:bg-neutral-100 dark:active:bg-neutral-800 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-11 h-11 rounded-full flex items-center justify-center text-sm font-black shrink-0 ${
                            isPending
                              ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300'
                              : 'bg-orange-600/15 text-orange-700 dark:text-orange-300'
                          }`}
                        >
                          {getInitials(g.name)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-sm font-black text-neutral-900 dark:text-white truncate">{g.name}</div>
                            {isPending ? (
                              <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 text-[9px] font-black uppercase shrink-0">
                                Invito
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold text-neutral-400 shrink-0 tabular-nums">
                                {g.member_count || 1} membri
                              </span>
                            )}
                          </div>
                          {!isPending && (
                            <div className="flex items-center justify-between gap-2 mt-0.5">
                              <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                                {g.last_message || 'Apri la chat per iniziare'}
                              </p>
                              {Number(g.completed_meetups || 0) > 0 && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                                  <Sparkles className="w-2.5 h-2.5" />
                                  {g.completed_meetups}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                      {isPending && (
                        <div className="mt-2.5 flex items-center gap-2 pl-14">
                          <button
                            type="button"
                            onClick={() => handleRespondInvite(g.id, true)}
                            className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-black uppercase cursor-pointer"
                          >
                            Accetta
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRespondInvite(g.id, false)}
                            className="flex-1 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 text-[10px] font-black uppercase hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                          >
                            Rifiuta
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Active group workspace */}
          <div className="hidden lg:block lg:col-span-8">
            {!selectedGroupId || !groupDetail ? (
              <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-10 text-center space-y-2 h-full flex flex-col items-center justify-center min-h-[340px]">
                {loadingGroup ? (
                  <RefreshCw className="w-6 h-6 animate-spin text-orange-500" />
                ) : (
                  <>
                    <MessageCircle className="w-10 h-10 text-neutral-300 dark:text-neutral-700" />
                    <p className="text-sm font-black text-neutral-800 dark:text-white">Seleziona un gruppo</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-sm">
                      Apri una chat di gruppo per organizzare allenamenti, votare proposte con alternativa, condividere gare o lanciare subito una Sfida tra Amici.
                    </p>
                  </>
                )}
              </div>
            ) : (
              !isMobile && groupChatPanel
            )}
          </div>
          {isMobile && groupChatPanel && createPortal(groupChatPanel, document.body)}
          {isMobile && selectedGroupId && !groupDetail && loadingGroup &&
            createPortal(
              <div className="fixed inset-0 z-[1150] h-[100dvh] w-full bg-white dark:bg-neutral-900 flex flex-col items-center justify-center gap-3">
                <RefreshCw className="w-7 h-7 animate-spin text-orange-500" />
                <p className="text-xs font-bold text-neutral-500 dark:text-neutral-400">Caricamento chat...</p>
                <button
                  type="button"
                  onClick={() => setSelectedGroupId(null)}
                  className="mt-2 px-4 py-1.5 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-bold text-neutral-700 dark:text-neutral-200 cursor-pointer"
                >
                  Indietro
                </button>
              </div>,
              document.body
            )}
        </div>
      )}

      {/* === TAB: DIRECT MESSAGES === */}
      {subTab === 'direct' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 space-y-3">
            <button
              type="button"
              onClick={() => {
                setShooterSearchQ('');
                setShowNewDmModal(true);
              }}
              className="hidden lg:flex w-full py-2.5 px-4 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-black text-xs uppercase tracking-wider items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Contatta un Tiratore</span>
            </button>
            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 divide-y divide-neutral-200 dark:divide-neutral-800 overflow-hidden">
              {threads.length === 0 ? (
                <div className="p-8 text-center space-y-1.5">
                  <MessageCircle className="w-9 h-9 mx-auto text-neutral-300 dark:text-neutral-700" />
                  <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">Nessun messaggio diretto</p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Tocca + per contattare un altro tiratore: email e telefono restano sempre nascosti.
                  </p>
                </div>
              ) : (
                threads.map((th) => {
                  const fullName = `${th.other_name} ${th.other_surname}`.trim();
                  return (
                    <div
                      key={th.id}
                      onClick={() => setSelectedThreadId(th.id)}
                      className={`p-3.5 cursor-pointer transition-colors ${
                        !isMobile && selectedThreadId === th.id
                          ? 'bg-orange-50 dark:bg-orange-500/10 border-l-4 border-l-orange-500'
                          : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/50 active:bg-neutral-100 dark:active:bg-neutral-800'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-full bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 flex items-center justify-center text-sm font-black shrink-0">
                          {getInitials(fullName)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-black text-neutral-900 dark:text-white truncate">
                              {fullName}
                            </span>
                            {Number(th.unread_count || 0) > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full bg-cyan-500 text-neutral-950 text-[9px] font-black shrink-0">
                                {th.unread_count}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                            {th.last_message || th.other_society || 'Apri conversazione'}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="hidden lg:block lg:col-span-8">
            {!activeThread ? (
              <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-10 text-center space-y-2 min-h-[300px] flex flex-col items-center justify-center">
                <Lock className="w-9 h-9 text-neutral-300 dark:text-neutral-700" />
                <p className="text-sm font-black text-neutral-800 dark:text-white">Messaggi protetti dalla privacy</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-sm">
                  Seleziona una conversazione o contatta un altro tiratore: il sistema inoltra push ed eventuale email senza mai mostrare indirizzi o numeri di telefono.
                </p>
              </div>
            ) : (
              !isMobile && directChatPanel
            )}
          </div>
          {isMobile && directChatPanel && createPortal(directChatPanel, document.body)}
        </div>
      )}

      {/* === TAB: PRIVACY & ADMIN LIMITS === */}
      {subTab === 'settings' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4 sm:p-5 space-y-4">
            <h4 className="text-sm font-black uppercase tracking-wide text-neutral-900 dark:text-white flex items-center gap-2">
              <Settings className="w-4 h-4 text-orange-600 dark:text-orange-400" />
              <span>Impostazioni Community</span>
            </h4>

            {/* Chat Font Size Control */}
            <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-neutral-900 dark:text-white">
                    Dimensione testo chat
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    Attuale: <strong className="text-neutral-900 dark:text-white">{activeChatFont.label}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={chatFontStep <= 0}
                    onClick={() => setChatFontStep((s) => Math.max(0, s - 1))}
                    className="w-10 h-10 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white font-black text-xs flex items-center justify-center hover:border-orange-500 disabled:opacity-40 cursor-pointer transition-colors"
                    aria-label="Riduci testo chat"
                    title="Riduci testo chat"
                  >
                    A-
                  </button>
                  <button
                    type="button"
                    disabled={chatFontStep >= CHAT_FONT_SIZES.length - 1}
                    onClick={() => setChatFontStep((s) => Math.min(CHAT_FONT_SIZES.length - 1, s + 1))}
                    className="w-10 h-10 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white font-black text-sm flex items-center justify-center hover:border-orange-500 disabled:opacity-40 cursor-pointer transition-colors"
                    aria-label="Ingrandisci testo chat"
                    title="Ingrandisci testo chat"
                  >
                    A+
                  </button>
                </div>
              </div>
              <div className="flex justify-start">
                <div className="max-w-[90%] rounded-2xl rounded-bl-md px-3.5 py-2 border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
                  <p className={`${chatFontClass} text-neutral-900 dark:text-neutral-100 leading-snug`}>
                    Anteprima: ci vediamo domenica al campo alle 9:30!
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800">
              <div>
                <p className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
                  <span>Consenti inviti a gruppi e messaggi diretti</span>
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Se disattivi, nessun altro tiratore potrà invitarti in nuovi gruppi o avviare chat private con te.
                </p>
              </div>
              <button
                type="button"
                disabled={loadingConfig}
                onClick={handleToggleAllowInvites}
                className={`w-12 h-6 rounded-full relative transition-colors shrink-0 cursor-pointer ${
                  allowInvites ? 'bg-emerald-600' : 'bg-neutral-300 dark:bg-neutral-700'
                }`}
              >
                <span
                  className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-all ${
                    allowInvites ? 'left-7' : 'left-1'
                  }`}
                />
              </button>
            </div>

            {blockedUsers.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-black uppercase text-neutral-500 dark:text-neutral-400">Utenti bloccati</p>
                <div className="divide-y divide-neutral-200 dark:divide-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                  {blockedUsers.map((b) => (
                    <div key={b.id} className="flex items-center justify-between p-3 text-xs bg-white dark:bg-neutral-900">
                      <span className="font-bold text-neutral-900 dark:text-white">
                        {b.name} {b.surname} {b.society ? `(${b.society})` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUnblockUser(b.id)}
                        className="px-2.5 py-1 rounded-lg border border-neutral-300 dark:border-neutral-700 text-[10px] font-bold hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                      >
                        Sblocca
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {isAdmin && (
            <>
              <div className="rounded-2xl border border-orange-200 dark:border-orange-500/30 bg-white dark:bg-neutral-900 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-black uppercase tracking-wide text-orange-700 dark:text-orange-400 flex items-center gap-2">
                      <Settings className="w-4 h-4" />
                      <span>Gestione Limiti &amp; Email (Solo Admin)</span>
                    </h4>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Modifica in qualsiasi momento i limiti anti-spam, la conservazione messaggi e le email essenziali.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveAdminConfig}
                    disabled={savingConfig}
                    className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider cursor-pointer"
                  >
                    {savingConfig ? 'Salvataggio...' : 'Salva Limiti'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {[
                    { key: 'maxMessageLength', label: 'Max caratteri per messaggio', min: 80, max: 2000 },
                    { key: 'maxMessagesPerDay', label: 'Max messaggi/giorno per utente', min: 5, max: 300 },
                    { key: 'maxGroupsPerUser', label: 'Max gruppi creati per utente', min: 1, max: 50 },
                    { key: 'maxMembersPerGroup', label: 'Max membri per gruppo', min: 2, max: 100 },
                    { key: 'maxMessagesPerGroupKept', label: 'Messaggi conservati per gruppo', min: 50, max: 1000 },
                    { key: 'retentionDays', label: 'Giorni conservazione testo', min: 14, max: 365 },
                  ].map((field) => (
                    <label key={field.key} className="block space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-neutral-600 dark:text-neutral-400">
                        {field.label}
                      </span>
                      <input
                        type="number"
                        min={field.min}
                        max={field.max}
                        value={(configDraft as any)[field.key]}
                        onChange={(e) =>
                          setConfigDraft((prev) => ({
                            ...prev,
                            [field.key]: parseInt(e.target.value, 10) || field.min,
                          }))
                        }
                        className="w-full rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm font-bold text-neutral-900 dark:text-white focus:border-orange-500 outline-none"
                      />
                    </label>
                  ))}
                </div>

                <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
                  <p className="text-[10px] font-black uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    Email essenziali (la chat normale usa sempre solo Push + campanella)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {[
                      { key: 'emailOnGroupInvite', label: 'Invito a un gruppo' },
                      { key: 'emailOnProposal', label: 'Nuova proposta uscita' },
                      { key: 'emailOnDirectMessage', label: 'DM (max 1 ogni 12h)' },
                    ].map((opt) => (
                      <label
                        key={opt.key}
                        className="flex items-center gap-2.5 p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 cursor-pointer text-xs font-bold text-neutral-800 dark:text-neutral-200"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean((configDraft as any)[opt.key])}
                          onChange={(e) =>
                            setConfigDraft((prev) => ({ ...prev, [opt.key]: e.target.checked }))
                          }
                          className="w-4 h-4 accent-orange-600"
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-3">
                <h4 className="text-sm font-black uppercase tracking-wide text-neutral-900 dark:text-white flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                  <span>Segnalazioni Community ({reports.filter((r) => r.status === 'open').length} aperte)</span>
                </h4>
                {reports.length === 0 ? (
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">Nessuna segnalazione ricevuta.</p>
                ) : (
                  <div className="divide-y divide-neutral-200 dark:divide-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                    {reports.map((r) => (
                      <div key={r.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div className="space-y-0.5">
                          <div className="font-bold text-neutral-900 dark:text-white">
                            {r.reason}
                          </div>
                          <div className="text-[10px] text-neutral-500 dark:text-neutral-400">
                            Da: {r.reporter_name} {r.reporter_surname} · Segnalato: {r.target_name} {r.target_surname}
                            {r.group_name ? ` · Gruppo: ${r.group_name}` : ''} · {formatShortTime(r.created_at)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {r.status === 'open' ? (
                            <button
                              type="button"
                              onClick={async () => {
                                await fetch(`/api/community/admin/reports/${r.id}`, {
                                  method: 'PUT',
                                  headers: authHeaders(true),
                                  body: JSON.stringify({ status: 'resolved' }),
                                });
                                void fetchReports();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-black uppercase cursor-pointer"
                            >
                              Segna risolta
                            </button>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-neutral-200 dark:bg-neutral-800 text-[10px] font-bold uppercase text-neutral-600 dark:text-neutral-400">
                              {r.status}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* === PORTALED MODALS === */}
      {(showCreateGroup || showInviteModal || showNewDmModal) &&
        createPortal(
          <div className="fixed inset-0 z-[1250] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-lg rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
              <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
                <h3 className="text-sm font-black uppercase tracking-wide text-neutral-900 dark:text-white">
                  {showCreateGroup
                    ? 'Nuovo Gruppo Tiratori'
                    : showInviteModal
                      ? 'Invita altri tiratori'
                      : 'Contatta un tiratore'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateGroup(false);
                    setShowInviteModal(false);
                    setShowNewDmModal(false);
                  }}
                  className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form
                onSubmit={showCreateGroup ? handleCreateGroup : (e) => { e.preventDefault(); void handleInviteMore(); }}
                className="p-5 space-y-4 overflow-y-auto flex-1"
              >
                {showCreateGroup && (
                  <>
                    <label className="block space-y-1">
                      <span className="text-[10px] font-black uppercase text-neutral-500">Nome Gruppo *</span>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={newGroupName}
                        onChange={(e) => setNewGroupName(e.target.value)}
                        placeholder="Es. Compak Domenica, Amici Fossa..."
                        className="w-full rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3.5 py-2 text-sm text-neutral-900 dark:text-white focus:border-orange-500 outline-none"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[10px] font-black uppercase text-neutral-500">Descrizione (opzionale)</span>
                      <input
                        type="text"
                        maxLength={220}
                        value={newGroupDesc}
                        onChange={(e) => setNewGroupDesc(e.target.value)}
                        placeholder="Es. Allenamenti e trasferte regionali"
                        className="w-full rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3.5 py-2 text-sm text-neutral-900 dark:text-white focus:border-orange-500 outline-none"
                      />
                    </label>
                  </>
                )}

                <div className="space-y-2">
                  <span className="text-[10px] font-black uppercase text-neutral-500 block">
                    {showNewDmModal ? 'Cerca il tiratore da contattare' : `Invita tiratori (max ${config.maxMembersPerGroup} membri)`}
                  </span>
                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                    <input
                      type="text"
                      value={shooterSearchQ}
                      onChange={(e) => setShooterSearchQ(e.target.value)}
                      placeholder="Cerca per nome, cognome o società..."
                      className="w-full rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 pl-9 pr-3 py-2 text-sm text-neutral-900 dark:text-white focus:border-orange-500 outline-none"
                    />
                  </div>
                  {!showNewDmModal && selectedInvitees.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedInvitees.map((s) => (
                        <span
                          key={s.id}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-orange-100 dark:bg-orange-500/20 text-orange-800 dark:text-orange-300 text-[11px] font-bold"
                        >
                          {s.name} {s.surname}
                          <button type="button" onClick={() => toggleInvitee(s)} className="cursor-pointer">
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="max-h-56 overflow-y-auto divide-y divide-neutral-200 dark:divide-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800">
                    {searchingShooters ? (
                      <div className="p-4 text-center text-xs text-neutral-400">Ricerca...</div>
                    ) : shooterResults.length === 0 ? (
                      <div className="p-4 text-center text-xs text-neutral-400">Nessun tiratore trovato</div>
                    ) : (
                      shooterResults.map((s) => {
                        const disabled = !s.allow_community_invites;
                        const picked = selectedInvitees.some((p) => p.id === s.id);
                        return (
                          <button
                            key={s.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => (showNewDmModal ? void handleStartDirectThread(s) : toggleInvitee(s))}
                            className={`w-full px-3.5 py-2.5 flex items-center justify-between text-left text-xs transition-colors ${
                              disabled
                                ? 'opacity-50 cursor-not-allowed'
                                : picked
                                  ? 'bg-orange-50 dark:bg-orange-500/15 cursor-pointer'
                                  : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/60 cursor-pointer'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-neutral-900 dark:text-white">
                                {s.surname} {s.name}
                              </div>
                              <div className="text-[10px] text-neutral-500 dark:text-neutral-400 truncate">
                                {s.society || 'Senza società'} {s.category ? `· ${s.category}` : ''}
                                {disabled ? ' · Inviti disattivati' : ''}
                              </div>
                            </div>
                            {!disabled && !showNewDmModal && picked && <Check className="w-4 h-4 text-orange-600 shrink-0" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {!showNewDmModal && (
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowCreateGroup(false);
                        setShowInviteModal(false);
                      }}
                      className="px-4 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-bold cursor-pointer"
                    >
                      Annulla
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-black uppercase tracking-wider cursor-pointer"
                    >
                      {showCreateGroup ? 'Crea Gruppo' : 'Invia Inviti'}
                    </button>
                  </div>
                )}
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Proposal modal */}
      {showProposalModal &&
        createPortal(
          <div className="fixed inset-0 z-[1250] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <form
              onSubmit={handleCreateProposal}
              className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
                <h3 className="text-sm font-black uppercase text-neutral-900 dark:text-white">
                  Proponi Allenamento o Sfida
                </h3>
                <button type="button" onClick={() => setShowProposalModal(false)} className="p-1 text-neutral-500 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3">
                <input
                  type="text"
                  required
                  value={propTitle}
                  onChange={(e) => setPropTitle(e.target.value)}
                  placeholder="Titolo (es. Allenamento Compak 50 piattelli)"
                  className="w-full rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3.5 py-2 text-sm text-neutral-900 dark:text-white outline-none focus:border-orange-500"
                />
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-0.5">
                    Campo / TAV *
                  </label>
                  <SocietySearch
                    value={propLocation}
                    onChange={(name) => setPropLocation(name)}
                    societies={societies}
                    placeholder="Cerca e seleziona Campo / TAV..."
                    required
                    className="!bg-neutral-50 dark:!bg-neutral-950 !border-neutral-300 dark:!border-neutral-700 !text-neutral-900 dark:!text-white !placeholder:text-neutral-400 focus:!border-orange-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-0.5">
                    Disciplina
                  </label>
                  <div className="relative">
                    <select
                      value={propDiscipline}
                      onChange={(e) => setPropDiscipline(e.target.value)}
                      className="w-full appearance-none rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3.5 py-2 pr-9 text-sm text-neutral-900 dark:text-white outline-none focus:border-orange-500 cursor-pointer"
                    >
                      {PROPOSAL_DISCIPLINES.map((d) => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-neutral-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    required
                    value={propDate}
                    onChange={(e) => setPropDate(e.target.value)}
                    className="w-full rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-900 dark:text-white outline-none focus:border-orange-500"
                  />
                  <input
                    type="time"
                    value={propTime}
                    onChange={(e) => setPropTime(e.target.value)}
                    className="w-full rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-900 dark:text-white outline-none focus:border-orange-500"
                  />
                </div>
                <textarea
                  rows={2}
                  maxLength={250}
                  value={propNotes}
                  onChange={(e) => setPropNotes(e.target.value)}
                  placeholder="Note aggiuntive (es. ci troviamo al bar alle 9:30)"
                  className="w-full rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3.5 py-2 text-sm text-neutral-900 dark:text-white outline-none focus:border-orange-500"
                />
                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" onClick={() => setShowProposalModal(false)} className="px-4 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-bold cursor-pointer">
                    Annulla
                  </button>
                  <button type="submit" className="px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-black uppercase cursor-pointer">
                    Invia Proposta
                  </button>
                </div>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Alternative proposal modal */}
      {altProposal &&
        createPortal(
          <div className="fixed inset-0 z-[1250] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 shadow-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black uppercase text-neutral-900 dark:text-white">Proponi alternativa</h3>
                <button type="button" onClick={() => setAltProposal(null)} className="p-1 text-neutral-500 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider ml-0.5">
                  Campo / TAV alternativo
                </label>
                <SocietySearch
                  value={altLocation}
                  onChange={(name) => setAltLocation(name)}
                  societies={societies}
                  placeholder="Cerca campo alternativo..."
                  className="!bg-neutral-50 dark:!bg-neutral-950 !border-neutral-300 dark:!border-neutral-700 !text-neutral-900 dark:!text-white !placeholder:text-neutral-400 focus:!border-orange-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={altDate}
                  onChange={(e) => setAltDate(e.target.value)}
                  className="w-full rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-900 dark:text-white"
                />
                <input
                  type="time"
                  value={altTime}
                  onChange={(e) => setAltTime(e.target.value)}
                  className="w-full rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-900 dark:text-white"
                />
              </div>
              <input
                type="text"
                maxLength={200}
                value={altNote}
                onChange={(e) => setAltNote(e.target.value)}
                placeholder="Commento breve..."
                className="w-full rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-900 dark:text-white"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAltProposal(null)} className="px-4 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-bold cursor-pointer">
                  Annulla
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleRespondProposal(altProposal.id, 'alternative', {
                      alternative_date: altDate,
                      alternative_time: altTime,
                      alternative_location: altLocation,
                      note: altNote,
                    })
                  }
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-black uppercase cursor-pointer"
                >
                  Invia alternativa
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Share Event / Result Modal */}
      {shareModalMode &&
        createPortal(
          <div className="fixed inset-0 z-[1250] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-lg rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 shadow-2xl overflow-hidden max-h-[85vh] flex flex-col">
              <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
                <h3 className="text-sm font-black uppercase text-neutral-900 dark:text-white">
                  {shareModalMode === 'event' ? 'Condividi Gara nel Gruppo' : 'Condividi un tuo Risultato'}
                </h3>
                <button type="button" onClick={() => setShareModalMode(null)} className="p-1 text-neutral-500 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 space-y-3 overflow-y-auto flex-1">
                {shareModalMode === 'event' && (
                  <input
                    type="text"
                    maxLength={120}
                    value={shareEventSquadNote}
                    onChange={(e) => setShareEventSquadNote(e.target.value)}
                    placeholder="Opzionale: es. Mi sono iscritto al turno delle 10:30, chi viene?"
                    className="w-full rounded-xl border border-orange-300 dark:border-orange-500/40 bg-orange-50/40 dark:bg-neutral-950 px-3 py-2 text-xs text-neutral-900 dark:text-white outline-none"
                  />
                )}
                <input
                  type="text"
                  value={shareSearch}
                  onChange={(e) => setShareSearch(e.target.value)}
                  placeholder="Filtra per nome o campo..."
                  className="w-full rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-xs text-neutral-900 dark:text-white outline-none"
                />
                <div className="divide-y divide-neutral-200 dark:divide-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                  {shareModalMode === 'event'
                    ? filteredShareEvents.map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => handleShareItem(ev.id)}
                          className="w-full p-3 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/60 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-black text-neutral-900 dark:text-white truncate">{ev.name}</div>
                            <div className="text-[10px] text-neutral-500 dark:text-neutral-400">
                              {ev.location} · {ev.start_date} · {ev.discipline}
                            </div>
                          </div>
                          <Share2 className="w-4 h-4 text-orange-600 shrink-0" />
                        </button>
                      ))
                    : filteredShareCompetitions.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleShareItem(c.id)}
                          className="w-full p-3 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/60 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-black text-neutral-900 dark:text-white truncate">{c.name}</div>
                            <div className="text-[10px] text-neutral-500 dark:text-neutral-400">
                              {c.date} · {c.location} · {c.discipline}
                            </div>
                          </div>
                          <span className="text-xs font-black text-orange-600 shrink-0">
                            {c.totalscore}/{c.totaltargets}
                          </span>
                        </button>
                      ))}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Members modal */}
      {showMembersModal && groupDetail &&
        createPortal(
          <div className="fixed inset-0 z-[1250] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 shadow-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
                <h3 className="text-sm font-black uppercase text-neutral-900 dark:text-white">
                  Membri del Gruppo ({groupDetail.members.length})
                </h3>
                <button type="button" onClick={() => setShowMembersModal(false)} className="p-1 text-neutral-500 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 max-h-80 overflow-y-auto divide-y divide-neutral-200 dark:divide-neutral-800">
                {groupDetail.members.map((m: any) => (
                  <div key={m.user_id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-bold text-neutral-900 dark:text-white">
                        {m.surname} {m.name}
                      </div>
                      <div className="text-[10px] text-neutral-500 dark:text-neutral-400">
                        {m.society || 'Senza società'} · {m.status === 'pending' ? 'Invito in attesa' : m.role === 'admin' ? 'Creatore' : 'Membro'}
                      </div>
                    </div>
                    {Number(m.user_id) !== Number(user.id) &&
                      (Number(groupDetail.group.creator_id) === Number(user.id) || isAdmin) && (
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch(`/api/community/groups/${selectedGroupId}/members/${m.user_id}`, {
                              method: 'DELETE',
                              headers: authHeaders(),
                            });
                            void fetchGroupDetail(selectedGroupId!, false);
                          }}
                          className="px-2 py-1 rounded-lg text-[10px] font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 cursor-pointer"
                        >
                          Rimuovi
                        </button>
                      )}
                  </div>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Report modal */}
      {reportModal &&
        createPortal(
          <div className="fixed inset-0 z-[1250] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <form
              onSubmit={handleSubmitReport}
              className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 shadow-2xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black uppercase text-neutral-900 dark:text-white">
                  Segnala {reportModal.label}
                </h3>
                <button type="button" onClick={() => setReportModal(null)} className="p-1 text-neutral-500 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <textarea
                rows={3}
                required
                maxLength={300}
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Spiega brevemente il motivo della segnalazione..."
                className="w-full rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-900 dark:text-white outline-none focus:border-orange-500"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setReportModal(null)} className="px-4 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-bold cursor-pointer">
                  Annulla
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase cursor-pointer">
                  Invia segnalazione
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
      {/* Mobile WhatsApp-style Floating Action Button (+) */}
      {isMobile && !isAnyChatFullscreen && (subTab === 'groups' || subTab === 'direct') &&
        createPortal(
          <button
            type="button"
            onClick={() => {
              setShooterSearchQ('');
              if (subTab === 'groups') {
                setSelectedInvitees([]);
                setShowCreateGroup(true);
              } else {
                setShowNewDmModal(true);
              }
            }}
            className="lg:hidden fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] sm:bottom-6 right-5 z-[990] w-14 h-14 rounded-2xl bg-orange-600 hover:bg-orange-500 active:scale-95 text-white shadow-xl shadow-orange-600/30 flex items-center justify-center transition-all cursor-pointer"
            aria-label={subTab === 'groups' ? 'Nuovo gruppo tiratori' : 'Contatta un tiratore'}
            title={subTab === 'groups' ? 'Nuovo gruppo tiratori' : 'Contatta un tiratore'}
          >
            <Plus className="w-6 h-6" />
          </button>,
          document.body
        )}
    </div>
  );
};

export default CommunityHub;
