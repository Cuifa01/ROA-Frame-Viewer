import type { Expr, GmlProgram, Stmt } from './gml/ast';
import { gmlBool, toNum, type GmlVM } from './gml/evaluator';
import { ALL_ROA_CONSTANTS } from './roaConstants';

export type FormTriggerSpec =
  | { kind: 'var'; varName: string; value: number; isBool: boolean; key: string; label: string; triggerDesc: string }
  | { kind: 'synced_var'; value: number; key: string; label: string; triggerDesc: string }
  | { kind: 'player_color'; value: number; key: string; label: string; triggerDesc: string };

const ATTACK_DEF_CALLS = new Set([
  'set_attack_value',
  'set_window_value',
  'set_hitbox_value',
  'set_num_hitboxes',
]);

const IGNORED_IDENT_NAMES = new Set([
  'true',
  'false',
  'noone',
  'self',
  'other',
  'all',
  'global',
  'player',
  'undefined',
  'pi',
]);

function stmtContainsAttackDef(stmt: Stmt | null): boolean {
  if (!stmt) return false;
  switch (stmt.kind) {
    case 'expr':
      return exprContainsAttackDef(stmt.expr);
    case 'block':
      return stmt.body.some((s) => stmtContainsAttackDef(s));
    case 'if':
      return stmtContainsAttackDef(stmt.consequent) || stmtContainsAttackDef(stmt.alternate);
    case 'while':
    case 'do_until':
    case 'repeat':
    case 'with':
      return stmtContainsAttackDef(stmt.body);
    case 'for':
      return stmtContainsAttackDef(stmt.body);
    case 'switch':
      return stmt.cases.some((c) => c.body.some((s) => stmtContainsAttackDef(s)));
    default:
      return false;
  }
}

function exprContainsAttackDef(expr: Expr | null): boolean {
  if (!expr) return false;
  if (expr.kind === 'call') {
    if (expr.callee.kind === 'ident' && ATTACK_DEF_CALLS.has(expr.callee.name)) {
      return true;
    }
    return expr.args.some((a) => exprContainsAttackDef(a));
  }
  if (expr.kind === 'assign') return exprContainsAttackDef(expr.value);
  if (expr.kind === 'binary') {
    return exprContainsAttackDef(expr.left) || exprContainsAttackDef(expr.right);
  }
  if (expr.kind === 'ternary') {
    return exprContainsAttackDef(expr.consequent) || exprContainsAttackDef(expr.alternate);
  }
  return false;
}

function collectLocalVars(stmts: Stmt[], out: Set<string>): void {
  for (const s of stmts) {
    if (s.kind === 'var') {
      for (const d of s.decls) out.add(d.name);
    } else if (s.kind === 'block') {
      collectLocalVars(s.body, out);
    } else if (s.kind === 'if') {
      collectLocalVars([s.consequent], out);
      if (s.alternate) collectLocalVars([s.alternate], out);
    } else if (s.kind === 'for') {
      if (s.init) collectLocalVars([s.init], out);
      collectLocalVars([s.body], out);
    } else if (s.kind === 'while' || s.kind === 'do_until' || s.kind === 'repeat' || s.kind === 'with') {
      collectLocalVars([s.body], out);
    } else if (s.kind === 'switch') {
      for (const c of s.cases) collectLocalVars(c.body, out);
    }
  }
}

function evalSimpleNumExpr(expr: Expr, baseVm: GmlVM): number | null {
  if (expr.kind === 'number') return expr.value;
  if (expr.kind === 'unary' && expr.op === '-') {
    const v = evalSimpleNumExpr(expr.arg, baseVm);
    return v !== null ? -v : null;
  }
  if (expr.kind === 'ident') {
    if (expr.name === 'true') return 1;
    if (expr.name === 'false') return 0;
    if (Object.prototype.hasOwnProperty.call(ALL_ROA_CONSTANTS, expr.name)) {
      return ALL_ROA_CONSTANTS[expr.name];
    }
  }
  if (expr.kind === 'member' && expr.object.kind === 'ident') {
    const en = baseVm.enums.get(expr.object.name);
    if (en && Object.prototype.hasOwnProperty.call(en, expr.property)) {
      return en[expr.property];
    }
  }
  return null;
}

function isCallTo(expr: Expr, fnName: string): boolean {
  return expr.kind === 'call' && expr.callee.kind === 'ident' && expr.callee.name === fnName;
}

function isCandidateIdent(name: string, locals: Set<string>): boolean {
  if (!name || locals.has(name) || IGNORED_IDENT_NAMES.has(name)) return false;
  if (Object.prototype.hasOwnProperty.call(ALL_ROA_CONSTANTS, name)) return false;
  return true;
}

function makeVarTrigger(varName: string, value: number, isBool: boolean): FormTriggerSpec {
  const key = `var:${varName}=${value}`;
  const label = isBool ? (value ? varName : `!${varName}`) : `${varName} = ${value}`;
  const triggerDesc = `${varName} = ${value}`;
  return { kind: 'var', varName, value, isBool, key, label, triggerDesc };
}

function makeSyncedVarTrigger(value: number): FormTriggerSpec {
  return {
    kind: 'synced_var',
    value,
    key: `synced_var=${value}`,
    label: `synced_var = ${value}`,
    triggerDesc: `get_synced_var(player) == ${value}`,
  };
}

function makePlayerColorTrigger(value: number): FormTriggerSpec {
  return {
    kind: 'player_color',
    value,
    key: `player_color=${value}`,
    label: `alt = ${value}`,
    triggerDesc: `get_player_color(player) == ${value}`,
  };
}

/**
 * Extracts candidate trigger specs from an `if (cond)` expression.
 * For OR chains like `alt_cur == 8 || alt_cur == 10 || alt_cur == 17`, keeps only the first
 * representative value per variable so we don't spawn redundant identical forms.
 */
function extractTriggersFromCond(
  cond: Expr,
  locals: Set<string>,
  baseVm: GmlVM,
  out: Map<string, FormTriggerSpec>,
  seenOrVars = new Set<string>(),
  negated = false,
): void {
  if (cond.kind === 'unary' && (cond.op === '!' || cond.op === 'not')) {
    extractTriggersFromCond(cond.arg, locals, baseVm, out, seenOrVars, !negated);
    return;
  }

  if (cond.kind === 'ident') {
    if (!isCandidateIdent(cond.name, locals)) return;
    const baseTruthy = gmlBool(baseVm.getVar(cond.name));
    const targetVal = negated ? 0 : 1;
    // Always consider flipping away from base default
    if ((targetVal === 1 && !baseTruthy) || (targetVal === 0 && baseTruthy)) {
      const trig = makeVarTrigger(cond.name, targetVal, true);
      out.set(trig.key, trig);
    }
    return;
  }

  if (cond.kind === 'binary') {
    const op = cond.op;
    if (op === '&&' || op === 'and') {
      extractTriggersFromCond(cond.left, locals, baseVm, out, seenOrVars, negated);
      extractTriggersFromCond(cond.right, locals, baseVm, out, seenOrVars, negated);
      return;
    }
    if (op === '||' || op === 'or') {
      // Only take one representative numeric equality per variable across an OR-chain
      const orVars = new Set<string>(seenOrVars);
      extractTriggersFromCond(cond.left, locals, baseVm, out, orVars, negated);
      extractTriggersFromCond(cond.right, locals, baseVm, out, orVars, negated);
      return;
    }
    if (op === '==' || op === '!=') {
      const isEq = negated ? op === '!=' : op === '==';
      if (!isEq) return;

      const tryPair = (lhs: Expr, rhs: Expr) => {
        const num = evalSimpleNumExpr(rhs, baseVm);
        if (num === null) return false;

        if (lhs.kind === 'ident' && isCandidateIdent(lhs.name, locals)) {
          const baseVal = toNum(baseVm.getVar(lhs.name), 0);
          if (num === baseVal) return true;
          if (seenOrVars.has(`var:${lhs.name}`)) return true;
          seenOrVars.add(`var:${lhs.name}`);
          const isBool = num === 1 && baseVal === 0 && /^(is_|has_|in_|use_|enable_)/i.test(lhs.name);
          const trig = makeVarTrigger(lhs.name, num, isBool);
          out.set(trig.key, trig);
          return true;
        }
        if (isCallTo(lhs, 'get_synced_var')) {
          if (num === 0) return true;
          if (seenOrVars.has('synced_var')) return true;
          seenOrVars.add('synced_var');
          const trig = makeSyncedVarTrigger(num);
          out.set(trig.key, trig);
          return true;
        }
        if (isCallTo(lhs, 'get_player_color')) {
          if (num === 0) return true;
          if (seenOrVars.has('player_color')) return true;
          seenOrVars.add('player_color');
          const trig = makePlayerColorTrigger(num);
          out.set(trig.key, trig);
          return true;
        }
        return false;
      };

      if (!tryPair(cond.left, cond.right)) {
        tryPair(cond.right, cond.left);
      }
    }
  }
}

/**
 * Generically analyzes parsed attack ASTs to find character-wide conditional form/Stand/mode
 * branches (e.g., `if (is_the_world)`, `if (get_synced_var(player) == 15005)`, `if (stance == 1)`).
 * Zero hardcoding of character or variable names.
 */
export function detectFormTriggers(
  attackPrograms: Array<{ path: string; program: GmlProgram }>,
  baseVm: GmlVM,
  maxForms = 6,
): FormTriggerSpec[] {
  const triggerByKey = new Map<string, FormTriggerSpec>();
  const filesByKey = new Map<string, Set<string>>();

  const recordTrigger = (spec: FormTriggerSpec, filePath: string) => {
    if (!triggerByKey.has(spec.key)) {
      triggerByKey.set(spec.key, spec);
    }
    let set = filesByKey.get(spec.key);
    if (!set) {
      set = new Set();
      filesByKey.set(spec.key, set);
    }
    set.add(filePath);
  };

  for (const { path, program } of attackPrograms) {
    const locals = new Set<string>();
    collectLocalVars(program.main, locals);
    const fileTriggers = new Map<string, FormTriggerSpec>();

    const walkStmt = (stmt: Stmt) => {
      if (stmt.kind === 'block') {
        for (const s of stmt.body) walkStmt(s);
        return;
      }
      if (stmt.kind === 'if') {
        const hasDef = stmtContainsAttackDef(stmt.consequent) || stmtContainsAttackDef(stmt.alternate);
        if (hasDef) {
          extractTriggersFromCond(stmt.cond, locals, baseVm, fileTriggers);
          // Also check if consequent/alternate contain nested ifs (e.g. else-if chains)
          walkStmt(stmt.consequent);
          if (stmt.alternate) walkStmt(stmt.alternate);
        }
        return;
      }
      if (stmt.kind === 'switch') {
        const disc = stmt.discriminant;
        const anyDef = stmt.cases.some((c) => c.body.some((s) => stmtContainsAttackDef(s)));
        if (!anyDef) return;
        for (const c of stmt.cases) {
          if (!c.test || !c.body.some((s) => stmtContainsAttackDef(s))) continue;
          const num = evalSimpleNumExpr(c.test, baseVm);
          if (num === null) continue;
          if (disc.kind === 'ident' && isCandidateIdent(disc.name, locals)) {
            const baseVal = toNum(baseVm.getVar(disc.name), 0);
            if (num !== baseVal) {
              const trig = makeVarTrigger(disc.name, num, false);
              fileTriggers.set(trig.key, trig);
            }
          } else if (isCallTo(disc, 'get_synced_var') && num !== 0) {
            const trig = makeSyncedVarTrigger(num);
            fileTriggers.set(trig.key, trig);
          } else if (isCallTo(disc, 'get_player_color') && num !== 0) {
            const trig = makePlayerColorTrigger(num);
            fileTriggers.set(trig.key, trig);
          }
        }
      }
    };

    for (const s of program.main) {
      walkStmt(s);
    }

    for (const spec of fileTriggers.values()) {
      recordTrigger(spec, path);
    }
  }

  // Keep triggers that affect at least 2 distinct attack files (character-wide form/Stand/skin)
  const ranked = Array.from(triggerByKey.values())
    .map((spec) => ({ spec, fileCount: filesByKey.get(spec.key)?.size ?? 0 }))
    .filter((entry) => entry.fileCount >= 2)
    .sort((a, b) => b.fileCount - a.fileCount || a.spec.key.localeCompare(b.spec.key));

  return ranked.slice(0, maxForms).map((r) => r.spec);
}

/** Strips GML `//` line comments and `/* ... *\/` block comments while preserving string literals. */
export function stripGmlComments(code: string): string {
  let out = '';
  let i = 0;
  const n = code.length;
  while (i < n) {
    const ch = code[i];
    if (ch === '"' || ch === "'") {
      const q = ch;
      out += ch;
      i++;
      while (i < n) {
        const c = code[i];
        out += c;
        i++;
        if (c === '\\' && i < n) {
          out += code[i];
          i++;
        } else if (c === q) {
          break;
        }
      }
    } else if (ch === '/' && code[i + 1] === '/') {
      while (i < n && code[i] !== '\n') i++;
    } else if (ch === '/' && code[i + 1] === '*') {
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

export interface DiscoveredAltSprite {
  spriteKey: string;
  spriteName: string;
  sourceFile: string;
}

const ALT_SPRITE_SCRIPT_FILES = [
  'scripts/set_attack.gml',
  'scripts/attack_update.gml',
  'scripts/animation.gml',
];

/**
 * Extracts alternate AG_SPRITE / AG_AIR_SPRITE assignments for attacks from dynamic scripts
 * (set_attack.gml, attack_update.gml, animation.gml) and unreached branches inside each attack file.
 * Comments are stripped first so commented-out dead code is never picked up.
 */
export function extractScriptAltSprites(
  dynamicScriptsMap: Record<string, string>,
  attackSourcesByConst: Map<string, { sourceFile: string; rawSource: string }>,
): Map<string, DiscoveredAltSprite[]> {
  const result = new Map<string, DiscoveredAltSprite[]>();

  const addCandidate = (atkConst: string, spriteName: string, sourceFile: string) => {
    const key = spriteName.trim().toLowerCase();
    if (!key) return;
    let list = result.get(atkConst);
    if (!list) {
      list = [];
      result.set(atkConst, list);
    }
    if (!list.some((x) => x.spriteKey === key)) {
      list.push({ spriteKey: key, spriteName: spriteName.trim(), sourceFile });
    }
  };

  const explicitRe =
    /\bset_attack_value\s*\(\s*(AT_[A-Z0-9_]+)\s*,\s*(?:AG_SPRITE|AG_AIR_SPRITE)\s*,\s*sprite_get\s*\(\s*["']([^"']+)["']\s*\)\s*\)/gi;

  // 1. Scan dynamic scripts (set_attack.gml, attack_update.gml, animation.gml)
  for (const scriptPath of ALT_SPRITE_SCRIPT_FILES) {
    const raw = dynamicScriptsMap[scriptPath];
    if (!raw) continue;
    const clean = stripGmlComments(raw);

    let m: RegExpExecArray | null;
    explicitRe.lastIndex = 0;
    while ((m = explicitRe.exec(clean)) !== null) {
      addCandidate(m[1].toUpperCase(), m[2], scriptPath);
    }

    // Also scan scoped `case AT_XXX:` / `if (... attack == AT_XXX ...)` blocks calling `set_attack_value(attack, AG_SPRITE, sprite_get("..."))`
    const lines = clean.split(/\r?\n/);
    let currentScopedAtk: string | null = null;
    let braceDepthSinceScope = 0;
    const scopedRe =
      /\bset_attack_value\s*\(\s*attack\s*,\s*(?:AG_SPRITE|AG_AIR_SPRITE)\s*,\s*sprite_get\s*\(\s*["']([^"']+)["']\s*\)\s*\)/gi;

    for (const line of lines) {
      const caseMatch = line.match(/\bcase\s+(AT_[A-Z0-9_]+)\s*:/i);
      if (caseMatch) {
        currentScopedAtk = caseMatch[1].toUpperCase();
        braceDepthSinceScope = 0;
      } else {
        const ifAtkMatch = line.match(/\bif\b[^;{]*\battack\s*==?\s*(AT_[A-Z0-9_]+)/i);
        if (ifAtkMatch) {
          currentScopedAtk = ifAtkMatch[1].toUpperCase();
          braceDepthSinceScope = 0;
        }
      }

      if (currentScopedAtk) {
        scopedRe.lastIndex = 0;
        let sm: RegExpExecArray | null;
        while ((sm = scopedRe.exec(line)) !== null) {
          addCandidate(currentScopedAtk, sm[1], scriptPath);
        }

        const opens = (line.match(/\{/g) ?? []).length;
        const closes = (line.match(/\}/g) ?? []).length;
        braceDepthSinceScope += opens - closes;
        if (/\bbreak\b/.test(line) || braceDepthSinceScope < 0) {
          currentScopedAtk = null;
          braceDepthSinceScope = 0;
        }
      }
    }
  }

  // 2. Scan each attack's own raw source for unreached conditional AG_SPRITE overrides
  // (e.g. a single-move `if (special_state) set_attack_value(atk, AG_SPRITE, sprite_get("..."))`)
  const anyAgSpriteRe =
    /\bset_attack_value\s*\(\s*([^,\s]+)\s*,\s*AG_SPRITE\s*,\s*sprite_get\s*\(\s*["']([^"']+)["']\s*\)\s*\)/gi;
  const constsPerFile = new Map<string, number>();
  for (const info of attackSourcesByConst.values()) {
    constsPerFile.set(info.sourceFile, (constsPerFile.get(info.sourceFile) ?? 0) + 1);
  }
  for (const [atkConst, info] of attackSourcesByConst.entries()) {
    const clean = stripGmlComments(info.rawSource);
    const sharedFile = (constsPerFile.get(info.sourceFile) ?? 1) > 1;
    anyAgSpriteRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = anyAgSpriteRe.exec(clean)) !== null) {
      const targetArg = m[1].trim().toUpperCase();
      if (targetArg.startsWith('AT_')) {
        if (targetArg === atkConst) {
          addCandidate(atkConst, m[2], info.sourceFile);
        }
      } else if (!sharedFile) {
        addCandidate(atkConst, m[2], info.sourceFile);
      }
    }
  }

  return result;
}
