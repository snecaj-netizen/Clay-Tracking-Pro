import React, { useState, useEffect, useCallback } from 'react';
import { Archive, Download, RotateCcw, Trash2, Plus, Lock, RefreshCw } from 'lucide-react';
import { useUI } from '../contexts/UIContext';

interface SnapshotSummary {
  societies?: number;
  users?: number;
  events?: number;
  registrations?: number;
  squads?: number;
  teams?: number;
  competitions?: number;
}

interface SnapshotItem {
  id: number;
  scope: 'admin' | 'society';
  society_id: number | null;
  label: string;
  summary: SnapshotSummary;
  size_bytes: number;
  created_at: string;
}

interface SnapshotArchiveCardProps {
  token?: string | null;
  scope: 'admin' | 'society';
  isPro?: boolean;
  onRestored?: () => void;
}

const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const formatSummary = (summary: SnapshotSummary | null | undefined, scope: 'admin' | 'society'): string => {
  if (!summary) return '';
  const parts: string[] = [];
  if (scope === 'admin' && typeof summary.societies === 'number') {
    parts.push(`${summary.societies} società`);
  }
  if (scope === 'admin' && typeof summary.users === 'number') {
    parts.push(`${summary.users} utenti`);
  }
  if (typeof summary.events === 'number') parts.push(`${summary.events} gare`);
  if (typeof summary.registrations === 'number') parts.push(`${summary.registrations} iscrizioni`);
  if (typeof summary.teams === 'number') parts.push(`${summary.teams} squadre`);
  if (typeof summary.competitions === 'number') parts.push(`${summary.competitions} risultati`);
  return parts.join(' · ');
};

export const SnapshotArchiveCard: React.FC<SnapshotArchiveCardProps> = ({
  token,
  scope,
  isPro = false,
  onRestored,
}) => {
  const { triggerToast, triggerConfirm } = useUI();
  const [snapshots, setSnapshots] = useState<SnapshotItem[]>([]);
  const [retentionLimit, setRetentionLimit] = useState<number>(scope === 'admin' ? 10 : 5);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [restoringId, setRestoringId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [labelInput, setLabelInput] = useState('');

  const isLocked = scope === 'society' && !isPro;

  const buildHeaders = useCallback(
    (includeJson = false): Record<string, string> => {
      const headers: Record<string, string> = {
        'X-Requested-With': 'fetch',
      };
      if (includeJson) headers['Content-Type'] = 'application/json';
      if (token && token !== 'session' && token !== 'null' && token !== 'undefined') {
        headers.Authorization = `Bearer ${token}`;
      }
      return headers;
    },
    [token]
  );

  const fetchSnapshots = useCallback(async () => {
    if (isLocked) return;
    setLoading(true);
    try {
      const res = await fetch('/api/snapshots', {
        credentials: 'same-origin',
        headers: buildHeaders(false),
        cache: 'no-store',
      });
      if (!res.ok) return;
      const json = await res.json();
      setSnapshots(Array.isArray(json.snapshots) ? json.snapshots : []);
      if (typeof json.retentionLimit === 'number') {
        setRetentionLimit(json.retentionLimit);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, [isLocked, buildHeaders]);

  useEffect(() => {
    void fetchSnapshots();
  }, [fetchSnapshots]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating || isLocked) return;
    setCreating(true);
    try {
      const res = await fetch('/api/snapshots', {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildHeaders(true),
        body: JSON.stringify({ label: labelInput.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        triggerToast(json?.error || 'Errore creazione snapshot', 'error');
        return;
      }
      setLabelInput('');
      triggerToast('Snapshot salvato nell’archivio!', 'success');
      await fetchSnapshots();
    } catch {
      triggerToast('Errore di rete durante la creazione dello snapshot', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleDownload = async (snap: SnapshotItem) => {
    try {
      const res = await fetch(`/api/snapshots/${snap.id}/download`, {
        credentials: 'same-origin',
        headers: buildHeaders(false),
      });
      if (!res.ok) {
        triggerToast('Errore download snapshot', 'error');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const dateStr = new Date(snap.created_at).toISOString().split('T')[0];
      a.download = `snapshot_${scope}_${snap.id}_${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      triggerToast('Errore durante il download dello snapshot', 'error');
    }
  };

  const executeRestore = async (snap: SnapshotItem) => {
    setRestoringId(snap.id);
    try {
      const res = await fetch(`/api/snapshots/${snap.id}/restore`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildHeaders(true),
      });
      const json = await res.json();
      if (!res.ok) {
        triggerToast(json?.error || 'Errore durante il ripristino', 'error');
        return;
      }
      triggerToast('Snapshot ripristinato! Creata anche una copia di sicurezza pre-ripristino.', 'success');
      await fetchSnapshots();
      onRestored?.();
    } catch {
      triggerToast('Errore di rete durante il ripristino', 'error');
    } finally {
      setRestoringId(null);
    }
  };

  const handleRestoreClick = (snap: SnapshotItem) => {
    const scopeText =
      scope === 'admin'
        ? 'I dati di sistema contenuti nello snapshot verranno ripristinati (senza sovrascrivere password e accessi).'
        : 'Verranno ripristinate solo le gare, iscrizioni, batterie, squadre e risultati della tua società.';
    triggerConfirm(
      'Ripristina Snapshot',
      `Vuoi ripristinare "${snap.label}"? ${scopeText} Prima del ripristino il sistema salverà automaticamente uno snapshot di sicurezza.`,
      () => {
        void executeRestore(snap);
      },
      'Ripristina ora',
      'primary'
    );
  };

  const executeDelete = async (snap: SnapshotItem) => {
    setDeletingId(snap.id);
    try {
      const res = await fetch(`/api/snapshots/${snap.id}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: buildHeaders(false),
      });
      if (!res.ok) {
        triggerToast('Errore eliminazione snapshot', 'error');
        return;
      }
      setSnapshots((prev) => prev.filter((s) => s.id !== snap.id));
      triggerToast('Snapshot eliminato', 'success');
    } catch {
      triggerToast('Errore di rete durante l’eliminazione', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteClick = (snap: SnapshotItem) => {
    triggerConfirm(
      'Elimina Snapshot',
      `Vuoi eliminare definitivamente lo snapshot "${snap.label}" dall’archivio?`,
      () => {
        void executeDelete(snap);
      },
      'Elimina',
      'danger'
    );
  };

  if (isLocked) {
    return (
      <section className="bg-[#ffffff] dark:bg-neutral-900 border border-amber-300/70 dark:border-amber-500/40 rounded-2xl p-4 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold text-neutral-900 dark:text-[#ffffff]">
                Archivio Snapshot Società
              </h3>
              <span className="px-2 py-0.5 rounded bg-amber-400/20 border border-amber-400/60 text-amber-800 dark:text-amber-300 text-[10px] font-black uppercase tracking-wider">
                PRO
              </span>
            </div>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
              Funzionalità riservata alle società con piano <strong>PRO</strong>: salva e ripristina punti di sicurezza compressi delle tue gare, iscrizioni, batterie, squadre e risultati direttamente in app.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-orange-600/15 text-[#c2410c] dark:text-[#fb923c] flex items-center justify-center shrink-0">
            <Archive className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-neutral-900 dark:text-[#ffffff]">
              {scope === 'admin' ? 'Archivio Snapshot Database' : 'Archivio Snapshot Società'}
            </h3>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
              {scope === 'admin'
                ? 'Salva e ripristina punti di sicurezza compressi (gzip, senza foto/loghi pesanti).'
                : 'Salva e ripristina al volo i dati della tua società (gare, iscrizioni, ODT, squadre e risultati).'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center">
          <span className="text-xs font-bold tabular-nums px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200">
            {snapshots.length} / {retentionLimit}
          </span>
          <button
            type="button"
            onClick={() => void fetchSnapshots()}
            disabled={loading}
            className="w-8 h-8 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 text-neutral-600 dark:text-neutral-300 hover:text-orange-600 flex items-center justify-center transition-colors disabled:opacity-50"
            title="Aggiorna elenco"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Create snapshot form */}
      <form onSubmit={handleCreate} className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="text"
          maxLength={120}
          value={labelInput}
          onChange={(e) => setLabelInput(e.target.value)}
          placeholder="Etichetta opzionale (es. Prima importazione categorie)"
          className="flex-1 px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-900 dark:text-[#ffffff] placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
        />
        <button
          type="submit"
          disabled={creating}
          className="px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-[#ffffff] text-xs font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap disabled:opacity-60 shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>{creating ? 'Salvataggio...' : 'Crea Snapshot'}</span>
        </button>
      </form>

      {/* Snapshot list */}
      {snapshots.length === 0 ? (
        <div className="rounded-xl border border-dashed border-neutral-200 dark:border-neutral-800 py-8 px-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
          {loading
            ? 'Caricamento archivio...'
            : 'Nessuno snapshot salvato. Creane uno prima di importazioni o modifiche importanti.'}
        </div>
      ) : (
        <div className="divide-y divide-neutral-200 dark:divide-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
          {snapshots.map((snap) => (
            <div
              key={snap.id}
              className="p-3.5 sm:p-4 bg-neutral-50/60 dark:bg-neutral-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-[#ffffff] break-words">
                    {snap.label}
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-200/70 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 tabular-nums shrink-0">
                    {formatBytes(snap.size_bytes)}
                  </span>
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                  <span>
                    {new Date(snap.created_at).toLocaleString('it-IT', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  {formatSummary(snap.summary, scope) && (
                    <>
                      <span>·</span>
                      <span>{formatSummary(snap.summary, scope)}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleRestoreClick(snap)}
                  disabled={restoringId === snap.id}
                  className="px-3 py-1.5 rounded-lg bg-orange-600/15 hover:bg-orange-600/25 border border-orange-500/30 text-[#c2410c] dark:text-[#fb923c] text-[11px] font-bold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  title="Ripristina snapshot"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${restoringId === snap.id ? 'animate-spin' : ''}`} />
                  <span>{restoringId === snap.id ? 'Ripristino...' : 'Ripristina'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownload(snap)}
                  className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#ffffff] dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 hover:text-orange-600 transition-colors"
                  title="Scarica JSON"
                  aria-label="Scarica JSON"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteClick(snap)}
                  disabled={deletingId === snap.id}
                  className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#ffffff] dark:bg-neutral-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors disabled:opacity-50"
                  title="Elimina snapshot"
                  aria-label="Elimina snapshot"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
        Vengono conservati automaticamente gli ultimi <strong>{retentionLimit}</strong> snapshot (i più vecchi vengono rimossi al salvataggio dei nuovi). Prima di ogni ripristino viene salvata automaticamente una copia di sicurezza dello stato attuale.
      </p>
    </section>
  );
};

export default SnapshotArchiveCard;
