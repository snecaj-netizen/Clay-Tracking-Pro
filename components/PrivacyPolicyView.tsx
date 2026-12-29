import React from 'react';
import ReactMarkdown from 'react-markdown';
import { PrivacyPolicyData, normalizePrivacyPolicy } from '../lib/privacyPolicy';
import { normalizeTermsOfService } from '../lib/termsOfService';
import { useLanguage } from '../contexts/LanguageContext';

interface PrivacyPolicyViewProps {
  policy?: Partial<PrivacyPolicyData> | null;
  docKind?: 'privacy' | 'terms';
  theme?: 'dark' | 'light';
  isPreview?: boolean;
  isReleaseEnabled?: boolean;
  embedded?: boolean;
  onBack?: () => void;
  backLabel?: string;
  language?: 'it' | 'en';
}

const getSafeHref = (href?: string): string | undefined => {
  if (!href) return undefined;
  const trimmed = href.trim();
  if (/^(https?:\/\/|mailto:)/i.test(trimmed)) return trimmed;
  return undefined;
};

export const PrivacyPolicyView: React.FC<PrivacyPolicyViewProps> = ({
  policy,
  docKind = 'privacy',
  theme = 'light',
  isPreview = false,
  isReleaseEnabled = false,
  embedded = false,
  onBack,
  backLabel,
  language: languageProp,
}) => {
  const { language: contextLanguage } = useLanguage();
  const activeLanguage: 'it' | 'en' = languageProp ?? (contextLanguage === 'en' ? 'en' : 'it');
  const isEn = activeLanguage === 'en';
  const resolvedBackLabel = backLabel ?? (isEn ? 'Go back' : 'Torna indietro');
  const isTerms = docKind === 'terms';
  const data = isTerms
    ? normalizeTermsOfService(policy, activeLanguage)
    : normalizePrivacyPolicy(policy, activeLanguage);
  const routePath = isTerms ? '/termini' : '/privacy';
  const isLight = theme === 'light';

  const bgPage = isLight ? 'bg-neutral-50 text-neutral-900' : 'bg-neutral-950 text-neutral-100';
  const surface = isLight
    ? 'bg-[#ffffff] border-neutral-200'
    : 'bg-neutral-900 border-neutral-800';
  const subtleCard = isLight
    ? 'bg-neutral-100/80 border-neutral-200'
    : 'bg-neutral-950/70 border-neutral-800';
  const textPrimary = isLight ? 'text-neutral-900' : 'text-[#ffffff]';
  const textSecondary = isLight ? 'text-neutral-700' : 'text-neutral-300';
  const textMuted = isLight ? 'text-neutral-500' : 'text-neutral-400';
  const accentText = isLight ? 'text-[#c2410c]' : 'text-[#fb923c]';
  const divider = isLight ? 'border-neutral-200' : 'border-neutral-800';

  const body = (
    <div className={`${embedded ? '' : 'max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10'} space-y-6`}>
      {isPreview && (
        <div
          className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
            isReleaseEnabled
              ? isLight
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-emerald-950/50 border-emerald-800/60 text-emerald-200'
              : isLight
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-amber-950/40 border-amber-800/60 text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2.5 font-semibold">
            <i className={`fas ${isReleaseEnabled ? 'fa-globe' : 'fa-eye-slash'}`}></i>
            <span>
              {isReleaseEnabled
                ? isEn
                  ? `Admin Preview · Public status: LIVE (visible to visitors at ${routePath})`
                  : `Anteprima Admin · Stato pubblico: ATTIVA (visibile ai visitatori su ${routePath})`
                : isEn
                  ? 'Admin Preview · Public status: DRAFT (Admin only, hidden from other users)'
                  : 'Anteprima riservata Admin · Stato pubblico: BOZZA (Solo Admin, non visibile agli altri utenti)'}
            </span>
          </div>
          {!isReleaseEnabled && (
            <span className="text-[11px] opacity-80">
              {isEn
                ? 'Enable it from Section Releases when ready'
                : 'Attivala da Rilascio Sezioni quando sei pronto'}
            </span>
          )}
        </div>
      )}

      <article className={`${surface} border rounded-3xl p-6 sm:p-10 shadow-sm space-y-8`}>
        {/* Document Header */}
        <header className={`space-y-4 pb-6 border-b ${divider}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <img src="/icon.svg" alt="Clay Performance" className="w-9 h-9 rounded-xl shrink-0" />
              <div className="text-sm font-black tracking-tight">
                <span className={textPrimary}>Clay </span>
                <span className={accentText}>Performance</span>
              </div>
            </div>
            <div className={`text-xs font-semibold ${textMuted} tabular-nums`}>
              {isEn ? 'Last updated:' : 'Ultimo aggiornamento:'} <span className={textPrimary}>{data.lastUpdated}</span>
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <h1 className={`text-2xl sm:text-3xl font-black tracking-tight ${textPrimary}`}>
              {data.title}
            </h1>
            {data.subtitle && (
              <p className={`text-sm sm:text-base leading-relaxed ${textMuted}`}>
                {data.subtitle}
              </p>
            )}
          </div>

          {/* Controller Summary Grid */}
          <div className={`${subtleCard} border rounded-2xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-4`}>
            <div className="min-w-0">
              <div className={`text-[10px] font-bold uppercase tracking-wider ${textMuted}`}>
                {isTerms
                  ? isEn
                    ? 'Operator / Controller'
                    : 'Gestore / Titolare'
                  : isEn
                    ? 'Data Controller'
                    : 'Titolare del trattamento'}
              </div>
              <div className={`text-sm font-bold mt-0.5 break-words ${textPrimary}`}>
                {data.controllerName}
              </div>
              {data.controllerType && (
                <div className={`text-xs mt-0.5 ${textMuted}`}>{data.controllerType}</div>
              )}
            </div>
            <div className="min-w-0">
              <div className={`text-[10px] font-bold uppercase tracking-wider ${textMuted}`}>
                {isTerms
                  ? isEn
                    ? 'Contact'
                    : 'Contatto'
                  : isEn
                    ? 'Privacy Contact'
                    : 'Contatto Privacy'}
              </div>
              <a
                href={`mailto:${data.controllerEmail}`}
                className={`text-sm font-bold mt-0.5 inline-block break-all hover:underline ${accentText}`}
              >
                {data.controllerEmail}
              </a>
            </div>
            {data.controllerAddress.trim() && (
              <div className="min-w-0 sm:col-span-2 lg:col-span-1">
                <div className={`text-[10px] font-bold uppercase tracking-wider ${textMuted}`}>
                  {isEn ? 'Address' : 'Sede / Indirizzo'}
                </div>
                <div className={`text-sm font-semibold mt-0.5 break-words ${textPrimary}`}>
                  {data.controllerAddress}
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Safe Markdown Content */}
        <div className="space-y-4">
          <ReactMarkdown
            components={{
              h1: ({ children }) => (
                <h2 className={`text-xl font-black tracking-tight pt-4 ${textPrimary}`}>{children}</h2>
              ),
              h2: ({ children }) => (
                <h2 className={`text-lg sm:text-xl font-black tracking-tight pt-3 ${textPrimary}`}>{children}</h2>
              ),
              h3: ({ children }) => (
                <h3 className={`text-base font-bold pt-2 ${textPrimary}`}>{children}</h3>
              ),
              p: ({ children }) => (
                <p className={`text-sm leading-7 ${textSecondary}`}>{children}</p>
              ),
              ul: ({ children }) => (
                <ul className={`list-disc pl-5 space-y-2 text-sm leading-7 ${textSecondary}`}>{children}</ul>
              ),
              ol: ({ children }) => (
                <ol className={`list-decimal pl-5 space-y-2 text-sm leading-7 ${textSecondary}`}>{children}</ol>
              ),
              li: ({ children }) => <li className="pl-1">{children}</li>,
              strong: ({ children }) => (
                <strong className={`font-bold ${textPrimary}`}>{children}</strong>
              ),
              em: ({ children }) => <em className="italic">{children}</em>,
              code: ({ children }) => (
                <code
                  className={`px-1.5 py-0.5 rounded text-xs font-mono ${
                    isLight ? 'bg-neutral-100 text-neutral-800' : 'bg-neutral-800 text-neutral-200'
                  }`}
                >
                  {children}
                </code>
              ),
              hr: () => <hr className={`my-6 border-t ${divider}`} />,
              a: ({ href, children }) => {
                const safeHref = getSafeHref(href);
                if (!safeHref) return <span>{children}</span>;
                const isExternal = /^https?:\/\//i.test(safeHref);
                return (
                  <a
                    href={safeHref}
                    target={isExternal ? '_blank' : undefined}
                    rel={isExternal ? 'noopener noreferrer' : undefined}
                    className={`font-semibold underline underline-offset-2 ${accentText}`}
                  >
                    {children}
                  </a>
                );
              },
            }}
          >
            {data.markdownContent}
          </ReactMarkdown>
        </div>

        <footer className={`pt-6 border-t ${divider} flex flex-wrap items-center justify-between gap-3 text-xs ${textMuted}`}>
          <span>
            © {new Date().getFullYear()} Clay Performance · {isEn ? 'Independent platform' : 'Piattaforma indipendente'}
          </span>
          <span>www.clayperformance.it</span>
        </footer>
      </article>
    </div>
  );

  if (embedded) {
    return (
      <div className={`${bgPage} rounded-2xl p-4 sm:p-6 border ${divider} transition-colors`}>
        {body}
      </div>
    );
  }

  return (
    <div className={`min-h-screen ${bgPage} flex flex-col`}>
      {onBack && (
        <header className={`sticky top-0 z-30 border-b ${divider} ${isLight ? 'bg-[#ffffff]/90' : 'bg-neutral-950/90'} backdrop-blur-md`}>
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onBack}
              className={`inline-flex items-center gap-2 text-xs font-bold px-3 py-1.5 rounded-xl border transition-colors ${
                isLight
                  ? 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:bg-neutral-100'
                  : 'border-neutral-800 bg-neutral-900 text-neutral-200 hover:bg-neutral-800'
              }`}
            >
              <i className="fas fa-arrow-left text-[11px]"></i>
              <span>{resolvedBackLabel}</span>
            </button>
            <div className="flex items-center gap-2">
              <img src="/icon.svg" alt="Clay Performance" className="w-6 h-6 rounded-md" />
              <span className={`text-xs font-extrabold ${textPrimary}`}>Clay Performance</span>
            </div>
          </div>
        </header>
      )}
      <main className="flex-1">{body}</main>
    </div>
  );
};

export default PrivacyPolicyView;
