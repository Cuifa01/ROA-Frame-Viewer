export interface SearchableCharacter {
  id: string;
  numericId: string | null;
  name: string;
  author: string;
  description?: string;
}

function normalizeText(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function compactText(s: string): string {
  return normalizeText(s).replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]+/g, '');
}

/**
 * Scores a character against a user query across:
 * 1. Character name (highest priority — exact, prefix, substring, space-collapsed, multi-token)
 * 2. Author name
 * 3. Numeric Workshop ID / folder ID
 * 4. Description / series keywords from config.ini
 *
 * Returns 0 if no match; higher positive score = stronger relevance.
 */
export function scoreCharacterMatch(item: SearchableCharacter, rawQuery: string): number {
  const qNorm = normalizeText(rawQuery);
  if (!qNorm) return 1;

  const qCompact = compactText(rawQuery);
  const nameNorm = normalizeText(item.name);
  const nameCompact = compactText(item.name);
  const authorNorm = normalizeText(item.author);
  const idNorm = normalizeText(item.id);
  const numId = item.numericId ?? '';
  const descNorm = normalizeText(item.description ?? '');

  // Strong direct matches on character name first
  if (nameNorm === qNorm || (qCompact && nameCompact === qCompact)) return 100;
  if (nameNorm.startsWith(qNorm) || (qCompact && nameCompact.startsWith(qCompact))) return 85;
  if (nameNorm.includes(qNorm) || (qCompact && nameCompact.includes(qCompact))) return 70;

  // Direct ID match
  if (numId === qNorm || idNorm === qNorm) return 65;
  if ((numId && numId.includes(qNorm)) || idNorm.includes(qNorm)) return 55;

  // Author match
  if (authorNorm && authorNorm.includes(qNorm)) return 45;

  // Multi-token AND match across all fields (handles e.g. "sakuya balanced" or "sans undertale")
  const tokens = qNorm.split(' ').filter(Boolean);
  if (tokens.length > 1) {
    const combined = `${nameNorm} ${authorNorm} ${numId} ${idNorm} ${descNorm}`;
    const combinedCompact = `${nameCompact}${compactText(item.author)}${numId}`;
    const allMatch = tokens.every((tok) => {
      const tc = compactText(tok);
      return combined.includes(tok) || (tc.length > 0 && combinedCompact.includes(tc));
    });
    if (allMatch) {
      const allInName = tokens.every((tok) => nameNorm.includes(tok));
      return allInName ? 68 : 40;
    }
  }

  // Description / series fallback (e.g. "touhou", "hollow knight", "jojo")
  if (descNorm && descNorm.includes(qNorm)) return 25;

  return 0;
}
