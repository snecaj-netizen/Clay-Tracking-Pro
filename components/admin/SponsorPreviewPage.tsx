import React, { useMemo, useState } from 'react';
import ProBadge from '../ProBadge';

interface SponsorPreviewPageProps {
  societies: any[];
  events?: any[];
}

interface DemoSponsor {
  id: string;
  tier: 'main' | 'partner';
  name: string;
  subtitle: string;
  url: string;
  logoUrl?: string | null;
  accentBg: string;
  accentText: string;
  initials: string;
  enabledForEvent: boolean;
}

const DEFAULT_DEMO_SPONSORS: DemoSponsor[] = [
  {
    id: 's1',
    tier: 'main',
    name: "Armeria Val d'Oro",
    subtitle: 'Main Sponsor',
    url: 'https://www.esempio-armeria.it',
    logoUrl: null,
    accentBg: 'bg-amber-500/15 border-amber-500/40',
    accentText: 'text-amber-700 dark:text-amber-400',
    initials: 'AV',
    enabledForEvent: true,
  },
  {
    id: 's2',
    tier: 'partner',
    name: 'Cartucce Volo Blu',
    subtitle: 'Partner Tecnico',
    url: 'https://www.esempio-cartucce.it',
    logoUrl: null,
    accentBg: 'bg-sky-500/15 border-sky-500/35',
    accentText: 'text-sky-700 dark:text-sky-400',
    initials: 'VB',
    enabledForEvent: true,
  },
  {
    id: 's3',
    tier: 'partner',
    name: 'Ottiche Monte Verde',
    subtitle: 'Official Partner',
    url: 'https://www.esempio-ottiche.it',
    logoUrl: null,
    accentBg: 'bg-emerald-500/15 border-emerald-500/35',
    accentText: 'text-emerald-700 dark:text-emerald-400',
    initials: 'MV',
    enabledForEvent: false,
  },
];

type PreviewPlacement = 'all' | 'results' | 'club' | 'flyer' | 'scoresheet';

const SponsorMark: React.FC<{
  sponsor: DemoSponsor;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  grayscale?: boolean;
}> = ({ sponsor, size = 'md', grayscale = false }) => {
  const dims =
    size === 'xs'
      ? 'h-7 w-12 text-[10px] rounded-md'
      : size === 'sm'
        ? 'h-9 w-14 text-[11px] rounded-lg'
        : size === 'lg'
          ? 'h-12 w-20 text-sm rounded-xl'
          : 'h-10 w-16 text-xs rounded-xl';

  if (sponsor.logoUrl) {
    return (
      <div
        className={`${dims} bg-[#ffffff] border border-neutral-200 p-1 flex items-center justify-center shrink-0 overflow-hidden ${
          grayscale ? 'grayscale contrast-125' : ''
        }`}
      >
        <img
          src={sponsor.logoUrl}
          alt={sponsor.name}
          className="max-h-full max-w-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`${dims} border flex items-center justify-center font-black tracking-tight shrink-0 ${
        grayscale
          ? 'bg-neutral-100 border-neutral-400 text-neutral-800'
          : `${sponsor.accentBg} ${sponsor.accentText}`
      }`}
    >
      {sponsor.initials}
    </div>
  );
};

const FakeQrSvg: React.FC = () => (
  <svg
    viewBox="0 0 21 21"
    className="w-36 h-36 text-neutral-900"
    fill="currentColor"
    aria-label="Codice QR dimostrativo"
  >
    {/* Top-left finder */}
    <path d="M0 0h7v7H0V0zm1 1v5h5V1H1zm1 1h3v3H2V2z" />
    {/* Top-right finder */}
    <path d="M14 0h7v7h-7V0zm1 1v5h5V1h-5zm1 1h3v3h-3V2z" />
    {/* Bottom-left finder */}
    <path d="M0 14h7v7H0v-7zm1 1v5h5v-5H1zm1 1h3v3H2v-3z" />
    {/* Timing & decorative matrix */}
    <path d="M8 1h1v1H8zm2 0h2v1h-2zm-2 2h1v2H8zm2 1h1v1h-1zm2-1h1v3h-1zm-4 3h2v1H8zm3 0h1v1h-1zM1 8h1v1H1zm2 0h2v1H3zm3 0h2v1H6zm3 0h1v1H9zm2 0h2v1h-2zm3 0h1v1h-1zm2 0h2v1h-2zm3 0h1v1h-1zM0 10h2v1H0zm3 0h1v1H3zm2 0h3v1H5zm4 0h2v1H9zm3 0h1v1h-1zm2 0h2v1h-2zm4 0h3v1h-3zM2 12h1v1H2zm2 0h2v1H4zm3 0h2v1H7zm3 0h1v1h-1zm2 0h3v1h-3zm4 0h1v1h-1zm2 0h2v1h-2zM8 14h2v1H8zm3 0h1v2h-1zm2 0h2v1h-2zm3 0h2v2h-2zm3 0h1v1h-1zM8 16h1v2H8zm2 1h2v1h-2zm3-1h1v2h-1zm2 1h2v1h-2zm3-1h2v2h-2zM8 19h2v2H8zm3 0h3v1h-3zm4 0h1v2h-1zm2 0h3v1h-3z" />
  </svg>
);

const SponsorPreviewPage: React.FC<SponsorPreviewPageProps> = ({ societies = [], events = [] }) => {
  const usableSocieties = useMemo(() => {
    return (Array.isArray(societies) ? societies : [])
      .filter((s) => String(s?.name || '').trim())
      .sort((a, b) => String(a.name).localeCompare(String(b.name), 'it'));
  }, [societies]);

  const [selectedSocietyId, setSelectedSocietyId] = useState<string>(() => {
    const withSponsor = usableSocieties.find((s) => s?.sponsor_name || s?.sponsor_logo);
    if (withSponsor) return String(withSponsor.id ?? withSponsor.name);
    const proClub = usableSocieties.find((s) => String(s?.plan || '').toLowerCase() === 'pro');
    if (proClub) return String(proClub.id ?? proClub.name);
    return usableSocieties[0] ? String(usableSocieties[0].id ?? usableSocieties[0].name) : 'demo';
  });

  const [sponsorCount, setSponsorCount] = useState<1 | 2 | 3>(3);
  const [scopeMode, setScopeMode] = useState<'society' | 'event'>('society');
  const [placement, setPlacement] = useState<PreviewPlacement>('all');
  const [customNames, setCustomNames] = useState<Record<string, string>>({});
  const [eventToggles, setEventToggles] = useState<Record<string, boolean>>({
    s1: true,
    s2: true,
    s3: false,
  });

  const selectedSociety = useMemo(() => {
    if (selectedSocietyId === 'demo' || usableSocieties.length === 0) {
      return {
        id: 'demo',
        name: 'TAV Esempio Italiano',
        code: 'IT000',
        city: 'Brescia',
        region: 'Lombardia',
        disciplines: 'FO, SK, FU',
        logo: null,
        sponsor_name: null,
        sponsor_logo: null,
        sponsor_url: null,
        plan: 'pro',
      };
    }
    return (
      usableSocieties.find((s) => String(s.id ?? s.name) === selectedSocietyId) || usableSocieties[0]
    );
  }, [selectedSocietyId, usableSocieties]);

  const sampleEventName = useMemo(() => {
    const socName = String(selectedSociety?.name || '').trim().toLowerCase();
    const matched = (Array.isArray(events) ? events : []).find(
      (ev) => String(ev?.location || '').trim().toLowerCase() === socName
    );
    return matched?.name || `Gran Premio Primavera — ${selectedSociety?.name || 'TAV Esempio'}`;
  }, [events, selectedSociety]);

  const allSlots: DemoSponsor[] = useMemo(() => {
    return DEFAULT_DEMO_SPONSORS.map((slot, index) => {
      const realFirst = index === 0 && (selectedSociety?.sponsor_name || selectedSociety?.sponsor_logo);
      const baseName = realFirst
        ? String(selectedSociety.sponsor_name || 'Sponsor Ufficiale')
        : slot.name;
      const resolvedName = customNames[slot.id] !== undefined ? customNames[slot.id] : baseName;
      const initials = resolvedName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || '')
        .join('') || slot.initials;

      return {
        ...slot,
        name: resolvedName || slot.name,
        initials,
        logoUrl: realFirst ? selectedSociety.sponsor_logo || null : null,
        url: realFirst ? selectedSociety.sponsor_url || slot.url : slot.url,
        enabledForEvent: Boolean(eventToggles[slot.id]),
      };
    });
  }, [selectedSociety, customNames, eventToggles]);

  const visibleSponsors = useMemo(() => {
    const sliced = allSlots.slice(0, sponsorCount);
    if (scopeMode === 'event') {
      const active = sliced.filter((s) => s.enabledForEvent);
      return active;
    }
    return sliced;
  }, [allSlots, sponsorCount, scopeMode]);

  const showSection = (id: PreviewPlacement) => placement === 'all' || placement === id;

  return (
    <div className="space-y-6 pb-10">
      {/* Intro & Interactive Controls */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-5 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
              <i className="fas fa-flask"></i>
              <span>Bozza grafica interattiva · Solo anteprima</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-neutral-900 dark:text-[#ffffff]">
              Spazi Sponsor Piano Pro
            </h2>
            <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 max-w-2xl">
              Scegli una società reale e testa la resa grafica con 1, 2 o 3 sponsor in ogni punto dell&apos;app e della vetrina. Nessun dato reale viene salvato o modificato.
            </p>
          </div>
          <ProBadge size="sm" variant="official" />
        </div>

        {/* Control Grid */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-neutral-200 dark:border-neutral-800">
          {/* Society Selector */}
          <div className="md:col-span-5">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-1.5">
              Società di esempio
            </label>
            <div className="relative">
              <select
                value={selectedSocietyId}
                onChange={(e) => setSelectedSocietyId(e.target.value)}
                aria-label="Seleziona società di esempio"
                className="w-full h-[42px] pl-3.5 pr-9 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 text-sm font-semibold text-neutral-900 dark:text-[#ffffff] outline-none focus:border-orange-500 appearance-none"
              >
                {usableSocieties.map((s) => (
                  <option key={String(s.id ?? s.name)} value={String(s.id ?? s.name)}>
                    {s.name}
                    {String(s.plan || '').toLowerCase() === 'pro' ? ' (PRO)' : ''}
                  </option>
                ))}
                <option value="demo">TAV Esempio Italiano (Demo)</option>
              </select>
              <i className="fas fa-chevron-down pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[10px] text-neutral-500"></i>
            </div>
          </div>

          {/* Sponsor Count Toggle */}
          <div className="md:col-span-3">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-1.5">
              Numero sponsor
            </label>
            <div className="grid grid-cols-3 h-[42px] p-1 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-950">
              {([1, 2, 3] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setSponsorCount(n)}
                  className={`rounded-lg text-xs font-bold transition-colors ${
                    sponsorCount === n
                      ? 'bg-orange-600 text-[#ffffff]'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          {/* Scope Mode */}
          <div className="md:col-span-4">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-1.5">
              Modalità simulazione
            </label>
            <div className="grid grid-cols-2 h-[42px] p-1 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-950">
              <button
                type="button"
                onClick={() => setScopeMode('society')}
                className={`rounded-lg text-xs font-bold transition-colors whitespace-nowrap px-2 ${
                  scopeMode === 'society'
                    ? 'bg-orange-600 text-[#ffffff]'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                }`}
              >
                Tutta la società
              </button>
              <button
                type="button"
                onClick={() => setScopeMode('event')}
                className={`rounded-lg text-xs font-bold transition-colors whitespace-nowrap px-2 ${
                  scopeMode === 'event'
                    ? 'bg-orange-600 text-[#ffffff]'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#ffffff]'
                }`}
              >
                Singola gara
              </button>
            </div>
          </div>
        </div>

        {/* Inline Sponsor Slot Editors */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {allSlots.slice(0, sponsorCount).map((slot, idx) => (
            <div
              key={slot.id}
              className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/70 p-3 flex items-center gap-3"
            >
              <SponsorMark sponsor={slot} size="sm" />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    Slot {idx + 1} · {idx === 0 ? 'Main' : 'Partner'}
                  </span>
                  {scopeMode === 'event' && (
                    <button
                      type="button"
                      onClick={() =>
                        setEventToggles((prev) => ({ ...prev, [slot.id]: !prev[slot.id] }))
                      }
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md border transition-colors ${
                        slot.enabledForEvent
                          ? 'bg-emerald-600 text-[#ffffff] border-emerald-600'
                          : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 border-neutral-300 dark:border-neutral-700'
                      }`}
                    >
                      {slot.enabledForEvent ? 'Attivo in gara' : 'Escluso'}
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={slot.name}
                  onChange={(e) =>
                    setCustomNames((prev) => ({ ...prev, [slot.id]: e.target.value }))
                  }
                  className="w-full h-8 px-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-semibold text-neutral-900 dark:text-[#ffffff] outline-none focus:border-orange-500"
                />
              </div>
            </div>
          ))}
        </div>

        {/* Placement Filter Tabs */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {(
            [
              { id: 'all', label: 'Tutte le anteprime', icon: 'fa-layer-group' },
              { id: 'results', label: 'Risultati Live', icon: 'fa-trophy' },
              { id: 'club', label: 'Scheda Campo', icon: 'fa-shield-halved' },
              { id: 'flyer', label: 'Locandina QR', icon: 'fa-qrcode' },
              { id: 'scoresheet', label: 'Statino di Gara', icon: 'fa-file-lines' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPlacement(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors border ${
                placement === tab.id
                  ? 'bg-neutral-900 dark:bg-[#ffffff] text-[#ffffff] dark:text-neutral-900 border-neutral-900 dark:border-[#ffffff]'
                  : 'bg-neutral-50 dark:bg-neutral-950 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-800 hover:border-orange-500/60'
              }`}
            >
              <i className={`fas ${tab.icon} text-[10px]`}></i>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 1. RISULTATI LIVE */}
      {showSection('results') && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black uppercase tracking-wider text-neutral-900 dark:text-[#ffffff] flex items-center gap-2">
              <i className="fas fa-trophy text-orange-600"></i>
              <span>1. Vetrina Pubblica — Risultati Live</span>
            </h3>
            <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
              {scopeMode === 'event' ? 'Filtrato per singola gara' : 'Esistente + proposta 3 sponsor'}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Club Card in Results Directory */}
            <div className="lg:col-span-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                Card società in elenco Risultati
              </div>
              <div className="flex items-start gap-3.5">
                {selectedSociety.logo ? (
                  <img
                    src={selectedSociety.logo}
                    alt={selectedSociety.name}
                    className="w-12 h-12 rounded-xl object-cover border border-neutral-200 dark:border-neutral-700 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 flex items-center justify-center shrink-0">
                    <i className="fas fa-shield-halved text-orange-600"></i>
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-black text-neutral-900 dark:text-[#ffffff] truncate">
                      {selectedSociety.name}
                    </span>
                    <ProBadge size="xs" variant="official" />
                  </div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">
                    {[selectedSociety.city, selectedSociety.region].filter(Boolean).join(' · ') || 'Italia'}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800">
                <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mb-2">
                  {visibleSponsors.length === 1 ? 'Sponsor Ufficiale' : 'Sponsor Ufficiali'}
                </div>
                {visibleSponsors.length === 0 ? (
                  <div className="text-xs italic text-neutral-400">Nessuno sponsor attivo su questa gara.</div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {visibleSponsors.map((s) => (
                      <div key={s.id} className="inline-flex items-center gap-2 pr-2.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 p-1">
                        <SponsorMark sponsor={s} size="xs" />
                        <span className="text-[11px] font-bold text-neutral-700 dark:text-neutral-200 truncate max-w-[120px]">
                          {s.name}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Live Standings Header */}
            <div className="lg:col-span-7 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                Testata classifica gara live
              </div>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-neutral-200 dark:border-neutral-800">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
                      Classifica Live
                    </span>
                    <ProBadge size="xs" variant="official" />
                  </div>
                  <h4 className="text-lg font-black tracking-tight text-neutral-900 dark:text-[#ffffff] break-words">
                    {sampleEventName}
                  </h4>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">
                    {selectedSociety.name} · 75 piattelli · Fossa Olimpica
                  </div>
                </div>
              </div>

              {visibleSponsors.length === 0 ? (
                <div className="rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 p-4 text-center text-xs text-neutral-500">
                  Nessuno sponsor selezionato per questa gara specifica.
                </div>
              ) : (
                <div
                  className={`grid gap-2.5 ${
                    visibleSponsors.length === 1
                      ? 'grid-cols-1'
                      : visibleSponsors.length === 2
                        ? 'grid-cols-1 sm:grid-cols-2'
                        : 'grid-cols-1 sm:grid-cols-3'
                  }`}
                >
                  {visibleSponsors.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-xl border border-amber-400/45 bg-amber-50/50 dark:bg-amber-950/15 p-3 flex items-center gap-3 min-w-0"
                    >
                      <SponsorMark sponsor={s} size={visibleSponsors.length === 1 ? 'md' : 'sm'} />
                      <div className="min-w-0 flex-1">
                        <div className="text-[9px] font-black uppercase tracking-widest text-amber-700 dark:text-amber-400 truncate">
                          {s.subtitle}
                        </div>
                        <div className="text-xs font-extrabold text-neutral-900 dark:text-[#ffffff] truncate">
                          {s.name}
                        </div>
                      </div>
                      {visibleSponsors.length === 1 && (
                        <span className="px-2.5 py-1 rounded-lg bg-orange-600 text-[#ffffff] text-[10px] font-bold uppercase tracking-wider shrink-0">
                          Visita
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Subtle standings preview rows */}
              <div className="space-y-1.5 pt-1 opacity-70 pointer-events-none select-none">
                {[
                  { pos: 1, name: 'Rossi M.', score: '73 / 75' },
                  { pos: 2, name: 'Bianchi L.', score: '72 / 75' },
                  { pos: 3, name: 'Verdi G.', score: '71 / 75' },
                ].map((r) => (
                  <div
                    key={r.pos}
                    className="flex items-center justify-between px-3 py-2 rounded-lg bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-xs"
                  >
                    <div className="flex items-center gap-3 font-bold text-neutral-800 dark:text-neutral-200">
                      <span className="w-5 tabular-nums text-orange-600">{r.pos}°</span>
                      <span>{r.name}</span>
                    </div>
                    <span className="font-black tabular-nums text-neutral-900 dark:text-[#ffffff]">{r.score}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 2. SCHEDA DETTAGLIO CAMPO */}
      {showSection('club') && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black uppercase tracking-wider text-neutral-900 dark:text-[#ffffff] flex items-center gap-2">
              <i className="fas fa-shield-halved text-orange-600"></i>
              <span>2. Scheda Dettaglio Campo (App &amp; Vetrina Campi)</span>
            </h3>
            <span className="text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
              In app già attivo (1 sponsor) · Proposta in Vetrina Campi
            </span>
          </div>

          <div className="max-w-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="h-20 bg-gradient-to-r from-neutral-900 via-neutral-800 to-orange-900/90 px-5 flex items-end pb-3 justify-between">
              <ProBadge size="xs" variant="official" />
              <span className="text-[11px] font-mono text-white/70">
                {selectedSociety.code ? `TAV ${selectedSociety.code}` : 'CAMPO PRO'}
              </span>
            </div>
            <div className="p-5 space-y-5">
              <div className="flex items-center gap-4 -mt-10">
                {selectedSociety.logo ? (
                  <img
                    src={selectedSociety.logo}
                    alt={selectedSociety.name}
                    className="w-16 h-16 rounded-2xl object-cover border-4 border-white dark:border-neutral-900 bg-white shadow-md shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl border-4 border-white dark:border-neutral-900 bg-neutral-100 dark:bg-neutral-800 shadow-md flex items-center justify-center shrink-0">
                    <i className="fas fa-shield-halved text-xl text-orange-600"></i>
                  </div>
                )}
                <div className="pt-6 min-w-0">
                  <h4 className="text-lg font-black text-neutral-900 dark:text-[#ffffff] truncate">
                    {selectedSociety.name}
                  </h4>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {[selectedSociety.city, selectedSociety.region].filter(Boolean).join(' · ') || 'Italia'}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="text-[10px] font-black uppercase tracking-widest text-amber-700 dark:text-amber-400">
                  {visibleSponsors.length === 1 ? 'Sponsor Ufficiale' : 'I nostri Sponsor Ufficiali'}
                </div>
                {visibleSponsors.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 p-4 text-center text-xs text-neutral-500">
                    Nessuno sponsor visualizzato.
                  </div>
                ) : (
                  <div
                    className={`grid gap-3 ${
                      visibleSponsors.length === 1
                        ? 'grid-cols-1'
                        : visibleSponsors.length === 2
                          ? 'grid-cols-1 sm:grid-cols-2'
                          : 'grid-cols-1 sm:grid-cols-3'
                    }`}
                  >
                    {visibleSponsors.map((s) => (
                      <div
                        key={s.id}
                        className="rounded-xl border border-amber-400/45 bg-amber-50/55 dark:bg-amber-950/20 p-3.5 flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <SponsorMark sponsor={s} size={visibleSponsors.length === 1 ? 'lg' : 'md'} />
                          <div className="min-w-0">
                            <div className="text-[9px] font-black uppercase tracking-widest text-amber-700 dark:text-amber-400">
                              {s.subtitle}
                            </div>
                            <div className="text-xs font-extrabold text-neutral-900 dark:text-[#ffffff] truncate">
                              {s.name}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-amber-300/40 dark:border-amber-700/30">
                          <span className="text-[10px] text-neutral-500 dark:text-neutral-400 truncate">
                            Link esterno
                          </span>
                          <span className="text-[10px] font-bold text-orange-600 dark:text-orange-400 flex items-center gap-1 shrink-0">
                            <span>Visita</span>
                            <i className="fas fa-arrow-up-right-from-square text-[8px]"></i>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 3. LOCANDINA PDF / QR & 4. STATINO DI GARA */}
      {(showSection('flyer') || showSection('scoresheet')) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* 3. LOCANDINA QR */}
          {showSection('flyer') && (
            <section className={`${showSection('scoresheet') ? 'lg:col-span-5' : 'lg:col-span-6'} space-y-3`}>
              <div className="space-y-0.5">
                <h3 className="text-sm font-black uppercase tracking-wider text-neutral-900 dark:text-[#ffffff] flex items-center gap-2">
                  <i className="fas fa-qrcode text-orange-600"></i>
                  <span>3. Locandina PDF / QR Code</span>
                </h3>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Stampabile da esporre in segreteria e sulle pedane.
                </p>
              </div>

              <div className="bg-[#ffffff] text-neutral-900 border border-neutral-300 rounded-2xl p-6 shadow-lg flex flex-col items-center text-center space-y-5">
                <div className="space-y-1">
                  <div className="text-[10px] font-black uppercase tracking-[0.2em] text-orange-600">
                    Clay Performance · Live Results
                  </div>
                  <h4 className="text-xl font-black tracking-tight text-neutral-950">
                    {selectedSociety.name}
                  </h4>
                  <p className="text-xs text-neutral-600">
                    Inquadra il codice QR per seguire classifiche e batterie in diretta
                  </p>
                </div>

                <div className="p-3 rounded-2xl border-2 border-neutral-900 bg-[#ffffff]">
                  <FakeQrSvg />
                </div>

                {/* Sponsor Strip on Flyer */}
                <div className="w-full pt-4 border-t border-neutral-200 space-y-2.5">
                  <div className="text-[9px] font-black uppercase tracking-[0.22em] text-neutral-500">
                    {visibleSponsors.length === 1 ? 'Sponsor Ufficiale' : 'Con il supporto di'}
                  </div>
                  {visibleSponsors.length === 0 ? (
                    <div className="text-[11px] italic text-neutral-400">Spazio sponsor disattivato per questa gara</div>
                  ) : (
                    <div
                      className={`grid gap-2 ${
                        visibleSponsors.length === 1
                          ? 'grid-cols-1 max-w-[240px] mx-auto'
                          : visibleSponsors.length === 2
                            ? 'grid-cols-2'
                            : 'grid-cols-3'
                      }`}
                    >
                      {visibleSponsors.map((s) => (
                        <div
                          key={s.id}
                          className="rounded-xl border border-amber-300/80 bg-amber-50/70 p-2 flex flex-col items-center gap-1.5"
                        >
                          <SponsorMark sponsor={s} size={visibleSponsors.length === 1 ? 'md' : 'sm'} />
                          <span className="text-[10px] font-extrabold text-neutral-900 leading-tight line-clamp-1">
                            {s.name}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* 4. STATINO DI GARA (PROPOSTA) */}
          {showSection('scoresheet') && (
            <section className={`${showSection('flyer') ? 'lg:col-span-7' : 'lg:col-span-8'} space-y-3`}>
              <div className="space-y-0.5">
                <h3 className="text-sm font-black uppercase tracking-wider text-neutral-900 dark:text-[#ffffff] flex items-center gap-2">
                  <i className="fas fa-file-lines text-orange-600"></i>
                  <span>4. Statino di Gara (proposta stampabile B/N)</span>
                </h3>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Oggi gli statini non includono lo sponsor: ecco una fascia discreta pensata anche per la stampa in bianco e nero.
                </p>
              </div>

              <div className="bg-[#ffffff] text-neutral-900 border border-neutral-300 rounded-2xl p-5 sm:p-6 shadow-lg space-y-4">
                {/* Score sheet header */}
                <div className="flex items-start justify-between gap-3 border-b-2 border-neutral-900 pb-3">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-widest text-neutral-500">
                      Statino di Gara · Foglio Squadra
                    </div>
                    <div className="text-base font-black text-neutral-950 truncate">
                      {sampleEventName}
                    </div>
                    <div className="text-[11px] text-neutral-600">
                      {selectedSociety.name} · Batteria 04 · Pedana 2
                    </div>
                  </div>
                  <div className="text-right text-[10px] font-mono text-neutral-600 shrink-0">
                    <div>DATA: 14/03/2027</div>
                    <div>ORE: 09:30</div>
                  </div>
                </div>

                {/* Fake score grid */}
                <div className="border border-neutral-400 rounded-lg overflow-hidden text-[11px]">
                  <div className="grid grid-cols-12 bg-neutral-100 border-b border-neutral-400 font-bold text-neutral-800">
                    <div className="col-span-5 px-2.5 py-1.5 border-r border-neutral-300">Tiratore</div>
                    <div className="col-span-1 px-1 py-1.5 text-center border-r border-neutral-300">S1</div>
                    <div className="col-span-1 px-1 py-1.5 text-center border-r border-neutral-300">S2</div>
                    <div className="col-span-1 px-1 py-1.5 text-center border-r border-neutral-300">S3</div>
                    <div className="col-span-2 px-1 py-1.5 text-center border-r border-neutral-300">Tot</div>
                    <div className="col-span-2 px-1 py-1.5 text-center">Firma</div>
                  </div>
                  {['1. Rossi Marco', '2. Bianchi Luca', '3. Verdi Giulia', '4. Neri Paolo'].map((p, idx) => (
                    <div
                      key={p}
                      className={`grid grid-cols-12 ${
                        idx < 3 ? 'border-b border-neutral-300' : ''
                      } text-neutral-700`}
                    >
                      <div className="col-span-5 px-2.5 py-2 border-r border-neutral-300 font-semibold truncate">
                        {p}
                      </div>
                      <div className="col-span-1 py-2 text-center border-r border-neutral-300 tabular-nums text-neutral-400">—</div>
                      <div className="col-span-1 py-2 text-center border-r border-neutral-300 tabular-nums text-neutral-400">—</div>
                      <div className="col-span-1 py-2 text-center border-r border-neutral-300 tabular-nums text-neutral-400">—</div>
                      <div className="col-span-2 py-2 text-center border-r border-neutral-300 tabular-nums text-neutral-400">/75</div>
                      <div className="col-span-2 py-2 text-center text-neutral-300">______</div>
                    </div>
                  ))}
                </div>

                {/* Discreet printable sponsor footer */}
                <div className="pt-3 border-t border-dashed border-neutral-400 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-[9px] font-black uppercase tracking-widest text-neutral-500 shrink-0">
                    {visibleSponsors.length === 1 ? 'Sponsor Gara' : 'Sponsor'}
                  </div>
                  {visibleSponsors.length === 0 ? (
                    <div className="text-[10px] italic text-neutral-400">
                      Nessuno sponsor stampato sullo statino
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3">
                      {visibleSponsors.map((s) => (
                        <div key={s.id} className="flex items-center gap-2">
                          <SponsorMark sponsor={s} size="xs" grayscale />
                          <span className="text-[10px] font-bold text-neutral-800 whitespace-nowrap">
                            {s.name}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};

export default SponsorPreviewPage;
