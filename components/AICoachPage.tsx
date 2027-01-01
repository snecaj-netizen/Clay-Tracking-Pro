
import React, { useState, useEffect, useRef } from 'react';
import { Competition, Cartridge, Discipline, CompetitionLevel } from '../types';
import ReactMarkdown from 'react-markdown';
import { useLanguage } from '../contexts/LanguageContext';

interface Message {
  role: 'user' | 'model';
  text: string;
  timestamp: Date;
}

interface AICoachPageProps {
  competitions: Competition[];
  cartridges: Cartridge[];
  user: any;
}

const AICoachPage: React.FC<AICoachPageProps> = ({ 
  competitions = [], 
  cartridges = [], 
  user 
}) => {
  const { t } = useLanguage();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [coachStatus, setCoachStatus] = useState<'idle' | 'thinking'>('idle');
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const userKey = user?.id || user?.email || user?.name || 'guest';
  const storageKey = `clay_tracker_saved_coach_chats_${userKey}`;

  const [activeTab, setActiveTab] = useState<'chat' | 'saved'>('chat');
  const [savedChats, setSavedChats] = useState<Array<{ id: string | number; question: string; answer: string; date: string; dbId?: number }>>(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const buildAuthHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'fetch',
    };
    try {
      const storedToken = localStorage.getItem('token');
      if (storedToken && storedToken !== 'session' && storedToken !== 'null' && storedToken !== 'undefined') {
        headers.Authorization = `Bearer ${storedToken}`;
      }
    } catch {
      // ignore storage errors
    }
    return headers;
  };

  const writeLocalCache = (items: Array<{ id: string | number; question: string; answer: string; date: string; dbId?: number }>) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(items));
    } catch (e) {
      console.error('Error caching saved chats locally:', e);
    }
  };

  useEffect(() => {
    let active = true;
    let cachedLocal: Array<{ id: string | number; question: string; answer: string; date: string; dbId?: number }> = [];
    try {
      const stored = localStorage.getItem(storageKey);
      cachedLocal = stored ? JSON.parse(stored) : [];
      if (Array.isArray(cachedLocal)) {
        setSavedChats(cachedLocal);
      } else {
        cachedLocal = [];
      }
    } catch {
      cachedLocal = [];
    }

    const syncWithServer = async () => {
      try {
        const res = await fetch('/api/coach/saved-advice', {
          credentials: 'same-origin',
          headers: buildAuthHeaders(),
        });
        if (!res.ok) return;
        const rows = await res.json();
        if (!Array.isArray(rows) || !active) return;

        let serverItems = rows.map((r: { id: number; question: string; answer: string; created_at?: string }) => ({
          id: `db_${r.id}`,
          dbId: Number(r.id),
          question: r.question,
          answer: r.answer,
          date: r.created_at ? new Date(r.created_at).toLocaleString('it-IT') : new Date().toLocaleString('it-IT'),
        }));

        // Migrate any legacy browser-only items to DB once
        const legacyItems = cachedLocal.filter(
          (loc) =>
            !loc.dbId &&
            loc.question &&
            loc.answer &&
            !serverItems.some((sv) => sv.question === loc.question && sv.answer === loc.answer)
        );
        if (legacyItems.length > 0) {
          const migrated: typeof serverItems = [];
          for (const leg of legacyItems) {
            try {
              const migRes = await fetch('/api/coach/saved-advice', {
                method: 'POST',
                credentials: 'same-origin',
                headers: buildAuthHeaders(),
                body: JSON.stringify({ question: leg.question, answer: leg.answer }),
              });
              if (migRes.ok) {
                const created = await migRes.json();
                migrated.push({
                  id: `db_${created.id}`,
                  dbId: Number(created.id),
                  question: created.question,
                  answer: created.answer,
                  date: created.created_at ? new Date(created.created_at).toLocaleString('it-IT') : leg.date,
                });
              }
            } catch {
              // Keep local fallback
            }
          }
          if (migrated.length > 0) {
            serverItems = [...migrated, ...serverItems];
          }
        }

        if (!active) return;
        setSavedChats(serverItems);
        writeLocalCache(serverItems);
      } catch {
        // Offline fallback: keep local cache
      }
    };

    if (user?.id) {
      void syncWithServer();
    }
    return () => {
      active = false;
    };
  }, [storageKey, user?.id]);

  const saveExchange = async (question: string, answer: string) => {
    const key = `${question}::${answer.slice(0, 40)}`;
    if (savingKey === key) return;
    setSavingKey(key);
    try {
      const res = await fetch('/api/coach/saved-advice', {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildAuthHeaders(),
        body: JSON.stringify({ question, answer }),
      });
      if (res.ok) {
        const created = await res.json();
        const newItem = {
          id: `db_${created.id}`,
          dbId: Number(created.id),
          question: created.question,
          answer: created.answer,
          date: created.created_at ? new Date(created.created_at).toLocaleString('it-IT') : new Date().toLocaleString('it-IT'),
        };
        setSavedChats((prev) => {
          const filtered = prev.filter((c) => !(c.question === newItem.question && c.answer === newItem.answer));
          const updated = [newItem, ...filtered];
          writeLocalCache(updated);
          return updated;
        });
        return;
      }
    } catch {
      // Fallback to localStorage if offline
    } finally {
      setSavingKey(null);
    }

    const fallbackItem = {
      id: 'chat_' + Date.now() + Math.random().toString(36).slice(2, 7),
      question,
      answer,
      date: new Date().toLocaleString('it-IT'),
    };
    setSavedChats((prev) => {
      const updated = [fallbackItem, ...prev];
      writeLocalCache(updated);
      return updated;
    });
  };

  const removeSavedChat = async (id: string | number) => {
    const target = savedChats.find((c) => c.id === id);
    const updated = savedChats.filter((c) => c.id !== id);
    setSavedChats(updated);
    writeLocalCache(updated);

    if (target?.dbId) {
      try {
        await fetch(`/api/coach/saved-advice/${target.dbId}`, {
          method: 'DELETE',
          credentials: 'same-origin',
          headers: buildAuthHeaders(),
        });
      } catch {
        // Ignore offline delete error
      }
    }
  };

  const scrollToBottom = (smooth = true) => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({
        top: scrollContainerRef.current.scrollHeight,
        behavior: smooth ? "smooth" : "auto"
      });
    }
  };

  useEffect(() => {
    if (messages.length > 1) {
      scrollToBottom(true);
    }
  }, [messages]);

  // Initial greeting
  useEffect(() => {
    if (messages.length === 0 && competitions.length > 0) {
      const initialGreeting = async () => {
        setCoachStatus('thinking');
        const isSociety = user?.role === 'society';
        const filteredCount = isSociety 
          ? competitions.filter(c => c.discipline !== Discipline.TRAINING && c.level !== CompetitionLevel.TRAINING).length
          : competitions.length;

        const nameDisplay = user?.name || (isSociety ? t('society_label') : t('shooter'));

        const greeting = isSociety 
          ? `${t('coach_welcome_society').replace('{{name}}', nameDisplay).replace('{{count}}', filteredCount.toString())} \n\n ${t('coach_welcome_society_desc')}`
          : `${t('coach_welcome_shooter').replace('{{name}}', nameDisplay).replace('{{count}}', filteredCount.toString())} \n\n ${t('coach_welcome_shooter_desc')}`;
        
        setMessages([{
          role: 'model',
          text: greeting,
          timestamp: new Date()
        }]);
        setCoachStatus('idle');
      };
      initialGreeting();
    } else if (messages.length === 0 && competitions.length === 0) {
      setMessages([{
        role: 'model',
        text: t('coach_welcome_no_results'),
        timestamp: new Date()
      }]);
    }
  }, [competitions.length, user?.name, user?.role]);

  const handleSend = async () => {
    if (!input.trim() || loading) return;

    const userMessage: Message = {
      role: 'user',
      text: input,
      timestamp: new Date()
    };

    const currentHistory = [...messages];
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setLoading(true);
    setCoachStatus('thinking');

    try {
      const isSociety = user?.role === 'society';
      
      // Prepare context
      const filteredComps = isSociety 
        ? competitions.filter(c => c.discipline !== Discipline.TRAINING && c.level !== CompetitionLevel.TRAINING)
        : competitions;

      const now = new Date();
      const todayStr = now.toISOString().split('T')[0];

      const lastComps = [...filteredComps]
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .slice(0, 30);

      const context = isSociety 
        ? t('ai_coach_sys_society')
            .replace('{{today}}', todayStr)
            .replace('{{name}}', user?.name || '')
            .replace('{{records}}', lastComps.map(c => {
              const isUpcoming = new Date(c.date) >= now || (c.totalScore === 0 && c.totalTargets > 0);
              const status = isUpcoming ? '[FUTURA/IN CORSO]' : '[CONCLUSA]';
              return `- ${status} ${c.date}: ${c.userName || 'Tiratore'} ${c.userSurname || ''} - ${c.name} (${c.discipline}), Punteggio: ${c.totalScore}/${c.totalTargets}, Note: ${c.notes || 'Nessuna'}`;
            }).join('\n'))
        : t('ai_coach_sys_shooter')
            .replace('{{today}}', todayStr)
            .replace('{{name}}', user?.name || '')
            .replace('{{surname}}', user?.surname || '')
            .replace('{{role}}', user?.role || '')
            .replace('{{records}}', lastComps.slice(0, 20).map(c => {
              const isUpcoming = new Date(c.date) >= now || (c.totalScore === 0 && c.totalTargets > 0);
              const status = isUpcoming ? '[FUTURA/IN CORSO]' : '[CONCLUSA]';
              return `- ${status} ${c.date}: ${c.name} (${c.discipline}), Punteggio: ${c.totalScore}/${c.totalTargets}, Media: ${c.averagePerSeries.toFixed(2)}, Note: ${c.notes || 'Nessuna'}`;
            }).join('\n'))
            .replace('{{cartridges}}', cartridges.map(c => `- ${c.producer} ${c.model} (${c.leadNumber}), Qta: ${c.quantity}`).join('\n'));

      const response = await fetch('/api/coach/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          message: userMessage.text,
          history: currentHistory.map(m => ({
            role: m.role,
            parts: [{ text: m.text }]
          })),
          systemInstruction: context
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Errore nella comunicazione con il coach');
      }

      const data = await response.json();
      
      setMessages(prev => [...prev, {
        role: 'model',
        text: data.text || t('coach_error_no_response'),
        timestamp: new Date()
      }]);

    } catch (error: any) {
      console.error("Coach Error:", error);
      setMessages(prev => [...prev, {
        role: 'model',
        text: error.message || t('coach_error_generic'),
        timestamp: new Date()
      }]);
    } finally {
      setLoading(false);
      setCoachStatus('idle');
    }
  };

  const suggestedQuestions = user?.role === 'society' ? [
    t('q_top_3_form'),
    t('q_team_strategy'),
    t('q_analyze_last_results'),
    t('q_recommend_convocations'),
    t('q_identify_competitive')
  ] : [
    t('q_analyze_trend'),
    t('q_improve_compak'),
    t('q_practice_suggestion'),
    t('q_best_cartridges'),
    t('q_mental_analysis')
  ];

  return (
    <div className="flex flex-col w-full max-w-5xl mx-auto flex-1 min-h-[calc(100dvh-12rem)] sm:min-h-[calc(100dvh-14rem)]">
      {/* Coach Header */}
      <div className="mb-4 sm:mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <div className="w-10 h-10 bg-orange-600/20 rounded-xl flex items-center justify-center text-orange-500 shrink-0">
            <i className="fas fa-user-tie text-lg"></i>
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-neutral-900 dark:text-[#ffffff] uppercase tracking-tight">
              {user?.role === 'society' ? t('coach_ai_consultant') : t('coach_ai_personal')}
            </h2>
            <p className="text-sm font-medium text-neutral-500 dark:text-neutral-400 mt-0.5">
              {coachStatus === 'thinking' ? t('coach_thinking') : (user?.role === 'society' ? t('coach_ready_society') : t('coach_ready_shooter'))}
            </p>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-900 p-1 rounded-xl border border-neutral-200 dark:border-neutral-800 w-full sm:w-auto justify-center">
          <button
            onClick={() => setActiveTab('chat')}
            className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-2 ${
              activeTab === 'chat' ? 'bg-orange-600 text-[#ffffff] shadow-sm' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
            }`}
          >
            <i className="fas fa-comments"></i>
            <span>Chat</span>
          </button>
          <button
            onClick={() => setActiveTab('saved')}
            className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-2 ${
              activeTab === 'saved' ? 'bg-orange-600 text-[#ffffff] shadow-sm' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
            }`}
          >
            <i className="fas fa-bookmark"></i>
            <span>Consigli Salvati ({savedChats.length})</span>
          </button>
        </div>
      </div>

      {activeTab === 'saved' ? (
        <div className="flex-1 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden flex flex-col p-4 sm:p-6 overflow-y-auto space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-200 dark:border-neutral-800">
            <div>
              <h3 className="text-sm font-extrabold text-neutral-900 dark:text-[#ffffff] uppercase tracking-wider">Consigli e Conversazioni Salvate</h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Sincronizzati sul tuo account e disponibili anche offline.</p>
            </div>
            <span className="text-xs font-mono bg-neutral-100 dark:bg-neutral-800 text-[#c2410c] dark:text-[#fb923c] px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 tabular-nums">
              {savedChats.length} {savedChats.length === 1 ? 'Salvato' : 'Salvati'}
            </span>
          </div>

          {savedChats.length === 0 ? (
            <div className="flex flex-col items-center justify-center flex-1 py-16 text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-neutral-400 dark:text-neutral-500 text-2xl">
                <i className="fas fa-bookmark"></i>
              </div>
              <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">Nessun consiglio salvato</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-sm">
                Durante la chat con il coach AI, clicca sul pulsante "Salva per offline" in qualsiasi risposta per ritrovarla qui anche senza connessione internet.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {savedChats.map((item) => (
                <div key={item.id} className="bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-3 relative group">
                  <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400 font-mono">
                    <span>{item.date}</span>
                    <button
                      onClick={() => removeSavedChat(item.id)}
                      className="text-red-600 dark:text-red-400 hover:underline transition p-1 flex items-center gap-1 font-sans font-semibold"
                      title="Rimuovi dai salvati"
                    >
                      <i className="fas fa-trash-alt"></i> Rimuovi
                    </button>
                  </div>
                  
                  <div className="bg-orange-600/10 border border-orange-500/20 p-3 rounded-xl">
                    <p className="text-[10px] font-bold text-[#c2410c] dark:text-[#fb923c] uppercase tracking-wider mb-1">Domanda:</p>
                    <p className="text-xs text-neutral-900 dark:text-[#ffffff] font-semibold">{item.question}</p>
                  </div>

                  <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-3.5 rounded-xl">
                    <p className="text-[10px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1.5">Risposta del Coach:</p>
                    <div className="prose prose-sm dark:prose-invert max-w-none text-neutral-700 dark:text-neutral-200 text-xs">
                      <ReactMarkdown>{item.answer}</ReactMarkdown>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Chat Area */
        <div className="flex-1 bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden flex flex-col">
          <div 
            ref={scrollContainerRef}
            className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-6 custom-scrollbar"
          >
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'} animate-in fade-in duration-300`}>
                <div className={`max-w-[85%] sm:max-w-[75%] p-4 rounded-2xl ${
                  m.role === 'user' 
                    ? 'bg-orange-600 text-white rounded-tr-none' 
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 rounded-tl-none border border-neutral-200 dark:border-neutral-700'
                }`}>
                  <div className={`prose prose-sm max-w-none ${m.role === 'user' ? 'prose-invert text-white' : 'dark:prose-invert text-neutral-800 dark:text-neutral-100'}`}>
                    <ReactMarkdown>{m.text}</ReactMarkdown>
                  </div>
                  
                  {m.role === 'model' && i > 0 && messages[i - 1]?.role === 'user' && (
                    <div className="mt-3 pt-2 border-t border-neutral-200 dark:border-neutral-700 flex items-center justify-between gap-3">
                      <span className="text-[10px] text-neutral-500 dark:text-neutral-400 font-mono">
                        {savedChats.some(s => s.question === messages[i - 1].text && s.answer === m.text) ? 'Salvato offline' : ''}
                      </span>
                      <button
                        onClick={() => saveExchange(messages[i - 1].text, m.text)}
                        disabled={savedChats.some(s => s.question === messages[i - 1].text && s.answer === m.text)}
                        className="px-2.5 py-1 bg-[#ffffff] dark:bg-neutral-700 hover:bg-neutral-200 dark:hover:bg-neutral-600 disabled:opacity-50 text-neutral-800 dark:text-white border border-neutral-300 dark:border-neutral-600 rounded-lg text-[10px] font-bold uppercase tracking-wider transition flex items-center gap-1 cursor-pointer"
                      >
                        <i className="fas fa-bookmark"></i>
                        <span>{savedChats.some(s => s.question === messages[i - 1].text && s.answer === m.text) ? 'Salvato' : 'Salva per offline'}</span>
                      </button>
                    </div>
                  )}

                  <div className={`text-[10px] mt-2 font-semibold uppercase tracking-wider opacity-60 ${m.role === 'user' ? 'text-right text-white' : 'text-left text-neutral-500 dark:text-neutral-400'}`}>
                    {m.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start animate-pulse">
                <div className="bg-neutral-100 dark:bg-neutral-800 p-4 rounded-2xl rounded-tl-none border border-neutral-200 dark:border-neutral-700">
                  <div className="flex gap-1">
                    <div className="w-1.5 h-1.5 bg-neutral-400 dark:bg-neutral-500 rounded-full animate-bounce"></div>
                    <div className="w-1.5 h-1.5 bg-neutral-400 dark:bg-neutral-500 rounded-full animate-bounce [animation-delay:0.2s]"></div>
                    <div className="w-1.5 h-1.5 bg-neutral-400 dark:bg-neutral-500 rounded-full animate-bounce [animation-delay:0.4s]"></div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Suggested Questions */}
          {messages.length < 3 && (
            <div className="px-4 sm:px-6 pb-2 flex gap-2 overflow-x-auto no-scrollbar shrink-0 scroll-shadows">
              {suggestedQuestions.map((q, i) => (
                <button
                  key={i}
                  onClick={() => setInput(q)}
                  className="whitespace-nowrap bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider border border-neutral-200 dark:border-neutral-700 transition-all active:scale-95"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {/* Input Area */}
          <div className="p-4 bg-[#ffffff] dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-800 shrink-0">
            <div className="relative flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={t('coach_input_placeholder')}
                className="flex-1 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-800 rounded-xl px-4 py-3.5 text-sm text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-orange-600 transition-all"
              />
              <button
                onClick={handleSend}
                disabled={!input.trim() || loading}
                className="w-12 h-12 bg-orange-600 hover:bg-orange-700 dark:hover:bg-orange-500 disabled:opacity-50 disabled:hover:bg-orange-600 text-white rounded-xl flex items-center justify-center transition-all active:scale-95 shrink-0"
              >
                <i className={`fas ${loading ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`}></i>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AICoachPage;
