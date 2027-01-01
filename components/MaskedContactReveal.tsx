import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, EyeOff, Lock, Copy, Check, Mail, Phone, ShieldAlert, Loader2, X } from 'lucide-react';
import { isFitavPlaceholderEmail, isMaskedValue } from '../lib/privacyMask';
import { handleBackdropMouseDown, handleBackdropClick } from '../lib/modalBackdrop';

export type ContactRevealField = 'email' | 'pending_claim_email' | 'phone';

interface ConfirmContactRevealModalProps {
  isOpen: boolean;
  field: ContactRevealField;
  targetName?: string;
  loading?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

const FIELD_META: Record<ContactRevealField, { label: string; title: string; note: string }> = {
  email: {
    label: 'Email',
    title: 'Conferma visualizzazione email',
    note: 'Per tutela della privacy, l\'accesso all\'indirizzo email completo viene registrato e il dato verrà nascosto automaticamente dopo 30 secondi.',
  },
  pending_claim_email: {
    label: 'Email richiesta attivazione',
    title: 'Conferma visualizzazione email richiesta',
    note: 'Per tutela della privacy, l\'accesso all\'email di richiesta attivazione viene registrato e il dato verrà nascosto automaticamente dopo 30 secondi.',
  },
  phone: {
    label: 'Telefono',
    title: 'Conferma visualizzazione telefono',
    note: 'Per tutela della privacy, l\'accesso al numero di telefono completo viene registrato e il dato verrà nascosto automaticamente dopo 30 secondi.',
  },
};

export const ConfirmContactRevealModal: React.FC<ConfirmContactRevealModalProps> = ({
  isOpen,
  field,
  targetName,
  loading = false,
  error = null,
  onConfirm,
  onCancel,
}) => {
  if (!isOpen) return null;
  const meta = FIELD_META[field];

  return createPortal(
    <div
      className="fixed inset-0 z-[10060] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150"
      onMouseDown={(e) => {
        e.stopPropagation();
        handleBackdropMouseDown(e);
      }}
      onClick={(e) => {
        e.stopPropagation();
        handleBackdropClick(e, () => {
          if (!loading) onCancel();
        });
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-[#ffffff] dark:bg-neutral-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black uppercase tracking-wide text-neutral-900 dark:text-[#ffffff] leading-tight">
                {meta.title}
              </h3>
              {targetName && (
                <p className="text-xs font-semibold text-neutral-600 dark:text-neutral-400 truncate mt-0.5">
                  {targetName}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="w-8 h-8 rounded-lg text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-[#ffffff] hover:bg-neutral-200/70 dark:hover:bg-neutral-800 flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer"
            aria-label="Chiudi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-3">
          <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed">
            Stai per visualizzare in chiaro il dato <strong className="text-neutral-900 dark:text-[#ffffff]">{meta.label}</strong>
            {targetName ? (
              <>
                {' '}di <strong className="text-neutral-900 dark:text-[#ffffff]">{targetName}</strong>
              </>
            ) : null}
            .
          </p>
          <div className="flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
            <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{meta.note}</span>
          </div>
          {error && (
            <div className="rounded-xl px-3.5 py-2.5 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-xs font-semibold text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/40">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wide border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors disabled:opacity-50 cursor-pointer"
          >
            Annulla
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wide bg-orange-600 hover:bg-orange-500 text-[#ffffff] shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Verifica...</span>
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5" />
                <span>Mostra {meta.label}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

interface MaskedContactRevealProps {
  value?: string | null;
  field: ContactRevealField;
  targetUserId: number;
  targetName?: string;
  eventId?: string;
  registrationId?: number;
  canReveal: boolean;
  token?: string | null;
  compact?: boolean;
  showIcon?: boolean;
  allowLinkWhenRevealed?: boolean;
  onRevealed?: (revealedValue: string) => void;
  className?: string;
}

const AUTO_HIDE_SECONDS = 30;

export const MaskedContactReveal: React.FC<MaskedContactRevealProps> = ({
  value,
  field,
  targetUserId,
  targetName,
  eventId,
  registrationId,
  canReveal,
  token,
  compact = false,
  showIcon = false,
  allowLinkWhenRevealed = true,
  onRevealed,
  className = '',
}) => {
  const [revealedValue, setRevealedValue] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const hideValue = useCallback(() => {
    clearTimer();
    setRevealedValue(null);
    setSecondsLeft(0);
  }, [clearTimer]);

  // Reset revealed state if target changes
  useEffect(() => {
    hideValue();
  }, [targetUserId, field, registrationId, hideValue]);

  useEffect(() => {
    return () => {
      clearTimer();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, [clearTimer]);

  const rawValue = String(value || '').trim();
  const isPlaceholder = (field === 'email' || field === 'pending_claim_email') && isFitavPlaceholderEmail(rawValue);

  if (!rawValue) return null;

  const isCurrentlyRevealed = revealedValue !== null;
  const displayValue = isCurrentlyRevealed ? revealedValue : rawValue;
  const isMasked = !isCurrentlyRevealed && isMaskedValue(rawValue);

  const handleConfirmReveal = async () => {
    setLoading(true);
    setError(null);
    try {
      const authToken = token || (typeof window !== 'undefined' ? window.localStorage?.getItem('token') : null);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'fetch',
      };
      if (authToken) {
        headers['Authorization'] = `Bearer ${authToken}`;
      }
      const res = await fetch('/api/privacy/reveal-contact', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          targetUserId,
          field,
          eventId: eventId || undefined,
          registrationId: registrationId || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Impossibile visualizzare il dato.');
      }
      const nextVal = String(data?.value || '').trim();
      setRevealedValue(nextVal);
      setSecondsLeft(AUTO_HIDE_SECONDS);
      setConfirmOpen(false);
      onRevealed?.(nextVal);

      clearTimer();
      timerRef.current = window.setInterval(() => {
        setSecondsLeft((prev) => {
          if (prev <= 1) {
            clearTimer();
            setRevealedValue(null);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (err: any) {
      setError(err?.message || 'Errore durante la verifica.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!revealedValue) return;
    navigator.clipboard?.writeText(revealedValue).then(() => {
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1500);
    }).catch(() => {});
  };

  const IconComponent = field === 'phone' ? Phone : Mail;

  if (isPlaceholder) {
    return (
      <span className={`inline-flex items-center gap-1.5 italic text-neutral-500 dark:text-neutral-500 ${compact ? 'text-[10px]' : 'text-xs'} ${className}`}>
        {showIcon && <IconComponent className="w-3 h-3 shrink-0" />}
        <span>Email da attivare</span>
      </span>
    );
  }

  return (
    <>
      <span
        className={`inline-flex items-center gap-1.5 min-w-0 max-w-full ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        {showIcon && <IconComponent className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0 text-neutral-500 dark:text-neutral-400`} />}

        {isCurrentlyRevealed && allowLinkWhenRevealed ? (
          <a
            href={field === 'phone' ? `tel:${displayValue}` : `mailto:${displayValue}`}
            className={`font-semibold underline decoration-dotted underline-offset-2 text-orange-600 dark:text-orange-400 hover:text-orange-500 truncate ${compact ? 'text-[10px]' : 'text-sm'}`}
          >
            {displayValue}
          </a>
        ) : (
          <span
            className={`${isMasked ? 'font-mono tracking-tight' : 'font-semibold'} truncate ${compact ? 'text-[10px]' : 'text-sm'}`}
          >
            {displayValue}
          </span>
        )}

        {isMasked && canReveal && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setError(null);
              setConfirmOpen(true);
            }}
            className={`inline-flex items-center gap-1 rounded-md border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800/80 text-neutral-600 dark:text-neutral-300 hover:text-orange-600 dark:hover:text-orange-400 hover:border-orange-400/50 transition-colors shrink-0 cursor-pointer ${
              compact ? 'px-1.5 py-0.5 text-[9px] font-bold' : 'px-2 py-0.5 text-[10px] font-bold uppercase'
            }`}
            title={`Mostra ${FIELD_META[field].label.toLowerCase()}`}
          >
            <Eye className={compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
            {!compact && <span>Mostra</span>}
          </button>
        )}

        {isCurrentlyRevealed && (
          <>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center justify-center rounded-md p-1 text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-[#ffffff] hover:bg-neutral-200/70 dark:hover:bg-neutral-800 transition-colors shrink-0 cursor-pointer"
              title="Copia"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                hideValue();
              }}
              className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[9px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 transition-colors shrink-0 cursor-pointer"
              title="Nascondi subito"
            >
              <EyeOff className="w-2.5 h-2.5" />
              <span>{secondsLeft}s</span>
            </button>
          </>
        )}
      </span>

      <ConfirmContactRevealModal
        isOpen={confirmOpen}
        field={field}
        targetName={targetName}
        loading={loading}
        error={error}
        onConfirm={handleConfirmReveal}
        onCancel={() => {
          if (!loading) setConfirmOpen(false);
        }}
      />
    </>
  );
};

export default MaskedContactReveal;
