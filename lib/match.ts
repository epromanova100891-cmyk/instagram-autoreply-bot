import type { MatchMode } from "./types";

const ENDINGS = [
  "ется",
  "ешься",
  "итесь",
  "ться",
  "ого",
  "его",
  "ому",
  "ему",
  "ами",
  "ями",
  "ешь",
  "ишь",
  "ете",
  "ите",
  "ать",
  "ять",
  "ить",
  "еть",
  "тся",
  "ный",
  "ная",
  "ное",
  "ные",
  "ский",
  "ская",
  "ское",
  "ские",
  "ая",
  "ое",
  "ые",
  "ие",
  "ой",
  "ый",
  "ий",
  "ую",
  "юю",
  "ах",
  "ях",
  "ов",
  "ев",
  "ам",
  "ям",
  "ом",
  "ем",
  "ка",
  "ки",
  "ку",
  "ке",
  "кой",
  "ся",
  "ал",
  "ла",
  "ли",
  "а",
  "я",
  "у",
  "ю",
  "е",
  "и",
  "ы",
  "о",
];

export type MatchOptions = {
  mode: MatchMode;
  tolerant: boolean;
};

export function normalizeMatchText(value: string): string {
  return value
    .toLocaleLowerCase("ru-RU")
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenize(value: string): string[] {
  const normalized = normalizeMatchText(value);
  return normalized ? normalized.split(" ") : [];
}

/**
 * Edit budget scaled to keyword length.
 * Words of 4–5 characters allow one edit (`гайд`, `хочу`, `отдых`).
 * Words of 6 characters allow one edit (`пхукет`: a swap or a missing letter).
 * Words of 7+ characters allow two edits (`зимовка`).
 * Shorter words stay exact so unrelated scraps do not match.
 */
export function editBudget(length: number): number {
  if (length <= 3) return 0;
  if (length <= 6) return 1;
  return 2;
}

export function damerauLevenshtein(left: string, right: string, limit = Number.POSITIVE_INFINITY): number {
  const a = [...left];
  const b = [...right];
  const n = a.length;
  const m = b.length;
  if (Math.abs(n - m) > limit) return limit + 1;
  const rows: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 0; i <= n; i += 1) rows[i][0] = i;
  for (let j = 0; j <= m; j += 1) rows[0][j] = j;
  for (let i = 1; i <= n; i += 1) {
    let rowMin = rows[i][0];
    for (let j = 1; j <= m; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, rows[i - 2][j - 2] + 1);
      }
      rows[i][j] = best;
      if (best < rowMin) rowMin = best;
    }
    if (rowMin > limit) return limit + 1;
  }
  return rows[n][m];
}

function stemsOf(word: string): Set<string> {
  const stems = new Set<string>([word]);
  for (const ending of ENDINGS) {
    if (!word.endsWith(ending)) continue;
    const stem = word.slice(0, -ending.length);
    if (stem.length >= 3) stems.add(stem);
  }
  return stems;
}

function sharesInflection(keyword: string, token: string): boolean {
  if (token.startsWith(keyword)) {
    const suffix = token.slice(keyword.length);
    if (suffix.length > 0 && suffix.length <= 4 && ENDINGS.includes(suffix)) return true;
  }
  const floor = Math.max(3, keyword.length - 2);
  const keywordStems = stemsOf(keyword);
  for (const stem of stemsOf(token)) {
    if (stem.length >= floor && keywordStems.has(stem)) return true;
  }
  return false;
}

function fuzzyToken(keyword: string, token: string): boolean {
  const budget = editBudget(keyword.length);
  if (budget === 0 || token.length < 4) return false;
  if (token[0] !== keyword[0]) return false;
  if (Math.abs(token.length - keyword.length) > budget) return false;
  return damerauLevenshtein(keyword, token, budget) <= budget;
}

export function tokenMatchesKeyword(keyword: string, token: string): boolean {
  if (!keyword || !token) return false;
  if (keyword === token) return true;
  if (sharesInflection(keyword, token)) return true;
  return fuzzyToken(keyword, token);
}

export function textMatchesKeyword(text: string, keyword: string, options: MatchOptions): boolean {
  const rawKeyword = keyword.trim();
  if (!rawKeyword) return false;
  if (!options.tolerant) {
    if (options.mode === "exact") return text.trim() === rawKeyword;
    return text.includes(rawKeyword);
  }

  const normalizedKeyword = normalizeMatchText(rawKeyword);
  if (!normalizedKeyword) return false;
  const normalizedText = normalizeMatchText(text);
  if (!normalizedText) return false;

  if (options.mode === "exact") {
    return tokenMatchesKeyword(normalizedKeyword, normalizedText);
  }

  if (normalizedText === normalizedKeyword) return true;
  return tokenize(normalizedText).some((token) => tokenMatchesKeyword(normalizedKeyword, token));
}

export function textMatchesKeywords(text: string, keywords: string[], options: MatchOptions): boolean {
  return keywords.some((keyword) => textMatchesKeyword(text, keyword, options));
}
