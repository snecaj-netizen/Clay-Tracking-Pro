export type SectionKey =
  | 'le_tue_gare'
  | 'report'
  | 'warehouse'
  | 'challenges'
  | 'community'
  | 'ai_coach'
  | 'gare_calendario'
  | 'gare_iscrizione'
  | 'gare_risultati'
  | 'gare_regionali'
  | 'societies'
  | 'public_portal'
  | 'public_showcase'
  | 'privacy_policy'
  | 'terms_of_service'
  | 'society_gare'
  | 'society_shooters'
  | 'society_results_rte'
  | 'society_teams'
  | 'society_halloffame'
  | 'society_approve_activations'
  | 'society_fitav_import'
  | 'society_tv_board';

export interface RoleReleaseRule {
  enabled: boolean;
  mode: 'all' | 'specific';
  allowedSocieties: string[];
  allowedUserIds: number[];
}

export interface SectionReleaseConfig {
  globalEnabled: boolean;
  tiratori: RoleReleaseRule;
  societa: RoleReleaseRule;
}

export type SectionReleasesMap = Partial<Record<SectionKey, SectionReleaseConfig>>;

export interface AppSectionDefinition {
  key: SectionKey;
  label: string;
  description: string;
  group: 'tiratori' | 'gare' | 'societa';
  supportsTiratori: boolean;
  supportsSocieta: boolean;
  proOnlySocieties?: boolean;
  defaultConfig: SectionReleaseConfig;
}

const makeRule = (enabled: boolean, mode: 'all' | 'specific' = 'all'): RoleReleaseRule => ({
  enabled,
  mode,
  allowedSocieties: [],
  allowedUserIds: [],
});

export const APP_SECTIONS: AppSectionDefinition[] = [
  {
    key: 'le_tue_gare',
    label: 'Le tue Gare e Risultati',
    description: 'Storico personale, inserimento gare e allenamenti del tiratore.',
    group: 'tiratori',
    supportsTiratori: true,
    supportsSocieta: false,
    defaultConfig: {
      globalEnabled: true,
      tiratori: makeRule(true, 'all'),
      societa: makeRule(false, 'all'),
    },
  },
  {
    key: 'report',
    label: 'Report & Statistiche',
    description: 'Grafici rendimento, medie per disciplina e riepiloghi analitici.',
    group: 'tiratori',
    supportsTiratori: true,
    supportsSocieta: false,
    defaultConfig: {
      globalEnabled: true,
      tiratori: makeRule(true, 'all'),
      societa: makeRule(false, 'all'),
    },
  },
  {
    key: 'warehouse',
    label: 'Magazzino Cartucce',
    description: 'Gestione scorte, lotti, tipologie e consumo cartucce.',
    group: 'tiratori',
    supportsTiratori: true,
    supportsSocieta: false,
    defaultConfig: {
      globalEnabled: true,
      tiratori: makeRule(true, 'all'),
      societa: makeRule(false, 'all'),
    },
  },
  {
    key: 'challenges',
    label: 'Sfide tra Amici',
    description: 'Creazione e classifiche sfide in tempo reale tra tiratori.',
    group: 'tiratori',
    supportsTiratori: true,
    supportsSocieta: false,
    defaultConfig: {
      globalEnabled: true,
      tiratori: makeRule(true, 'all'),
      societa: makeRule(false, 'all'),
    },
  },
  {
    key: 'community',
    label: 'Community & Gruppi',
    description: 'Gruppi permanenti di allenamento/sfide, proposte con accetta/rifiuta/alternativa, chat leggera di gruppo, condivisione gare e risultati e messaggi diretti nel rispetto della privacy. Spenta di default (solo Admin) per testarla prima del rilascio.',
    group: 'tiratori',
    supportsTiratori: true,
    supportsSocieta: false,
    defaultConfig: {
      globalEnabled: false,
      tiratori: makeRule(false, 'all'),
      societa: makeRule(false, 'all'),
    },
  },
  {
    key: 'ai_coach',
    label: 'AI Coach',
    description: 'Assistente e analisi intelligente delle prestazioni di tiro.',
    group: 'tiratori',
    supportsTiratori: true,
    supportsSocieta: true,
    defaultConfig: {
      globalEnabled: true,
      tiratori: makeRule(true, 'all'),
      societa: makeRule(true, 'all'),
    },
  },
  {
    key: 'gare_calendario',
    label: 'Elenco Gare & Calendario',
    description: 'Calendario ufficiale delle competizioni e dettagli campo.',
    group: 'gare',
    supportsTiratori: true,
    supportsSocieta: true,
    defaultConfig: {
      globalEnabled: true,
      tiratori: makeRule(true, 'all'),
      societa: makeRule(true, 'all'),
    },
  },
  {
    key: 'gare_iscrizione',
    label: 'Iscrizione alle Gare',
    description: 'Iscrizioni online alle competizioni con gestione attiva.',
    group: 'gare',
    supportsTiratori: true,
    supportsSocieta: true,
    defaultConfig: {
      globalEnabled: true,
      tiratori: makeRule(true, 'all'),
      societa: makeRule(true, 'all'),
    },
  },
  {
    key: 'gare_risultati',
    label: 'Risultati Gare & Classifiche',
    description: 'Consultazione classifiche ufficiali e risultati delle gare.',
    group: 'gare',
    supportsTiratori: true,
    supportsSocieta: true,
    defaultConfig: {
      globalEnabled: true,
      tiratori: makeRule(false, 'all'),
      societa: makeRule(false, 'all'),
    },
  },
  {
    key: 'gare_regionali',
    label: 'Campionati Regionali',
    description: 'Classifiche, tappe e gestione dei Campionati Regionali.',
    group: 'gare',
    supportsTiratori: true,
    supportsSocieta: true,
    defaultConfig: {
      globalEnabled: true,
      tiratori: makeRule(false, 'all'),
      societa: makeRule(true, 'all'),
    },
  },
  {
    key: 'societies',
    label: 'Società & Campi TAV',
    description: 'Elenco società e campi di tiro, mappa interattiva e contatti.',
    group: 'gare',
    supportsTiratori: true,
    supportsSocieta: true,
    defaultConfig: {
      globalEnabled: true,
      tiratori: makeRule(true, 'all'),
      societa: makeRule(true, 'all'),
    },
  },
  {
    key: 'public_portal',
    label: 'Portale Risultati Live',
    description: 'Accesso rapido al portale risultati online dalla Home e dal menu.',
    group: 'gare',
    supportsTiratori: true,
    supportsSocieta: true,
    defaultConfig: {
      globalEnabled: true,
      tiratori: makeRule(true, 'all'),
      societa: makeRule(true, 'all'),
    },
  },
  {
    key: 'public_showcase',
    label: 'Vetrina Pubblica (Home senza login)',
    description: 'Attiva la nuova vetrina pubblica per i visitatori non autenticati con accesso separato Tiratori e Società. Spenta di default: finché è su "Solo Admin" i visitatori vedono la schermata di login classica e puoi testarla da "Anteprima Vetrina".',
    group: 'gare',
    supportsTiratori: false,
    supportsSocieta: false,
    defaultConfig: {
      globalEnabled: false,
      tiratori: makeRule(false, 'all'),
      societa: makeRule(false, 'all'),
    },
  },
  {
    key: 'privacy_policy',
    label: 'Informativa Privacy (Pagina /privacy)',
    description: 'Pubblica la pagina /privacy e abilita i link nel footer pubblico e nei moduli di accesso. Spenta di default: finché è su "Solo Admin" puoi modificarla e consultarla solo tu in anteprima dalla Console Admin.',
    group: 'gare',
    supportsTiratori: false,
    supportsSocieta: false,
    defaultConfig: {
      globalEnabled: false,
      tiratori: makeRule(false, 'all'),
      societa: makeRule(false, 'all'),
    },
  },
  {
    key: 'terms_of_service',
    label: "Termini e Condizioni d'uso (Pagina /termini)",
    description: 'Pubblica la pagina /termini e abilita i link nel footer pubblico e nei moduli di accesso. Spenta di default: finché è su "Solo Admin" puoi modificarla e consultarla solo tu in anteprima dalla Console Admin.',
    group: 'gare',
    supportsTiratori: false,
    supportsSocieta: false,
    defaultConfig: {
      globalEnabled: false,
      tiratori: makeRule(false, 'all'),
      societa: makeRule(false, 'all'),
    },
  },
  {
    key: 'society_gare',
    label: 'Gestione Gare Società',
    description: 'Creazione eventi, batterie, ordini di tiro e classifiche società.',
    group: 'societa',
    supportsTiratori: false,
    supportsSocieta: true,
    defaultConfig: {
      globalEnabled: true,
      tiratori: makeRule(false, 'all'),
      societa: makeRule(true, 'all'),
    },
  },
  {
    key: 'society_shooters',
    label: 'Gestione Tiratori Società (Base Free)',
    description: 'Elenco anagrafico dei tiratori della società con dati di tesseramento.',
    group: 'societa',
    supportsTiratori: false,
    supportsSocieta: true,
    defaultConfig: {
      globalEnabled: true,
      tiratori: makeRule(false, 'all'),
      societa: makeRule(true, 'all'),
    },
  },
  {
    key: 'society_results_rte',
    label: 'Risultati Tiratori, RTE & Dashboard (Pro)',
    description: 'Risultati completi dei tiratori della società, indice RTE, classifiche e dashboard analitica. Attivo per tutte di default; imposta "Singole Società" per riservare ai piani Pro.',
    group: 'societa',
    supportsTiratori: false,
    supportsSocieta: true,
    defaultConfig: {
      globalEnabled: true,
      tiratori: makeRule(false, 'all'),
      societa: makeRule(true, 'all'),
    },
  },
  {
    key: 'society_teams',
    label: 'Gestione Squadre',
    description: 'Composizione squadre societarie e distinte di gara.',
    group: 'societa',
    supportsTiratori: false,
    supportsSocieta: true,
    defaultConfig: {
      globalEnabled: true,
      tiratori: makeRule(false, 'all'),
      societa: makeRule(true, 'all'),
    },
  },
  {
    key: 'society_halloffame',
    label: 'Hall of Fame',
    description: 'Albo d’oro, record societari e migliori prestazioni.',
    group: 'societa',
    supportsTiratori: false,
    supportsSocieta: true,
    defaultConfig: {
      globalEnabled: true,
      tiratori: makeRule(false, 'all'),
      societa: makeRule(true, 'all'),
    },
  },
  {
    key: 'society_approve_activations',
    label: 'Approvazione Attivazioni Tiratori',
    description: 'Consente alle società abilitate di approvare o rifiutare le richieste di attivazione profilo (codice tiratore + data di nascita + email personale) dei propri tiratori. Disattivato di default (solo Admin).',
    group: 'societa',
    supportsTiratori: false,
    supportsSocieta: true,
    defaultConfig: {
      globalEnabled: false,
      tiratori: makeRule(false, 'all'),
      societa: makeRule(false, 'all'),
    },
  },
  {
    key: 'society_fitav_import',
    label: 'Importa da FITAV (Console Società)',
    description: 'Consente alle società abilitate di utilizzare il tasto "Importa da FITAV" per importare o aggiornare i propri tiratori tesserati. Attivo per tutte di default; imposta "Singole Società" o disattiva per limitarlo.',
    group: 'societa',
    supportsTiratori: false,
    supportsSocieta: true,
    defaultConfig: {
      globalEnabled: true,
      tiratori: makeRule(false, 'all'),
      societa: makeRule(true, 'all'),
    },
  },
  {
    key: 'society_tv_board',
    label: 'Tabellone TV / Kiosk Live',
    description: 'Schermo intero per TV o monitor in club house con rotazione automatica di classifiche, ordine di tiro, QR code e sponsor. Spento di default (solo Admin); rilasciabile esclusivamente a società con piano PRO.',
    group: 'societa',
    supportsTiratori: false,
    supportsSocieta: true,
    proOnlySocieties: true,
    defaultConfig: {
      globalEnabled: false,
      tiratori: makeRule(false, 'all'),
      societa: makeRule(false, 'specific'),
    },
  },
];

const normalizeRoleRule = (raw: any, fallback: RoleReleaseRule): RoleReleaseRule => {
  if (typeof raw === 'boolean') {
    return {
      enabled: raw,
      mode: 'all',
      allowedSocieties: [],
      allowedUserIds: [],
    };
  }
  if (!raw || typeof raw !== 'object') {
    return { ...fallback, allowedSocieties: [...fallback.allowedSocieties], allowedUserIds: [...fallback.allowedUserIds] };
  }
  const mode: 'all' | 'specific' =
    raw.mode === 'specific' || raw.accessType === 'specific' ? 'specific' : 'all';
  return {
    enabled: Boolean(raw.enabled),
    mode,
    allowedSocieties: Array.isArray(raw.allowedSocieties) ? raw.allowedSocieties.filter(Boolean) : [],
    allowedUserIds: Array.isArray(raw.allowedUserIds)
      ? raw.allowedUserIds.map((id: any) => Number(id)).filter((id: number) => Number.isFinite(id))
      : [],
  };
};

export function getSectionConfig(appSettings: any, key: SectionKey): SectionReleaseConfig {
  const def = APP_SECTIONS.find((s) => s.key === key);
  const fallback = def
    ? def.defaultConfig
    : { globalEnabled: true, tiratori: makeRule(true), societa: makeRule(true) };

  const releases: SectionReleasesMap = appSettings?.section_releases || {};
  const stored = releases[key];

  if (stored && typeof stored === 'object') {
    return {
      globalEnabled: stored.globalEnabled !== false,
      tiratori: normalizeRoleRule(stored.tiratori, fallback.tiratori),
      societa: normalizeRoleRule(stored.societa, fallback.societa),
    };
  }

  // Backward compatibility with legacy event_results_access setting
  if (key === 'gare_risultati' && appSettings?.event_results_access) {
    const legacy = appSettings.event_results_access;
    const tiratori = normalizeRoleRule(legacy.tiratori, fallback.tiratori);
    const societa = normalizeRoleRule(legacy.societa, fallback.societa);
    return {
      globalEnabled: tiratori.enabled || societa.enabled,
      tiratori,
      societa,
    };
  }

  return {
    globalEnabled: fallback.globalEnabled,
    tiratori: { ...fallback.tiratori, allowedSocieties: [...fallback.tiratori.allowedSocieties], allowedUserIds: [...fallback.tiratori.allowedUserIds] },
    societa: { ...fallback.societa, allowedSocieties: [...fallback.societa.allowedSocieties], allowedUserIds: [...fallback.societa.allowedUserIds] },
  };
}

export function hasSectionAccess(
  appSettings: any,
  key: SectionKey,
  user: any,
  simulatedRole?: 'admin' | 'user' | 'society' | null
): boolean {
  const effectiveRole = simulatedRole || user?.role || 'user';
  if (effectiveRole === 'admin') return true;

  const config = getSectionConfig(appSettings, key);
  if (!config.globalEnabled) return false;

  const userSocietyNorm = user?.society ? String(user.society).trim().toLowerCase() : '';
  const userIdNum = user?.id !== undefined && user?.id !== null ? Number(user.id) : NaN;

  const matchesRule = (rule: RoleReleaseRule) => {
    if (!rule.enabled) return false;
    if (rule.mode === 'all') return true;
    const societyMatch =
      Boolean(userSocietyNorm) &&
      rule.allowedSocieties.some((s) => String(s).trim().toLowerCase() === userSocietyNorm);
    const userMatch = Number.isFinite(userIdNum) && rule.allowedUserIds.includes(userIdNum);
    return societyMatch || userMatch;
  };

  if (effectiveRole === 'society') {
    return matchesRule(config.societa);
  }

  return matchesRule(config.tiratori);
}

export function buildLegacyEventResultsAccess(config: SectionReleaseConfig) {
  const toLegacy = (rule: RoleReleaseRule) => ({
    enabled: config.globalEnabled && rule.enabled,
    accessType: rule.mode,
    allowedSocieties: rule.allowedSocieties,
    allowedUserIds: rule.allowedUserIds,
  });
  return {
    tiratori: toLegacy(config.tiratori),
    societa: toLegacy(config.societa),
  };
}

export function isSocietyPlanPro(
  societyName: string | null | undefined,
  societies: any[] = []
): boolean {
  const norm = String(societyName || '').trim().toLowerCase();
  if (!norm) return false;
  const match = (societies || []).find(
    (s: any) => String(s?.name || '').trim().toLowerCase() === norm
  );
  return String(match?.plan || 'base').toLowerCase() === 'pro';
}

export function canAccessTvBoard(
  appSettings: any,
  user: any,
  societies: any[] = [],
  eventLocation?: string | null,
  simulatedRole?: 'admin' | 'user' | 'society' | null
): boolean {
  const effectiveRole = simulatedRole || user?.role || 'user';
  if (effectiveRole === 'admin') return true;
  if (effectiveRole !== 'society') return false;
  const targetSociety = eventLocation || user?.society;
  if (!isSocietyPlanPro(user?.society, societies)) return false;
  if (eventLocation && !isSocietyPlanPro(targetSociety, societies)) return false;
  return hasSectionAccess(appSettings, 'society_tv_board', user, simulatedRole);
}

