import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

export function canViewEventCode(ev: any, user: any): boolean {
  if (!ev || !ev.event_code || !user) return false;
  if (user.role === 'admin' || user.is_super_admin) return true;
  if (user.role === 'society') {
    const userSoc = String(user.society || '').trim().toLowerCase();
    const evLoc = String(ev.location || '').trim().toLowerCase();
    if (userSoc && evLoc && evLoc === userSoc) return true;
    if (ev.created_by != null && Number(ev.created_by) === Number(user.id)) return true;
  }
  return false;
}

interface EventCodeBadgeProps {
  event: any;
  user: any;
  className?: string;
}

export const EventCodeBadge: React.FC<EventCodeBadgeProps> = ({
  event,
  user,
  className = '',
}) => {
  const [copied, setCopied] = useState(false);

  if (!canViewEventCode(event, user)) return null;
  const code = String(event.event_code).trim();

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? 'Codice copiato' : `Copia codice gara ${code}`}
      aria-label={`Copia codice gara ${code}`}
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-neutral-100/90 dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700/80 text-[9px] font-mono font-semibold text-neutral-600 dark:text-neutral-400 hover:text-orange-600 dark:hover:text-orange-400 hover:border-orange-500/40 transition-colors shrink-0 leading-none select-all ${className}`}
    >
      <span>{code}</span>
      {copied ? (
        <Check className="w-2.5 h-2.5 text-emerald-500 shrink-0" />
      ) : (
        <Copy className="w-2.5 h-2.5 opacity-60 shrink-0" />
      )}
    </button>
  );
};

export default EventCodeBadge;
