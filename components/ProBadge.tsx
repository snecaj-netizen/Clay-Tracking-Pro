import React from 'react';

interface ProBadgeProps {
  size?: 'xs' | 'sm' | 'md';
  variant?: 'compact' | 'official';
  className?: string;
}

/**
 * High-contrast amber/gold crown badge used to identify Official PRO clubs
 * across directory cards, detail modals, live results portal, and society console.
 */
const ProBadge: React.FC<ProBadgeProps> = ({
  size = 'sm',
  variant = 'compact',
  className = '',
}) => {
  const sizeClasses =
    size === 'xs'
      ? 'px-1.5 py-0.5 text-[9px] gap-1 rounded-md'
      : size === 'md'
        ? 'px-3 py-1 text-[11px] gap-1.5 rounded-lg'
        : 'px-2 py-0.5 text-[10px] gap-1 rounded-md';

  const iconSize = size === 'xs' ? 'text-[8px]' : size === 'md' ? 'text-[10px]' : 'text-[9px]';

  return (
    <span
      className={`inline-flex items-center font-black uppercase tracking-wider shrink-0 bg-gradient-to-r from-amber-500 to-orange-600 text-[#ffffff] border border-amber-300/60 shadow-sm shadow-amber-500/20 ${sizeClasses} ${className}`}
      title="Società Ufficiale PRO"
    >
      <i className={`fas fa-crown ${iconSize} text-[#fff7d6]`} aria-hidden="true"></i>
      <span>{variant === 'official' ? 'Società Ufficiale PRO' : 'PRO'}</span>
    </span>
  );
};

export const isSafeHttpUrl = (value?: string | null): boolean => {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

export default ProBadge;
