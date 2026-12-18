export type TokenType =
  | 'number'
  | 'string'
  | 'ident'
  | 'keyword'
  | 'op'
  | 'punct'
  | 'define'
  | 'eof';

export interface Token {
  type: TokenType;
  value: string;
  numValue?: number;
  line: number;
  lineStart: boolean;
}

const KEYWORDS = new Set([
  'var',
  'globalvar',
  'if',
  'then',
  'else',
  'for',
  'while',
  'repeat',
  'do',
  'until',
  'with',
  'switch',
  'case',
  'default',
  'break',
  'continue',
  'return',
  'exit',
  'enum',
  'function',
  'and',
  'or',
  'xor',
  'not',
  'div',
  'mod',
  'in',
  'begin',
  'end',
]);

/**
 * Extracts #macro definitions and expands simple identifier macros before lexing.
 */
export function preprocessMacros(source: string): { code: string; macros: Record<string, string> } {
  const macros: Record<string, string> = {};
  const lines = source.split(/\r?\n/);
  const cleanedLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const macroMatch = trimmed.match(/^#macro\s+([A-Za-z_][A-Za-z0-9_]*)\s+(.+)$/);
    if (macroMatch) {
      let body = macroMatch[2];
      // Handle line continuations with trailing backslash
      while (body.trimEnd().endsWith('\\') && i + 1 < lines.length) {
        body = body.trimEnd().slice(0, -1) + ' ' + lines[++i];
      }
      // Strip single-line comment from macro body
      const commentIdx = body.indexOf('//');
      if (commentIdx >= 0) body = body.slice(0, commentIdx);
      macros[macroMatch[1]] = body.trim();
      cleanedLines.push('');
    } else if (/^#(?:region|endregion)\b/i.test(trimmed)) {
      cleanedLines.push('');
    } else {
      cleanedLines.push(line);
    }
  }

  return { code: cleanedLines.join('\n'), macros };
}

export function tokenizeGml(rawSource: string): { tokens: Token[]; macros: Record<string, string> } {
  const { code, macros } = preprocessMacros(rawSource);
  const tokens: Token[] = [];
  const len = code.length;
  let i = 0;
  let line = 1;
  let atLineStart = true;

  const isAlpha = (ch: string) => (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
  const isDigit = (ch: string) => ch >= '0' && ch <= '9';
  const isHex = (ch: string) =>
    isDigit(ch) || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F');
  const isAlnum = (ch: string) => isAlpha(ch) || isDigit(ch);

  const push = (type: TokenType, value: string, numValue?: number) => {
    tokens.push({ type, value, numValue, line, lineStart: atLineStart });
    atLineStart = false;
  };

  while (i < len) {
    const ch = code[i];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\f' || ch === '\uFEFF') {
      i++;
      continue;
    }
    if (ch === '\n') {
      line++;
      atLineStart = true;
      i++;
      continue;
    }

    // Comments
    if (ch === '/' && code[i + 1] === '/') {
      i += 2;
      while (i < len && code[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && code[i + 1] === '*') {
      i += 2;
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') {
          line++;
          atLineStart = true;
        }
        i++;
      }
      if (i < len) i += 2;
      continue;
    }

    // #define directive
    if (ch === '#' && code.slice(i, i + 7).toLowerCase() === '#define' && !isAlnum(code[i + 7] || '')) {
      i += 7;
      while (i < len && (code[i] === ' ' || code[i] === '\t')) i++;
      let name = '';
      while (i < len && isAlnum(code[i])) {
        name += code[i++];
      }
      // Consume optional parameter list or comment on the same #define line
      let rest = '';
      while (i < len && code[i] !== '\n') {
        rest += code[i++];
      }
      // Check if #define foo(a, b) style params exist
      const paramMatch = rest.match(/^\s*\(([^)]*)\)/);
      const paramList = paramMatch ? paramMatch[1].trim() : '';
      push('define', paramList ? `${name}(${paramList})` : name);
      continue;
    }

    // Other preprocessor lines (#region, #pragma, etc.) — skip line if at start of line
    if (ch === '#' && atLineStart) {
      while (i < len && code[i] !== '\n') i++;
      continue;
    }

    // GameMaker hex literal: $RRGGBB
    if (ch === '$' && isHex(code[i + 1] || '')) {
      i++;
      const start = i;
      while (i < len && isHex(code[i])) i++;
      const hex = code.slice(start, i);
      push('number', '$' + hex, parseInt(hex, 16));
      continue;
    }

    // Backtick template strings (GMLive extension: `hello ${expr}`)
    if (ch === '`') {
      i++;
      let str = '';
      while (i < len && code[i] !== '`') {
        if (code[i] === '\\' && i + 1 < len) {
          str += code[i + 1];
          i += 2;
          continue;
        }
        if (code[i] === '$' && code[i + 1] === '{') {
          str += '${';
          i += 2;
          let depth = 1;
          let innerQuote: string | null = null;
          while (i < len && depth > 0) {
            const c = code[i];
            if (innerQuote) {
              if (c === '\\' && i + 1 < len) {
                str += c + code[i + 1];
                i += 2;
                continue;
              }
              if (c === innerQuote) innerQuote = null;
            } else {
              if (c === '"' || c === "'") innerQuote = c;
              else if (c === '{') depth++;
              else if (c === '}') depth--;
            }
            if (c === '\n') line++;
            str += c;
            i++;
          }
          continue;
        }
        if (code[i] === '\n') line++;
        str += code[i++];
      }
      if (i < len && code[i] === '`') i++;
      push('string', str);
      continue;
    }

    // Strings ("..." or '...')
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let str = '';
      while (i < len && code[i] !== quote) {
        if (code[i] === '\\' && i + 1 < len) {
          const next = code[i + 1];
          if (next === 'n') {
            str += '\n';
            i += 2;
            continue;
          }
          if (next === 'r') {
            str += '\r';
            i += 2;
            continue;
          }
          if (next === 't') {
            str += '\t';
            i += 2;
            continue;
          }
          if (next === quote || next === '\\') {
            str += next;
            i += 2;
            continue;
          }
        }
        if (code[i] === '\n') line++;
        str += code[i++];
      }
      if (i < len && code[i] === quote) i++;
      push('string', str);
      continue;
    }

    // Numbers: 0xHEX, 0bBIN, decimals, leading-dot floats (.5)
    if (isDigit(ch) || (ch === '.' && isDigit(code[i + 1] || ''))) {
      const start = i;
      if (ch === '0' && (code[i + 1] === 'x' || code[i + 1] === 'X')) {
        i += 2;
        const hexStart = i;
        while (i < len && (isHex(code[i]) || code[i] === '_')) i++;
        const rawHex = code.slice(hexStart, i).replace(/_/g, '');
        push('number', code.slice(start, i), parseInt(rawHex || '0', 16));
        continue;
      }
      if (ch === '0' && (code[i + 1] === 'b' || code[i + 1] === 'B')) {
        i += 2;
        const binStart = i;
        while (i < len && (code[i] === '0' || code[i] === '1' || code[i] === '_')) i++;
        const rawBin = code.slice(binStart, i).replace(/_/g, '');
        push('number', code.slice(start, i), parseInt(rawBin || '0', 2));
        continue;
      }
      while (i < len && (isDigit(code[i]) || code[i] === '_')) i++;
      if (code[i] === '.' && code[i + 1] !== '.') {
        i++;
        while (i < len && (isDigit(code[i]) || code[i] === '_')) i++;
      }
      if ((code[i] === 'e' || code[i] === 'E') && (isDigit(code[i + 1] || '') || ((code[i + 1] === '+' || code[i + 1] === '-') && isDigit(code[i + 2] || '')))) {
        i++;
        if (code[i] === '+' || code[i] === '-') i++;
        while (i < len && isDigit(code[i])) i++;
      }
      const raw = code.slice(start, i);
      const cleaned = raw.replace(/_/g, '');
      push('number', raw, parseFloat(cleaned));
      continue;
    }

    // Identifiers / keywords
    if (isAlpha(ch)) {
      const start = i;
      while (i < len && isAlnum(code[i])) i++;
      const word = code.slice(start, i);
      if (KEYWORDS.has(word)) {
        if (word === 'begin') {
          push('punct', '{');
        } else if (word === 'end') {
          push('punct', '}');
        } else {
          push('keyword', word);
        }
      } else {
        push('ident', word);
      }
      continue;
    }

    // Multi-char operators
    const two = code.slice(i, i + 2);
    if (
      two === '==' ||
      two === '!=' ||
      two === '<>' ||
      two === '<=' ||
      two === '>=' ||
      two === '&&' ||
      two === '||' ||
      two === '^^' ||
      two === '++' ||
      two === '--' ||
      two === '+=' ||
      two === '-=' ||
      two === '*=' ||
      two === '/=' ||
      two === '%=' ||
      two === '&=' ||
      two === '|=' ||
      two === '^=' ||
      two === ':=' ||
      two === '<<' ||
      two === '>>'
    ) {
      push('op', two);
      i += 2;
      continue;
    }

    // Single-char punctuation & operators
    if ('(){}[],;:.?'.includes(ch)) {
      push('punct', ch);
      i++;
      continue;
    }
    if ('+-*/%=<>!&|^~@#'.includes(ch)) {
      push('op', ch);
      i++;
      continue;
    }

    // Unknown character: skip safely
    i++;
  }

  tokens.push({ type: 'eof', value: '', line, lineStart: true });
  return { tokens, macros };
}
