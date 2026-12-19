import type { DynamicScriptSnippet } from './types';

export const DYNAMIC_SCRIPT_FILES = [
  'scripts/attack_update.gml',
  'scripts/set_attack.gml',
  'scripts/hit_player.gml',
  'scripts/got_hit.gml',
  'scripts/hitbox_init.gml',
  'scripts/hitbox_update.gml',
  'scripts/update.gml',
];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Extracts code blocks from dynamic RoA scripts (attack_update.gml, set_attack.gml, etc.)
 * that reference a given attack constant like `AT_FSTRONG` or `AT_NSPECIAL`.
 */
export function extractDynamicSnippets(
  atkConst: string,
  scriptsByPath: Record<string, string>,
): DynamicScriptSnippet[] {
  if (!atkConst || !atkConst.startsWith('AT_')) return [];

  const snippets: DynamicScriptSnippet[] = [];
  const tokenRe = new RegExp(`\\b${escapeRegExp(atkConst)}\\b`);

  for (const file of DYNAMIC_SCRIPT_FILES) {
    const content = scriptsByPath[file];
    if (!content || !tokenRe.test(content)) continue;

    const lines = content.split(/\r?\n/);
    const covered = new Set<number>();

    for (let i = 0; i < lines.length; i++) {
      if (covered.has(i)) continue;
      const line = lines[i];
      // Skip pure comments
      const stripped = line.replace(/\/\/.*$/, '');
      if (!tokenRe.test(stripped)) continue;

      let start = i;
      let end = i;

      // Case 1: switch `case AT_...:` block
      if (/^\s*case\s+/.test(stripped)) {
        end = i;
        let braceDepth = 0;
        for (let j = i + 1; j < Math.min(lines.length, i + 140); j++) {
          const l = lines[j].replace(/\/\/.*$/, '');
          for (const ch of l) {
            if (ch === '{') braceDepth++;
            else if (ch === '}') braceDepth--;
          }
          end = j;
          if (braceDepth < 0) {
            end = j - 1;
            break;
          }
          if (braceDepth === 0 && /^\s*(break\b|case\b|default\s*:)/.test(l)) {
            if (/^\s*(case\b|default\s*:)/.test(l)) {
              end = j - 1;
            }
            break;
          }
        }
      } else {
        // Case 2: `if (...) { ... }` block or surrounding context
        // Look ahead on same or next line for opening brace
        let openIdx = -1;
        if (stripped.includes('{')) {
          openIdx = i;
        } else if (i + 1 < lines.length && lines[i + 1].trim().startsWith('{')) {
          openIdx = i + 1;
        }

        if (openIdx >= 0) {
          let depth = 0;
          let seenOpen = false;
          for (let j = openIdx; j < Math.min(lines.length, openIdx + 140); j++) {
            const l = lines[j].replace(/\/\/.*$/, '');
            for (const ch of l) {
              if (ch === '{') {
                depth++;
                seenOpen = true;
              } else if (ch === '}') {
                depth--;
              }
            }
            end = j;
            if (seenOpen && depth <= 0) break;
          }
        } else {
          start = Math.max(0, i - 2);
          end = Math.min(lines.length - 1, i + 6);
        }
      }

      // Include one preceding comment line if it describes this block
      if (start > 0 && lines[start - 1].trim().startsWith('//')) {
        start--;
      }

      for (let k = start; k <= end; k++) covered.add(k);

      const code = lines.slice(start, end + 1).join('\n').trimEnd();
      if (code) {
        snippets.push({
          file,
          startLine: start + 1,
          endLine: end + 1,
          code,
        });
      }
    }
  }

  return snippets;
}
