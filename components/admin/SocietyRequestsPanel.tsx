import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useUI } from '../../contexts/UIContext';
import { useAdmin } from '../../contexts/AdminContext';

interface SocietyAccessRequest {
  id: number;
  society_name: string;
  society_code?: string | null;
  contact_name: string;
  contact_email: string;
  contact_phone?: string | null;
  requested_plan: 'base' | 'pro';
  notes?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  admin_notes?: string | null;
  created_at: string;
  reviewed_at?: string | null;
  reviewer_name?: string | null;
  reviewer_surname?: string | null;
}

interface SocietyRequestsPanelProps {
  token: string;
  onSettingsUpdate?: () => void;
}

export const SocietyRequestsPanel: React.FC<SocietyRequestsPanelProps> = ({ token, onSettingsUpdate }) => {
  const { triggerToast } = useUI();
  const { fetchSocieties } = useAdmin();
  const [requests, setRequests] = useState<SocietyAccessRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [planChoices, setPlanChoices] = useState<Record<number, 'base' | 'pro'>>({});

  const loadRequests = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/society-requests', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Errore caricamento richieste');
      const data = await res.json();
      setRequests(Array.isArray(data) ? data : []);
    } catch (err: any) {
      triggerToast(err?.message || 'Errore caricamento richieste società', 'error');
    } finally {
      setLoading(false);
    }
  }, [token, triggerToast]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const handleUpdateStatus = async (id: number, status: 'approved' | 'rejected' | 'pending', chosenPlan?: 'base' | 'pro') => {
    setUpdatingId(id);
    try {
      const res = await fetch(`/api/admin/society-requests/${id}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          status,
          ...(status === 'approved' ? { plan: chosenPlan, apply_plan: true } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Errore aggiornamento stato');
      setRequests((prev) =>
        prev.map((req) => (req.id === id ? { ...req, status: data.request?.status || status } : req))
      );
      if (status === 'approved' && data.planApplied) {
        await fetchSocieties();
        onSettingsUpdate?.();
        const appliedLabel = String(data.matchedSociety?.plan || chosenPlan || 'base').toUpperCase();
        triggerToast(
          `Richiesta approvata e piano ${appliedLabel} applicato automaticamente a ${data.matchedSociety?.name || 'società'}.`,
          'success'
        );
      } else {
        triggerToast(
          status === 'approved'
            ? 'Richiesta approvata. Crea o verifica la società in elenco per applicare automaticamente il piano.'
            : status === 'rejected'
              ? 'Richiesta rifiutata.'
              : 'Richiesta rimessa in attesa.',
          'success'
        );
      }
    } catch (err: any) {
      triggerToast(err?.message || 'Errore aggiornamento stato', 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === 'pending').length,
    [requests]
  );

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return requests;
    return requests.filter((r) => r.status === statusFilter);
  }, [requests, statusFilter]);

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  if (!loading && requests.length === 0) {
    return null;
  }

  return (
    <div className="bg-[#ffffff] dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden mb-6">
      <div className="p-4 sm:px-6 border-b border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-neutral-900 dark:text-[#ffffff] flex items-center gap-2">
            <i className="fas fa-shield-halved text-orange-600 dark:text-orange-500"></i>
            <span>Richieste Accesso Società</span>
            {pendingCount > 0 && (
              <span className="text-xs font-bold text-orange-600 dark:text-orange-400 tabular-nums">
                ({pendingCount} in attesa)
              </span>
            )}
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            Scegli Base o Pro prima di approvare: il piano e le relative funzioni verranno applicati automaticamente alla società.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-x-auto no-scrollbar shrink-0">
          {(
            [
              { id: 'pending', label: 'In attesa' },
              { id: 'approved', label: 'Approvate' },
              { id: 'rejected', label: 'Rifiutate' },
              { id: 'all', label: 'Tutte' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-2.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                statusFilter === tab.id
                  ? 'bg-orange-600 text-[#ffffff]'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
          <i className="fas fa-spinner fa-spin mr-2"></i>Caricamento richieste...
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
          Nessuna richiesta in questa categoria.
        </div>
      ) : (
        <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {filtered.map((req) => (
            <div
              key={req.id}
              className="p-4 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-neutral-900 dark:text-[#ffffff]">{req.society_name}</span>
                  {req.society_code && (
                    <span className="text-xs font-mono text-neutral-500 dark:text-neutral-400">{req.society_code}</span>
                  )}
                  <span className="text-xs font-semibold text-orange-600 dark:text-orange-400 uppercase">
                    · {req.requested_plan === 'pro' ? 'Pro' : 'Base'}
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      req.status === 'approved'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : req.status === 'rejected'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    · {req.status === 'approved' ? 'Approvata' : req.status === 'rejected' ? 'Rifiutata' : 'In attesa'}
                  </span>
                </div>
                <div className="text-xs text-neutral-700 dark:text-neutral-300 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>{req.contact_name}</span>
                  <span className="text-neutral-300 dark:text-neutral-600">·</span>
                  <span className="text-neutral-500 dark:text-neutral-400">{req.contact_email}</span>
                  {req.contact_phone && (
                    <>
                      <span className="text-neutral-300 dark:text-neutral-600">·</span>
                      <span className="text-neutral-500 dark:text-neutral-400">{req.contact_phone}</span>
                    </>
                  )}
                  <span className="text-neutral-300 dark:text-neutral-600">·</span>
                  <span className="text-neutral-500 tabular-nums">{formatDate(req.created_at)}</span>
                </div>
                {req.notes && (
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 italic">{req.notes}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {req.status !== 'approved' && (
                  <>
                    <div className="grid grid-cols-2 p-0.5 rounded-lg bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800">
                      <button
                        type="button"
                        disabled={updatingId === req.id}
                        onClick={() => setPlanChoices((prev) => ({ ...prev, [req.id]: 'base' }))}
                        className={`px-2.5 py-1.5 rounded-md text-[10px] font-black uppercase transition-colors ${
                          (planChoices[req.id] ?? req.requested_plan) === 'base'
                            ? 'bg-neutral-800 dark:bg-neutral-700 text-[#ffffff]'
                            : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                        }`}
                      >
                        Base
                      </button>
                      <button
                        type="button"
                        disabled={updatingId === req.id}
                        onClick={() => setPlanChoices((prev) => ({ ...prev, [req.id]: 'pro' }))}
                        className={`px-2.5 py-1.5 rounded-md text-[10px] font-black uppercase transition-colors ${
                          (planChoices[req.id] ?? req.requested_plan) === 'pro'
                            ? 'bg-orange-600 text-[#ffffff]'
                            : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                        }`}
                      >
                        Pro
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={updatingId === req.id}
                      onClick={() => handleUpdateStatus(req.id, 'approved', planChoices[req.id] ?? req.requested_plan)}
                      className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[#ffffff] text-xs font-bold whitespace-nowrap disabled:opacity-50"
                    >
                      Approva {(planChoices[req.id] ?? req.requested_plan).toUpperCase()}
                    </button>
                  </>
                )}
                {req.status !== 'rejected' && (
                  <button
                    type="button"
                    disabled={updatingId === req.id}
                    onClick={() => handleUpdateStatus(req.id, 'rejected')}
                    className="px-3.5 py-2 rounded-lg bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-700 hover:border-red-500/60 text-neutral-700 dark:text-neutral-300 hover:text-red-600 dark:hover:text-red-300 text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                  >
                    Rifiuta
                  </button>
                )}
                {req.status !== 'pending' && (
                  <button
                    type="button"
                    disabled={updatingId === req.id}
                    onClick={() => handleUpdateStatus(req.id, 'pending')}
                    className="px-3 py-2 rounded-lg bg-neutral-100 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff] text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                  >
                    Ripristina
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default SocietyRequestsPanel;
