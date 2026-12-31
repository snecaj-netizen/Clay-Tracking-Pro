import { CartridgeType } from '../types';

export const LEAD_NUMBER_OPTIONS = [
  '9 1/2',
  '9',
  '8 1/2',
  '8',
  '7 1/2',
  '7 1/4',
  '7',
] as const;

export function normalizeLeadNumber(raw: unknown): string {
  const s = String(raw ?? '')
    .trim()
    .replace(/½/g, '1/2')
    .replace(/¼/g, '1/4')
    .replace(/¾/g, '3/4')
    .replace(/,/g, '.')
    .replace(/\s+/g, ' ');

  if (!s) return '';
  if (s === '9.5' || s === '9 1/2' || s === '91/2') return '9 1/2';
  if (s === '8.5' || s === '8 1/2' || s === '81/2') return '8 1/2';
  if (s === '7.5' || s === '7 1/2' || s === '71/2') return '7 1/2';
  if (s === '7.25' || s === '7 1/4' || s === '71/4') return '7 1/4';
  if (s === '9.0') return '9';
  if (s === '8.0') return '8';
  if (s === '7.0') return '7';
  return s;
}

export function normalizeCartridgeText(raw: unknown): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function compactCartridgeText(raw: unknown): string {
  return normalizeCartridgeText(raw).replace(/\s+/g, '');
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function areStringsClose(aNorm: string, bNorm: string, aCompact: string, bCompact: string): boolean {
  if (!aCompact || !bCompact) return false;
  if (aCompact === bCompact) return true;
  if (aCompact.length >= 3 && bCompact.length >= 3) {
    if (aCompact.includes(bCompact) || bCompact.includes(aCompact)) return true;
  }
  const minLen = Math.min(aCompact.length, bCompact.length);
  const maxLen = Math.max(aCompact.length, bCompact.length);
  if (minLen >= 4 && maxLen - minLen <= 2) {
    const dist = levenshtein(aCompact, bCompact);
    if (dist <= (minLen >= 7 ? 2 : 1)) return true;
  }
  const tokensA = aNorm.split(' ').filter((t) => t.length >= 2);
  const tokensB = bNorm.split(' ').filter((t) => t.length >= 2);
  if (tokensA.length > 0 && tokensB.length > 0) {
    const shared = tokensA.filter((t) => tokensB.includes(t)).length;
    if (shared / Math.max(tokensA.length, tokensB.length) >= 0.5) return true;
  }
  return false;
}

export interface CartridgeDuplicateResult {
  exactMatch: CartridgeType | null;
  similarMatches: CartridgeType[];
}

export function findCartridgeDuplicates(
  input: { producer: string; model: string; leadNumber: string; grams?: number | null },
  allTypes: CartridgeType[],
  excludeId?: string | null
): CartridgeDuplicateResult {
  const prodNorm = normalizeCartridgeText(input.producer);
  const prodCompact = compactCartridgeText(input.producer);
  const modelNorm = normalizeCartridgeText(input.model);
  const modelCompact = compactCartridgeText(input.model);
  const leadNorm = normalizeLeadNumber(input.leadNumber);
  const gramsVal = input.grams && Number(input.grams) > 0 ? Number(input.grams) : null;

  if (!prodCompact && !modelCompact) {
    return { exactMatch: null, similarMatches: [] };
  }

  let exactMatch: CartridgeType | null = null;
  const scoredSimilar: Array<{ item: CartridgeType; score: number }> = [];

  for (const ct of allTypes) {
    if (excludeId && ct.id === excludeId) continue;

    const ctProdNorm = normalizeCartridgeText(ct.producer);
    const ctProdCompact = compactCartridgeText(ct.producer);
    const ctModelNorm = normalizeCartridgeText(ct.model);
    const ctModelCompact = compactCartridgeText(ct.model);
    const ctLeadNorm = normalizeLeadNumber(ct.leadNumber);
    const ctGramsVal = ct.grams && Number(ct.grams) > 0 ? Number(ct.grams) : null;

    const sameProducer = Boolean(prodCompact && ctProdCompact && prodCompact === ctProdCompact);
    const sameModel = Boolean(modelCompact && ctModelCompact && modelCompact === ctModelCompact);
    const sameLead = Boolean(leadNorm && ctLeadNorm && leadNorm === ctLeadNorm);
    const sameGrams = gramsVal === ctGramsVal;

    if (sameProducer && sameModel && sameLead && sameGrams) {
      exactMatch = ct;
      break;
    }

    if (!prodCompact || !modelCompact) continue;

    const prodClose = areStringsClose(prodNorm, ctProdNorm, prodCompact, ctProdCompact);
    const modelClose = areStringsClose(modelNorm, ctModelNorm, modelCompact, ctModelCompact);

    if (prodClose && modelClose) {
      let score = 0;
      if (sameProducer) score += 3;
      else score += 1;
      if (sameModel) score += 4;
      else score += 2;
      if (sameLead) score += 2;
      if (sameGrams) score += 1;
      scoredSimilar.push({ item: ct, score });
    }
  }

  if (exactMatch) {
    return { exactMatch, similarMatches: [] };
  }

  scoredSimilar.sort((a, b) => b.score - a.score);
  return {
    exactMatch: null,
    similarMatches: scoredSimilar.slice(0, 3).map((s) => s.item),
  };
}
