import { Competition, Discipline, User, DISCIPLINE_TO_ACRONYM, normalizeDiscipline } from './types';
import { isMakeABreak } from './lib/makeABreak';

const normalizeDisciplineCategoryValue = (catStr: string | null | undefined): string => {
  if (!catStr) return 'N/D';
  const upper = String(catStr).toUpperCase().trim();
  if (!upper || upper === 'N/D' || upper === 'ND' || upper === '-') return 'N/D';
  if (upper === 'CACCIATORE' || upper === 'CACC' || upper === 'CA' || upper.startsWith('CACC')) return 'Cacciatore';
  if (upper === 'AMATORE' || upper === 'AM') return 'Amatore';
  if (upper === 'ECCELLENZA' || upper === 'E') return 'E';
  if (upper.includes('PRIMA') || upper === '1' || upper === '1^' || upper === '1*' || upper === '1ª' || upper === '1°') return '1*';
  if (upper.includes('SECONDA') || upper === '2' || upper === '2^' || upper === '2*' || upper === '2ª' || upper === '2°') return '2*';
  if (upper.includes('TERZA') || upper === '3' || upper === '3^' || upper === '3*' || upper === '3ª' || upper === '3°') return '3*';
  return upper;
};

/**
 * Standard app-wide display formatter for categories:
 * E, 1*, 2*, 3*, CACC, AMA, N/D (or fallback).
 * Keeps internal canonical data values (e.g. 'Cacciatore'/'Amatore') untouched in DB/logic.
 */
export const formatCategoryDisplay = (
  raw: string | null | undefined,
  fallback = 'N/D'
): string => {
  if (!raw) return fallback;
  const upper = String(raw).toUpperCase().trim();
  if (!upper || upper === 'N/D' || upper === 'ND' || upper === '-' || upper === '—') return fallback;
  const compact = upper.replace(/\s+/g, '').replace(/\./g, '');
  if (compact === 'E' || compact === 'ECC' || compact === 'ECCELLENZA' || compact.startsWith('ECCELL')) return 'E';
  if (compact === '1' || compact === '1*' || compact === '1^' || compact === '1ª' || compact === '1°' || compact === '1CAT' || compact.startsWith('PRIMA')) return '1*';
  if (compact === '2' || compact === '2*' || compact === '2^' || compact === '2ª' || compact === '2°' || compact === '2CAT' || compact.startsWith('SECONDA')) return '2*';
  if (compact === '3' || compact === '3*' || compact === '3^' || compact === '3ª' || compact === '3°' || compact === '3CAT' || compact.startsWith('TERZA')) return '3*';
  if (compact === 'CA' || compact === 'CAC' || compact === 'CACC' || compact.startsWith('CACC')) return 'CACC';
  if (compact === 'AM' || compact === 'AMA' || compact.startsWith('AMAT')) return 'AMA';
  return upper;
};

export const getCategoryForDiscipline = (user: Pick<User, 'discipline_categories' | 'is_cacciatore' | 'is_amatore'> | undefined | null, discipline: Discipline | string): string | undefined => {
  if (!user || user.is_cacciatore || user.is_amatore) return undefined;
  if (!user.discipline_categories) return undefined;

  const normDisc = normalizeDiscipline(discipline);
  let targetAcronyms: string[] = [];
  const discStr = String(normDisc || discipline).toUpperCase();
  if (normDisc === Discipline.DCK || discStr === 'DCK' || discStr.includes('DOPPIETTO')) {
    targetAcronyms = ['CK', 'CS', 'PC'];
  } else if (discStr === 'CK' || discStr === 'CS' || discStr === 'PC') {
    targetAcronyms = ['CK', 'CS', 'PC'];
  } else if (discStr === 'SP' || discStr === 'ES' || discStr === 'PV') {
    targetAcronyms = ['SP', 'PV', 'ES'];
  } else if (normDisc === Discipline.TR1 || discStr === 'TR1' || discStr === 'TA' || discStr === 'T1') {
    targetAcronyms = ['TR1', 'TA', 'T1'];
  } else if (normDisc === Discipline.SK_ISSF || discStr === 'SK ISSF' || discStr === 'SK_ISSF') {
    targetAcronyms = ['SK ISSF', 'SK_ISSF', 'SK'];
  } else if (discStr === 'SK') {
    targetAcronyms = ['SK', 'SK_ISSF', 'SK ISSF'];
  } else {
    const acronym = DISCIPLINE_TO_ACRONYM[normDisc as Discipline] || normDisc;
    if (!acronym) return undefined;
    const upperAcr = acronym.toUpperCase();
    if (upperAcr === 'PC' || upperAcr === 'CK' || upperAcr === 'CS') {
      targetAcronyms = ['PC', 'CK', 'CS'];
    } else if (upperAcr === 'SP' || upperAcr === 'ES' || upperAcr === 'PV') {
      targetAcronyms = ['SP', 'PV', 'ES'];
    } else {
      targetAcronyms = [upperAcr];
    }
  }

  // Format: DT:3 EL:3 FO:3 FU:3 PC:3 SK:3 SP:3 TA:3 TC:3
  const parts = String(user.discipline_categories).trim().split(/[\s,]+/);
  for (const part of parts) {
    const [d, cat] = part.split(':');
    if (d && cat && cat.trim()) {
      if (targetAcronyms.includes(d.toUpperCase())) {
        return cat.trim();
      }
    }
  }
  return undefined;
};

/**
 * Resolves a shooter's effective category for a specific competition discipline:
 * - Cacciatore / Amatore stay unchanged (their single applied category).
 * - Otherwise extracts from `discipline_categories` matching `discipline`.
 * - If missing, returns 'N/D' (never falls back to the hidden legacy `category` field).
 */
export const resolveCategoryForDiscipline = (
  user: Partial<Pick<User, 'discipline_categories' | 'is_cacciatore' | 'is_amatore'>> | undefined | null,
  discipline: Discipline | string | null | undefined
): string => {
  if (!user) return 'N/D';
  if (user.is_cacciatore) return 'Cacciatore';
  if (user.is_amatore) return 'Amatore';
  if (!discipline) return 'N/D';
  const raw = getCategoryForDiscipline(user as any, discipline);
  return raw ? normalizeDisciplineCategoryValue(raw) : 'N/D';
};

export interface RTERating {
  discipline: Discipline;
  rating: number;
  isProvvisorio: boolean;
  count: number;
  bestFive: number[];
}

export const calculateRTE = (competitions: Competition[], excludeMakeABreak: boolean = false): RTERating[] => {
  // Filter for real competitions (not training) and with score > 0
  const realComps = competitions.filter(c => 
    normalizeDiscipline(c.discipline) !== Discipline.TRAINING && 
    c.totalScore > 0 &&
    c.status !== 'draft' &&
    (!excludeMakeABreak || !isMakeABreak(c.discipline))
  );
  
  // Last 12 months filter
  const now = new Date();
  const twelveMonthsAgo = new Date();
  twelveMonthsAgo.setFullYear(now.getFullYear() - 1);

  const recentComps = realComps.filter(c => new Date(c.date) >= twelveMonthsAgo);

  // Group by discipline
  const byDiscipline: Record<string, Competition[]> = {};
  recentComps.forEach(c => {
    const disc = normalizeDiscipline(c.discipline);
    if (!byDiscipline[disc]) {
      byDiscipline[disc] = [];
    }
    byDiscipline[disc].push(c);
  });

  const ratings: RTERating[] = [];

  Object.entries(byDiscipline).forEach(([discipline, comps]) => {
    // Sort by average per series descending
    const sortedScores = comps
      .map(c => {
        const isDoppietto = normalizeDiscipline(c.discipline) === Discipline.DCK || String(c.discipline).toUpperCase().includes('DOPPIETTO') || String(c.discipline).toUpperCase().includes('DCK');
        return isDoppietto ? c.averagePerSeries / 2.0 : c.averagePerSeries;
      })
      .sort((a, b) => b - a);

    const count = sortedScores.length;
    const bestFive = sortedScores.slice(0, 5);
    const sum = bestFive.reduce((acc, s) => acc + s, 0);
    const rating = sum / bestFive.length;

    ratings.push({
      discipline: discipline as Discipline,
      rating,
      isProvvisorio: count < 3,
      count,
      bestFive
    });
  });

  return ratings.sort((a, b) => b.rating - a.rating);
};

export const INTERNATIONAL_CODES = ['MAN', 'SEN', 'VET', 'MAS', 'JUN', 'LADY', 'SNR', 'JUM', 'JUW', 'LAD'];

export const INTL_TO_DOMESTIC: Record<string, string> = {
  'SEN': 'SE',
  'VET': 'VE',
  'MAS': 'MA',
  'JUN': 'JU',
  'LADY': 'LA',
  'LAD': 'LA',
  'SNR': 'SE',
  'JUM': 'JU',
  'JUW': 'JU'
};

export const shortenCategoryName = (name: string): string => {
  if (!name) return name;
  const upper = String(name).trim().toUpperCase();
  if (!upper || upper === '-' || upper === '—') return '';
  if (upper === 'N/D' || upper === 'ND') return 'N/D';
  const compact = upper.replace(/\s+/g, '').replace(/\./g, '');

  // Categories
  if (compact === 'E' || compact === 'ECC' || compact === 'ECCELLENZA' || compact.startsWith('ECCELL')) return 'E';
  if (compact === '1' || compact === '1*' || compact === '1^' || compact === '1ª' || compact === '1°' || compact === '1CAT' || compact.startsWith('PRIMA')) return '1*';
  if (compact === '2' || compact === '2*' || compact === '2^' || compact === '2ª' || compact === '2°' || compact === '2CAT' || compact.startsWith('SECONDA')) return '2*';
  if (compact === '3' || compact === '3*' || compact === '3^' || compact === '3ª' || compact === '3°' || compact === '3CAT' || compact.startsWith('TERZA')) return '3*';
  if (compact === 'CA' || compact === 'CAC' || compact === 'CACC' || compact.startsWith('CACC')) return 'CACC';
  if (compact === 'AM' || compact === 'AMA' || compact.startsWith('AMAT')) return 'AMA';

  // Qualifications (domestic standard)
  const domesticMapping: Record<string, string> = {
    'VETERANI': 'VE',
    'VET': 'VE',
    'MASTER': 'MA',
    'MAS': 'MA',
    'SENIOR': 'SE',
    'SEN': 'SE',
    'SNR': 'SE',
    'JUNIOR': 'JU',
    'JUN': 'JU',
    'JUM': 'JU',
    'JUW': 'JU',
    'LADY': 'LA',
    'LAD': 'LA',
    'MANTENIMENTO': 'M'
  };

  if (domesticMapping[compact]) return domesticMapping[compact];
  return upper;
};

const DOMESTIC_TO_INTL: Record<string, string> = {
  SE: 'SEN',
  SENIOR: 'SEN',
  VE: 'VET',
  VETERANI: 'VET',
  MA: 'MAS',
  MASTER: 'MAS',
  JU: 'JUN',
  JUNIOR: 'JUN',
  LA: 'LAD',
  LADY: 'LAD',
};

/**
 * Formats a qualification string for display:
 * - On International events: returns international code (SEN, VET, MAS, JUN, LAD, MAN).
 * - On Domestic events: maps international codes to domestic short codes (SE, VE, MA, JU, LA),
 *   and hides MAN unless explicitly registered per qualifica (`includeManInQualMode`).
 */
export const formatQualificationDisplay = (
  val: string | null | undefined,
  eventType?: string | null,
  includeManInQualMode = false
): string => {
  if (!val) return '';
  const upper = String(val).trim().toUpperCase();
  if (!upper || upper === '-' || upper === 'N/D' || upper === 'ND') return '';

  if (eventType === 'Internazionale') {
    return DOMESTIC_TO_INTL[upper] || upper;
  }

  if (INTL_TO_DOMESTIC[upper]) {
    return INTL_TO_DOMESTIC[upper];
  }
  if (upper === 'MAN') {
    return includeManInQualMode ? 'MAN' : '';
  }
  return shortenCategoryName(upper);
};

export const getDisplayCategory = (cat: string, qual: string, eventType: string): string => {
  const isInternational = eventType === 'Internazionale';
  
  const c = (cat || "").toUpperCase();
  const q = (qual || "").toUpperCase();

  if (isInternational) {
    // In international events, we only show international codes
    const parts = [c, q].filter(p => INTERNATIONAL_CODES.includes(p));
    return parts.join('/');
  }
  
  // In local events:
  // 1. Category: Hide if it's an international code (MAN, SEN, etc.)
  let displayCat = "";
  if (c && !INTERNATIONAL_CODES.includes(c)) {
    displayCat = shortenCategoryName(c);
  }

  // 2. Qualification: If it's an international code, convert to domestic short code. 
  // If it's domestic, shorten it.
  let displayQual = "";
  if (q) {
    if (INTL_TO_DOMESTIC[q]) {
      displayQual = INTL_TO_DOMESTIC[q];
    } else if (!INTERNATIONAL_CODES.includes(q)) {
      displayQual = shortenCategoryName(q);
    }
  }
  
  const parts = [displayCat, displayQual].filter(p => Boolean(p) && p !== '-');
  return parts.join('/');
};
