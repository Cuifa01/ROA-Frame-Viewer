import type { Expr, GmlProgram, Stmt } from './ast';
import { ALL_ROA_CONSTANTS } from '../roaConstants';

export interface RoaRef {
  __roaRef: 'sprite' | 'asset' | 'sound' | 'ds_list' | 'ds_map' | 'ds_grid';
  name: string;
  id?: number;
}

export type GmlValue =
  | number
  | string
  | boolean
  | null
  | undefined
  | RoaRef
  | GmlValue[]
  | Record<string, unknown>;

export function isRoaRef(v: unknown): v is RoaRef {
  return typeof v === 'object' && v !== null && '__roaRef' in v;
}

export function extractSpriteRefName(v: unknown): { kind: 'sprite' | 'asset'; name: string } | null {
  if (isRoaRef(v) && (v.__roaRef === 'sprite' || v.__roaRef === 'asset')) {
    return { kind: v.__roaRef, name: v.name };
  }
  if (typeof v === 'string' && v.length > 0) {
    return { kind: 'sprite', name: v };
  }
  return null;
}

export function toNum(v: unknown, fallback = 0): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : fallback;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

export function isTruthy(v: unknown): boolean {
  if (typeof v === 'number') return v >= 0.5 || v < 0; // In GML: > 0.5 is true; negative refs like -1/-4 are false! Wait: handle standard GML: > 0.5 is true!
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return v.length > 0;
  if (isRoaRef(v)) return true;
  return Boolean(v);
}

/** Strict GML boolean check: numbers > 0.5 are truthy; 0 and negative values (like -1 / noone) are falsy! */
export function gmlBool(v: unknown): boolean {
  if (typeof v === 'number') return v > 0.5;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return v.length > 0;
  if (isRoaRef(v)) return v.name !== 'empty_sprite';
  return Boolean(v);
}

class ReturnSignal {
  constructor(public value: GmlValue) {}
}
class BreakSignal {}
class ContinueSignal {}
class StepLimitError extends Error {
  constructor() {
    super('GML execution step limit reached');
  }
}

export type BuiltinFn = (args: GmlValue[], vm: GmlVM) => GmlValue;

interface ScopeFrame {
  locals: Map<string, GmlValue>;
  args: GmlValue[];
}

export class GmlVM {
  public onInstanceRead?: (vars: Map<string, GmlValue>, name: string) => void;
  public resolveInstance?: (id: GmlValue) => Map<string, GmlValue> | undefined;
  public resolveTargets?: (id: GmlValue) => Map<string, GmlValue>[];
  public instanceVars: Map<string, GmlValue> = new Map();
  public lockedVars: Map<string, GmlValue> = new Map();
  public globalVars: Map<string, GmlValue> = new Map();
  public enums: Map<string, Record<string, number>> = new Map();
  public defines: Map<string, { params: string[]; body: Stmt[] }> = new Map();
  public builtins: Map<string, BuiltinFn> = new Map();
  public warnings: string[] = [];

  private dsLists: Map<number, GmlValue[]> = new Map();
  private dsMaps: Map<number, Map<string, GmlValue>> = new Map();
  private dsGrids: Map<number, { w: number; h: number; data: GmlValue[] }> = new Map();
  private nextDsId = 1;

  // Optional cumulative array/grid budget for repeated preview scripts.
  public allocationLimit = Infinity;
  private reserve(count: number) {
    if (count > this.allocationLimit) throw new StepLimitError();
    this.allocationLimit -= count;
  }

  private steps = 0;
  get stepCount() { return this.steps; }
  private maxSteps = 120_000;
  private callDepth = 0;
  private maxCallDepth = 64;

  constructor(initialBuiltins?: Record<string, BuiltinFn>) {
    // Load RoA built-in constants into instance lookup fallback (not mutating instanceVars directly)
    this.registerCoreBuiltins();
    if (initialBuiltins) {
      for (const [k, fn] of Object.entries(initialBuiltins)) {
        this.builtins.set(k, fn);
      }
    }
  }

  public setBuiltin(name: string, fn: BuiltinFn): void {
    this.builtins.set(name, fn);
  }

  public setVar(name: string, value: GmlValue): void {
    this.instanceVars.set(name, value);
  }

  /** Locks an instance variable to a fixed value (used for multi-form/Stand branch evaluation). */
  public lockVar(name: string, value: GmlValue): void {
    this.lockedVars.set(name, value);
    this.instanceVars.set(name, value);
  }

  public getVar(name: string): GmlValue {
    if (this.lockedVars.has(name)) return this.lockedVars.get(name);
    if (this.instanceVars.has(name)) return this.instanceVars.get(name);
    if (Object.prototype.hasOwnProperty.call(ALL_ROA_CONSTANTS, name)) {
      return ALL_ROA_CONSTANTS[name];
    }
    return undefined;
  }

  public run(program: GmlProgram, opts?: { maxSteps?: number; resetDefines?: boolean }): {
    returnValue: GmlValue;
    hitStepLimit: boolean;
  } {
    this.steps = 0;
    this.maxSteps = opts?.maxSteps ?? 120_000;
    this.callDepth = 0;

    // Register local #define functions from this file (shadows previous file's defines with same name)
    const prevDefines = new Map(this.defines);
    if (opts?.resetDefines) {
      this.defines.clear();
    }
    for (const [name, def] of Object.entries(program.defines)) {
      this.defines.set(name, def);
    }

    const frame: ScopeFrame = { locals: new Map(), args: [] };
    try {
      for (const stmt of program.main) {
        this.execStmt(stmt, frame);
      }
      return { returnValue: undefined, hitStepLimit: false };
    } catch (err) {
      if (err instanceof ReturnSignal) {
        return { returnValue: err.value, hitStepLimit: false };
      }
      if (err instanceof StepLimitError) {
        this.warnings.push('GML step limit reached (possible loop); partial results kept.');
        return { returnValue: undefined, hitStepLimit: true };
      }
      if (err instanceof BreakSignal || err instanceof ContinueSignal) {
        return { returnValue: undefined, hitStepLimit: false };
      }
      this.warnings.push(`GML runtime warning: ${err instanceof Error ? err.message : String(err)}`);
      return { returnValue: undefined, hitStepLimit: false };
    } finally {
      if (opts?.resetDefines) {
        this.defines = prevDefines;
      }
    }
  }

  // Nested scripts share the caller's step and recursion limits.
  public runNested(program: GmlProgram): GmlValue {
    const previous = this.defines;
    this.defines = new Map(Object.entries(program.defines));
    this.defines.set('$event', {params: [], body: program.main});
    try { return this.callDefine('$event', []); }
    finally { this.defines = previous; }
  }

  public callDefine(name: string, args: GmlValue[]): GmlValue {
    const def = this.defines.get(name);
    if (!def) return 0;
    if (this.callDepth >= this.maxCallDepth) {
      return 0;
    }
    this.callDepth++;
    const frame: ScopeFrame = { locals: new Map(), args };
    for (let i = 0; i < def.params.length; i++) {
      frame.locals.set(def.params[i], i < args.length ? args[i] : 0);
    }
    try {
      for (const stmt of def.body) {
        this.execStmt(stmt, frame);
      }
      return 0;
    } catch (err) {
      if (err instanceof ReturnSignal) {
        return err.value;
      }
      throw err;
    } finally {
      this.callDepth--;
    }
  }

  private tick(): void {
    if (++this.steps > this.maxSteps) {
      throw new StepLimitError();
    }
  }

  private execStmt(stmt: Stmt, frame: ScopeFrame): void {
    this.tick();
    switch (stmt.kind) {
      case 'empty':
        return;
      case 'block':
        for (const s of stmt.body) {
          this.execStmt(s, frame);
        }
        return;
      case 'var':
        for (const d of stmt.decls) {
          const val = d.init ? this.evalExpr(d.init, frame) : 0;
          frame.locals.set(d.name, val);
        }
        return;
      case 'expr':
        this.evalExpr(stmt.expr, frame);
        return;
      case 'if':
        if (gmlBool(this.evalExpr(stmt.cond, frame))) {
          this.execStmt(stmt.consequent, frame);
        } else if (stmt.alternate) {
          this.execStmt(stmt.alternate, frame);
        }
        return;
      case 'while':
        while (gmlBool(this.evalExpr(stmt.cond, frame))) {
          this.tick();
          try {
            this.execStmt(stmt.body, frame);
          } catch (err) {
            if (err instanceof BreakSignal) break;
            if (err instanceof ContinueSignal) continue;
            throw err;
          }
        }
        return;
      case 'do_until':
        do {
          this.tick();
          try {
            this.execStmt(stmt.body, frame);
          } catch (err) {
            if (err instanceof BreakSignal) break;
            if (err instanceof ContinueSignal) {
              if (gmlBool(this.evalExpr(stmt.cond, frame))) break;
              continue;
            }
            throw err;
          }
        } while (!gmlBool(this.evalExpr(stmt.cond, frame)));
        return;
      case 'repeat': {
        const n = Math.max(0, Math.min(10_000, Math.floor(toNum(this.evalExpr(stmt.count, frame), 0))));
        for (let i = 0; i < n; i++) {
          this.tick();
          try {
            this.execStmt(stmt.body, frame);
          } catch (err) {
            if (err instanceof BreakSignal) break;
            if (err instanceof ContinueSignal) continue;
            throw err;
          }
        }
        return;
      }
      case 'for':
        if (stmt.init) this.execStmt(stmt.init, frame);
        while (!stmt.cond || gmlBool(this.evalExpr(stmt.cond, frame))) {
          this.tick();
          try {
            this.execStmt(stmt.body, frame);
          } catch (err) {
            if (err instanceof BreakSignal) break;
            if (err instanceof ContinueSignal) {
              if (stmt.update) this.execStmt(stmt.update, frame);
              continue;
            }
            throw err;
          }
          if (stmt.update) this.execStmt(stmt.update, frame);
        }
        return;
      case 'with': {
        const tgt = this.evalExpr(stmt.target, frame);
        const caller = this.instanceVars;
        const targets = this.resolveTargets?.(tgt) ?? (tgt === -1 ? [caller] : []);
        for (const target of targets) {
          const previous = target.get('other');
          this.instanceVars = target;
          target.set('other', caller.get('id') ?? -1);
          let broke = false;
          try {
            this.execStmt(stmt.body, frame);
          } catch (err) {
            if (err instanceof BreakSignal) broke = true;
            else if (!(err instanceof ContinueSignal)) throw err;
          } finally {
            if (previous === undefined) target.delete('other');
            else target.set('other', previous);
            this.instanceVars = caller;
          }
          if (broke) break;
        }
        return;
      }
      case 'switch': {
        const disc = this.evalExpr(stmt.discriminant, frame);
        let startIdx = -1;
        let defaultIdx = -1;
        for (let i = 0; i < stmt.cases.length; i++) {
          const c = stmt.cases[i];
          if (c.test === null) {
            defaultIdx = i;
          } else {
            const testVal = this.evalExpr(c.test, frame);
            if (this.valuesEqual(disc, testVal)) {
              startIdx = i;
              break;
            }
          }
        }
        if (startIdx === -1) startIdx = defaultIdx;
        if (startIdx >= 0) {
          try {
            for (let i = startIdx; i < stmt.cases.length; i++) {
              for (const s of stmt.cases[i].body) {
                this.execStmt(s, frame);
              }
            }
          } catch (err) {
            if (!(err instanceof BreakSignal)) throw err;
          }
        }
        return;
      }
      case 'return':
        throw new ReturnSignal(stmt.value ? this.evalExpr(stmt.value, frame) : undefined);
      case 'break':
        throw new BreakSignal();
      case 'continue':
        throw new ContinueSignal();
      case 'enum': {
        const map: Record<string, number> = {};
        let nextVal = 0;
        for (const m of stmt.members) {
          if (m.value) {
            nextVal = Math.floor(toNum(this.evalExpr(m.value, frame), nextVal));
          }
          map[m.name] = nextVal++;
        }
        this.enums.set(stmt.name, map);
        return;
      }
      case 'func_decl':
        this.defines.set(stmt.name, { params: stmt.params, body: stmt.body });
        return;
    }
  }

  private evalExpr(expr: Expr, frame: ScopeFrame): GmlValue {
    this.tick();
    switch (expr.kind) {
      case 'number':
        return expr.value;
      case 'string':
        return expr.value;
      case 'ident':
        return this.readIdent(expr.name, frame);
      case 'array':
        return expr.elements.map((e) => this.evalExpr(e, frame));
      case 'struct': {
        const obj: Record<string, unknown> = {};
        for (const e of expr.entries) {
          obj[e.key] = this.evalExpr(e.value, frame);
        }
        return obj;
      }
      case 'unary': {
        const v = this.evalExpr(expr.arg, frame);
        switch (expr.op) {
          case '+':
            return toNum(v);
          case '-':
            return -toNum(v);
          case '!':
            return gmlBool(v) ? 0 : 1;
          case '~':
            return ~Math.trunc(toNum(v));
          default:
            return v;
        }
      }
      case 'update': {
        const cur = toNum(this.evalExpr(expr.target, frame), 0);
        const next = expr.op === '++' ? cur + 1 : cur - 1;
        this.writeTarget(expr.target, next, frame);
        return expr.prefix ? next : cur;
      }
      case 'binary':
        return this.evalBinary(expr.op, expr.left, expr.right, frame);
      case 'ternary':
        return gmlBool(this.evalExpr(expr.cond, frame))
          ? this.evalExpr(expr.consequent, frame)
          : this.evalExpr(expr.alternate, frame);
      case 'assign': {
        const rhs = this.evalExpr(expr.value, frame);
        if (expr.op === '=') {
          this.writeTarget(expr.target, rhs, frame);
          return rhs;
        }
        const cur = this.evalExpr(expr.target, frame);
        let res: GmlValue;
        switch (expr.op) {
          case '+=':
            res = typeof cur === 'string' || typeof rhs === 'string'
              ? String(cur ?? '') + String(rhs ?? '')
              : toNum(cur) + toNum(rhs);
            break;
          case '-=':
            res = toNum(cur) - toNum(rhs);
            break;
          case '*=':
            res = toNum(cur) * toNum(rhs);
            break;
          case '/=': {
            const d = toNum(rhs);
            res = d !== 0 ? toNum(cur) / d : 0;
            break;
          }
          case '%=': {
            const d = toNum(rhs);
            res = d !== 0 ? toNum(cur) % d : 0;
            break;
          }
          case '&=':
            res = Math.trunc(toNum(cur)) & Math.trunc(toNum(rhs));
            break;
          case '|=':
            res = Math.trunc(toNum(cur)) | Math.trunc(toNum(rhs));
            break;
          case '^=':
            res = Math.trunc(toNum(cur)) ^ Math.trunc(toNum(rhs));
            break;
          default:
            res = rhs;
        }
        this.writeTarget(expr.target, res, frame);
        return res;
      }
      case 'call':
        return this.evalCall(expr.callee, expr.args, frame);
      case 'index':
        return this.evalIndex(expr, frame);
      case 'member':
        return this.evalMember(expr.object, expr.property, frame);
    }
  }

  private evalBinary(op: string, leftExpr: Expr, rightExpr: Expr, frame: ScopeFrame): GmlValue {
    if (op === '&&') {
      return gmlBool(this.evalExpr(leftExpr, frame)) && gmlBool(this.evalExpr(rightExpr, frame)) ? 1 : 0;
    }
    if (op === '||') {
      return gmlBool(this.evalExpr(leftExpr, frame)) || gmlBool(this.evalExpr(rightExpr, frame)) ? 1 : 0;
    }
    if (op === '^^') {
      return gmlBool(this.evalExpr(leftExpr, frame)) !== gmlBool(this.evalExpr(rightExpr, frame)) ? 1 : 0;
    }

    const l = this.evalExpr(leftExpr, frame);
    const r = this.evalExpr(rightExpr, frame);

    switch (op) {
      case '+':
        if (typeof l === 'string' || typeof r === 'string') {
          return String(l ?? '') + String(r ?? '');
        }
        return toNum(l) + toNum(r);
      case '-':
        return toNum(l) - toNum(r);
      case '*':
        return toNum(l) * toNum(r);
      case '/': {
        const d = toNum(r);
        return d !== 0 ? toNum(l) / d : 0;
      }
      case 'div': {
        const d = toNum(r);
        return d !== 0 ? Math.trunc(toNum(l) / d) : 0;
      }
      case '%':
      case 'mod': {
        const d = toNum(r);
        return d !== 0 ? toNum(l) % d : 0;
      }
      case '==':
        return this.valuesEqual(l, r) ? 1 : 0;
      case '!=':
        return this.valuesEqual(l, r) ? 0 : 1;
      case '<':
        return toNum(l) < toNum(r) ? 1 : 0;
      case '<=':
        return toNum(l) <= toNum(r) ? 1 : 0;
      case '>':
        return toNum(l) > toNum(r) ? 1 : 0;
      case '>=':
        return toNum(l) >= toNum(r) ? 1 : 0;
      case '&':
        return Math.trunc(toNum(l)) & Math.trunc(toNum(r));
      case '|':
        return Math.trunc(toNum(l)) | Math.trunc(toNum(r));
      case '^':
        return Math.trunc(toNum(l)) ^ Math.trunc(toNum(r));
      case '<<':
        return Math.trunc(toNum(l)) << Math.trunc(toNum(r));
      case '>>':
        return Math.trunc(toNum(l)) >> Math.trunc(toNum(r));
      case 'in':
      case 'not_in': {
        const key = String(l ?? '');
        let exists = false;
        if (r === -1) {
          exists = this.instanceVars.has(key) || this.lockedVars.has(key);
        } else if (r && typeof r === 'object' && '__isGlobal' in r) {
          exists = this.globalVars.has(key);
        } else if (r && typeof r === 'object' && !Array.isArray(r) && !isRoaRef(r)) {
          exists = Object.prototype.hasOwnProperty.call(r, key);
        } else if (r !== undefined && r !== null) {
          const inst = r === this.instanceVars.get('id') ? this.instanceVars : this.resolveInstance?.(r);
          if (inst) {
            exists = inst.has(key) || (inst === this.instanceVars && this.lockedVars.has(key));
          }
        }
        return (op === 'in' ? exists : !exists) ? 1 : 0;
      }
      default:
        return 0;
    }
  }

  private valuesEqual(a: GmlValue, b: GmlValue): boolean {
    if (a === b) return true;
    if (isRoaRef(a) && isRoaRef(b)) {
      return a.__roaRef === b.__roaRef && a.name === b.name;
    }
    if (typeof a === 'number' && typeof b === 'number') return a === b;
    if (typeof a === 'string' && typeof b === 'string') return a === b;
    return false;
  }

  private readIdent(name: string, frame: ScopeFrame): GmlValue {
    if (name === 'argument_count') return frame.args.length;
    if (name === 'argument') return frame.args;
    if (name.startsWith('argument')) {
      const idx = Number(name.slice(8));
      if (Number.isInteger(idx) && idx >= 0 && idx <= 15) {
        return idx < frame.args.length ? frame.args[idx] : 0;
      }
    }
    if (frame.locals.has(name)) return frame.locals.get(name);
    if (this.lockedVars.has(name)) return this.lockedVars.get(name);
    this.onInstanceRead?.(this.instanceVars, name);
    if (this.instanceVars.has(name)) return this.instanceVars.get(name);
    if (this.enums.has(name)) return this.enums.get(name);
    if (Object.prototype.hasOwnProperty.call(ALL_ROA_CONSTANTS, name)) {
      return ALL_ROA_CONSTANTS[name];
    }
    if (name === 'global') return { __isGlobal: true };
    if (name === 'self' || name === 'id') return -1;
    // Unknown identifiers in GML evaluate to 0 (safe fallback for uninitialized flags/vars)
    return 0;
  }

  private writeTarget(target: Expr, value: GmlValue, frame: ScopeFrame): void {
    if (target.kind === 'ident') {
      if (frame.locals.has(target.name)) {
        frame.locals.set(target.name, value);
      } else if (!this.lockedVars.has(target.name)) {
        this.instanceVars.set(target.name, value);
      }
      return;
    }
    if (target.kind === 'member') {
      if (target.object.kind === 'ident' && target.object.name === 'global') {
        this.globalVars.set(target.property, value);
        return;
      }
      if (target.object.kind === 'ident' && (target.object.name === 'self' || target.object.name === 'id')) {
        if (!this.lockedVars.has(target.property)) {
          this.instanceVars.set(target.property, value);
        }
        return;
      }
      const obj = this.evalExpr(target.object, frame);
      const instance = this.resolveInstance?.(obj);
      if (instance) {
        instance.set(target.property, value);
        return;
      }
      if (obj && typeof obj === 'object' && !Array.isArray(obj) && !isRoaRef(obj)) {
        (obj as Record<string, unknown>)[target.property] = value;
      }
      return;
    }
    if (target.kind === 'index') {
      const indices = target.indices.map((i) => this.evalExpr(i, frame));
      if (target.accessor === '|') {
        const ref = this.evalExpr(target.object, frame);
        const list = isRoaRef(ref) && ref.id !== undefined ? this.dsLists.get(ref.id) : undefined;
        if (list && indices.length >= 1) list[Math.max(0, Math.trunc(toNum(indices[0])))] = value;
        return;
      }
      if (target.accessor === '?') {
        const ref = this.evalExpr(target.object, frame);
        const map = isRoaRef(ref) && ref.id !== undefined ? this.dsMaps.get(ref.id) : undefined;
        if (map && indices.length >= 1) map.set(String(indices[0]), value);
        return;
      }
      if (target.accessor === '#') {
        const ref = this.evalExpr(target.object, frame);
        const grid = isRoaRef(ref) && ref.id !== undefined ? this.dsGrids.get(ref.id) : undefined;
        if (grid && indices.length >= 2) {
          const gx = Math.trunc(toNum(indices[0]));
          const gy = Math.trunc(toNum(indices[1]));
          if (gx >= 0 && gx < grid.w && gy >= 0 && gy < grid.h) {
            grid.data[gy * grid.w + gx] = value;
          }
        }
        return;
      }
      // Regular 1D/2D array write (auto-create array if undefined/0)
      let arr = this.evalExpr(target.object, frame);
      if (!Array.isArray(arr)) {
        arr = [];
        this.writeTarget(target.object, arr, frame);
      }
      if (indices.length === 1) {
        const idx = Math.max(0, Math.min(50_000, Math.trunc(toNum(indices[0]))));
        arr[idx] = value;
      } else if (indices.length >= 2) {
        const i0 = Math.max(0, Math.min(5_000, Math.trunc(toNum(indices[0]))));
        const i1 = Math.max(0, Math.min(5_000, Math.trunc(toNum(indices[1]))));
        if (!Array.isArray(arr[i0])) arr[i0] = [];
        (arr[i0] as GmlValue[])[i1] = value;
      }
    }
  }

  private evalMember(objExpr: Expr, prop: string, frame: ScopeFrame): GmlValue {
    if (objExpr.kind === 'ident') {
      if (objExpr.name === 'global') {
        return this.globalVars.get(prop) ?? 0;
      }
      if (objExpr.name === 'self' || objExpr.name === 'id') {
        return this.readIdent(prop, frame);
      }
      const en = this.enums.get(objExpr.name);
      if (en && Object.prototype.hasOwnProperty.call(en, prop)) {
        return en[prop];
      }
    }
    const obj = this.evalExpr(objExpr, frame);
    const instance = this.resolveInstance?.(obj);
    if (instance) {
      this.onInstanceRead?.(instance, prop);
      return instance.get(prop) ?? 0;
    }
    if (obj && typeof obj === 'object' && !Array.isArray(obj) && !isRoaRef(obj)) {
      return (obj as Record<string, GmlValue>)[prop] ?? 0;
    }
    return 0;
  }

  private evalIndex(expr: Extract<Expr, { kind: 'index' }>, frame: ScopeFrame): GmlValue {
    const obj = this.evalExpr(expr.object, frame);
    const indices = expr.indices.map((i) => this.evalExpr(i, frame));

    if (expr.accessor === '|') {
      const list = isRoaRef(obj) && obj.id !== undefined ? this.dsLists.get(obj.id) : undefined;
      if (!list || indices.length < 1) return 0;
      return list[Math.trunc(toNum(indices[0]))] ?? 0;
    }
    if (expr.accessor === '?') {
      const map = isRoaRef(obj) && obj.id !== undefined ? this.dsMaps.get(obj.id) : undefined;
      if (!map || indices.length < 1) return undefined;
      return map.get(String(indices[0]));
    }
    if (expr.accessor === '#') {
      const grid = isRoaRef(obj) && obj.id !== undefined ? this.dsGrids.get(obj.id) : undefined;
      if (!grid || indices.length < 2) return 0;
      const gx = Math.trunc(toNum(indices[0]));
      const gy = Math.trunc(toNum(indices[1]));
      if (gx >= 0 && gx < grid.w && gy >= 0 && gy < grid.h) {
        return grid.data[gy * grid.w + gx] ?? 0;
      }
      return 0;
    }
    if (Array.isArray(obj)) {
      if (indices.length === 1) {
        return obj[Math.trunc(toNum(indices[0]))] ?? 0;
      }
      if (indices.length >= 2) {
        const row = obj[Math.trunc(toNum(indices[0]))];
        if (Array.isArray(row)) {
          return row[Math.trunc(toNum(indices[1]))] ?? 0;
        }
      }
    }
    return 0;
  }

  private evalCall(callee: Expr, argExprs: Expr[], frame: ScopeFrame): GmlValue {
    const args = argExprs.map((a) => this.evalExpr(a, frame));
    if (callee.kind === 'ident') {
      const fnName = callee.name;
      // Built-in functions first (unless overridden by local #define? Actually #define helpers should take precedence if same name isn't core RoA setter!)
      const builtin = this.builtins.get(fnName);
      if (builtin) return builtin(args, this);
      if (this.defines.has(fnName)) return this.callDefine(fnName, args);
      // Unknown function (e.g. hit_fx_create, sound_play, init_shader helpers) -> safe 0
      return 0;
    }
    return 0;
  }

  private registerCoreBuiltins(): void {
    const b = this.builtins;

    // Asset / Sprite references
    b.set('sprite_get', (args) => ({ __roaRef: 'sprite', name: String(args[0] ?? '') }));
    b.set('asset_get', (args) => ({ __roaRef: 'asset', name: String(args[0] ?? '') }));
    b.set('sound_get', (args) => ({ __roaRef: 'sound', name: String(args[0] ?? '') }));
    b.set('hit_fx_create', () => 0);

    // Math
    b.set('abs', (a) => Math.abs(toNum(a[0])));
    b.set('floor', (a) => Math.floor(toNum(a[0])));
    b.set('ceil', (a) => Math.ceil(toNum(a[0])));
    b.set('round', (a) => Math.round(toNum(a[0])));
    b.set('sign', (a) => Math.sign(toNum(a[0])));
    b.set('frac', (a) => {
      const n = toNum(a[0]);
      return n - Math.trunc(n);
    });
    b.set('min', (a) => (a.length ? Math.min(...a.map((x) => toNum(x))) : 0));
    b.set('max', (a) => (a.length ? Math.max(...a.map((x) => toNum(x))) : 0));
    b.set('clamp', (a) => Math.max(toNum(a[1]), Math.min(toNum(a[2]), toNum(a[0]))));
    b.set('lerp', (a) => {
      const v0 = toNum(a[0]);
      const v1 = toNum(a[1]);
      return v0 + (v1 - v0) * toNum(a[2]);
    });
    // Workshop scripts often drive recovery velocity with an easing curve.
    b.set('ease_linear', ([from, to, time, duration]) => {
      const total = toNum(duration);
      const t = total > 0 ? Math.max(0, Math.min(1, toNum(time) / total)) : 1;
      return toNum(from) + (toNum(to) - toNum(from)) * t;
    });
    const bounceOut = (t: number): number => {
      if (t < 1 / 2.75) return 7.5625 * t * t;
      if (t < 2 / 2.75) {
        const u = t - 1.5 / 2.75;
        return 7.5625 * u * u + 0.75;
      }
      if (t < 2.5 / 2.75) {
        const u = t - 2.25 / 2.75;
        return 7.5625 * u * u + 0.9375;
      }
      const u = t - 2.625 / 2.75;
      return 7.5625 * u * u + 0.984375;
    };
    const easing: Record<string, (t: number) => number> = {
      quad: t => t * t,
      cube: t => t ** 3,
      cubic: t => t ** 3,
      quart: t => t ** 4,
      quint: t => t ** 5,
      sine: t => 1 - Math.cos(t * Math.PI / 2),
      expo: t => t === 0 ? 0 : 2 ** (10 * (t - 1)),
      circ: t => 1 - Math.sqrt(Math.max(0, 1 - t * t)),
      back: t => {
        const s = 1.70158;
        return t * t * ((s + 1) * t - s);
      },
      bounce: t => 1 - bounceOut(1 - t),
      elastic: t => (t === 0 || t === 1 ? t : -(2 ** (10 * (t - 1))) * Math.sin(((t - 1.075) * 2 * Math.PI) / 0.3)),
    };
    for (const [name, curve] of Object.entries(easing)) {
      for (const mode of ['In', 'Out', 'InOut']) {
        b.set('ease_' + name + mode, ([from, to, time, duration]) => {
          const total = toNum(duration);
          const t = total > 0 ? Math.max(0, Math.min(1, toNum(time) / total)) : 1;
          const ratio = mode === 'In' ? curve(t) : mode === 'Out' ? 1 - curve(1 - t)
            : t < 0.5 ? curve(2 * t) / 2 : 1 - curve(2 - 2 * t) / 2;
          return toNum(from) + (toNum(to) - toNum(from)) * ratio;
        });
      }
    }
    b.set('power', (a) => Math.pow(toNum(a[0]), toNum(a[1])));
    b.set('sqrt', (a) => Math.sqrt(Math.max(0, toNum(a[0]))));
    b.set('sqr', (a) => {
      const n = toNum(a[0]);
      return n * n;
    });
    b.set('exp', (a) => Math.exp(toNum(a[0])));
    b.set('ln', (a) => Math.log(Math.max(1e-9, toNum(a[0]))));
    b.set('log2', (a) => Math.log2(Math.max(1e-9, toNum(a[0]))));
    b.set('log10', (a) => Math.log10(Math.max(1e-9, toNum(a[0]))));
    b.set('sin', (a) => Math.sin(toNum(a[0])));
    b.set('cos', (a) => Math.cos(toNum(a[0])));
    b.set('tan', (a) => Math.tan(toNum(a[0])));
    b.set('dsin', (a) => Math.sin((toNum(a[0]) * Math.PI) / 180));
    b.set('dcos', (a) => Math.cos((toNum(a[0]) * Math.PI) / 180));
    b.set('dtan', (a) => Math.tan((toNum(a[0]) * Math.PI) / 180));
    b.set('arcsin', (a) => Math.asin(Math.max(-1, Math.min(1, toNum(a[0])))));
    b.set('arccos', (a) => Math.acos(Math.max(-1, Math.min(1, toNum(a[0])))));
    b.set('arctan', (a) => Math.atan(toNum(a[0])));
    b.set('arctan2', (a) => Math.atan2(toNum(a[0]), toNum(a[1])));
    b.set('darcsin', (a) => (Math.asin(Math.max(-1, Math.min(1, toNum(a[0])))) * 180) / Math.PI);
    b.set('darccos', (a) => (Math.acos(Math.max(-1, Math.min(1, toNum(a[0])))) * 180) / Math.PI);
    b.set('darctan', (a) => (Math.atan(toNum(a[0])) * 180) / Math.PI);
    b.set('darctan2', (a) => (Math.atan2(toNum(a[0]), toNum(a[1])) * 180) / Math.PI);
    b.set('degtorad', (a) => (toNum(a[0]) * Math.PI) / 180);
    b.set('radtodeg', (a) => (toNum(a[0]) * 180) / Math.PI);
    b.set('lengthdir_x', (a) => toNum(a[0]) * Math.cos((toNum(a[1]) * Math.PI) / 180));
    b.set('lengthdir_y', (a) => -toNum(a[0]) * Math.sin((toNum(a[1]) * Math.PI) / 180));
    b.set('point_distance', (a) => Math.hypot(toNum(a[2]) - toNum(a[0]), toNum(a[3]) - toNum(a[1])));
    b.set('point_direction', (a) => {
      const deg = (Math.atan2(-(toNum(a[3]) - toNum(a[1])), toNum(a[2]) - toNum(a[0])) * 180) / Math.PI;
      return (deg + 360) % 360;
    });
    b.set('angle_difference', (a) => {
      const diff = ((toNum(a[0]) - toNum(a[1]) + 180) % 360 + 360) % 360 - 180;
      return diff;
    });
    b.set('mean', (a) => (a.length ? a.reduce<number>((s, x) => s + toNum(x), 0) / a.length : 0));
    b.set('median', (a) => {
      if (!a.length) return 0;
      const sorted = a.map((x) => toNum(x)).sort((x, y) => x - y);
      return sorted[Math.floor(sorted.length / 2)];
    });
    // Deterministic fallbacks for RNG in static analysis
    b.set('random', (a) => toNum(a[0]) * 0.5);
    b.set('irandom', (a) => Math.floor(toNum(a[0]) * 0.5));
    b.set('random_range', (a) => (toNum(a[0]) + toNum(a[1])) * 0.5);
    b.set('irandom_range', (a) => Math.floor((toNum(a[0]) + toNum(a[1])) * 0.5));
    b.set('choose', (a) => (a.length ? a[0] : 0));

    // Colors (GameMaker BGR packed integer)
    const makeRgb = (a: GmlValue[]) => {
      const r = Math.max(0, Math.min(255, Math.round(toNum(a[0]))));
      const g = Math.max(0, Math.min(255, Math.round(toNum(a[1]))));
      const bl = Math.max(0, Math.min(255, Math.round(toNum(a[2]))));
      return r | (g << 8) | (bl << 16);
    };
    const makeHsv = (a: GmlValue[]) => {
      const h = ((((toNum(a[0]) % 256) + 256) % 256) / 256) * 6;
      const s = Math.max(0, Math.min(1, toNum(a[1]) / 255));
      const v = Math.max(0, Math.min(1, toNum(a[2]) / 255));
      const c = v * s;
      const x = c * (1 - Math.abs((h % 2) - 1));
      const m = v - c;
      let r = 0, g = 0, bl = 0;
      if (h < 1) { r = c; g = x; }
      else if (h < 2) { r = x; g = c; }
      else if (h < 3) { g = c; bl = x; }
      else if (h < 4) { g = x; bl = c; }
      else if (h < 5) { r = x; bl = c; }
      else { r = c; bl = x; }
      return Math.round((r + m) * 255) | (Math.round((g + m) * 255) << 8) | (Math.round((bl + m) * 255) << 16);
    };
    const mergeCol = (a: GmlValue[]) => {
      const c1 = Math.trunc(toNum(a[0]));
      const c2 = Math.trunc(toNum(a[1]));
      const t = Math.max(0, Math.min(1, toNum(a[2])));
      const r = Math.round((c1 & 0xff) + ((c2 & 0xff) - (c1 & 0xff)) * t);
      const g = Math.round(((c1 >> 8) & 0xff) + (((c2 >> 8) & 0xff) - ((c1 >> 8) & 0xff)) * t);
      const bl = Math.round(((c1 >> 16) & 0xff) + (((c2 >> 16) & 0xff) - ((c1 >> 16) & 0xff)) * t);
      return r | (g << 8) | (bl << 16);
    };
    b.set('make_color_rgb', makeRgb);
    b.set('make_colour_rgb', makeRgb);
    b.set('make_color_hsv', makeHsv);
    b.set('make_colour_hsv', makeHsv);
    b.set('merge_color', mergeCol);
    b.set('merge_colour', mergeCol);
    b.set('color_get_red', (a) => Math.trunc(toNum(a[0])) & 0xff);
    b.set('colour_get_red', (a) => Math.trunc(toNum(a[0])) & 0xff);
    b.set('color_get_green', (a) => (Math.trunc(toNum(a[0])) >> 8) & 0xff);
    b.set('colour_get_green', (a) => (Math.trunc(toNum(a[0])) >> 8) & 0xff);
    b.set('color_get_blue', (a) => (Math.trunc(toNum(a[0])) >> 16) & 0xff);
    b.set('colour_get_blue', (a) => (Math.trunc(toNum(a[0])) >> 16) & 0xff);

    // Strings & Type helpers
    b.set('string', (a) => String(a[0] ?? ''));
    b.set('real', (a) => toNum(a[0]));
    b.set('string_length', (a) => String(a[0] ?? '').length);
    b.set('string_lower', (a) => String(a[0] ?? '').toLowerCase());
    b.set('string_upper', (a) => String(a[0] ?? '').toUpperCase());
    b.set('string_pos', (a) => String(a[1] ?? '').indexOf(String(a[0] ?? '')) + 1);
    b.set('string_copy', (a) => {
      const s = String(a[0] ?? '');
      const idx = Math.max(0, Math.trunc(toNum(a[1])) - 1);
      const cnt = Math.max(0, Math.trunc(toNum(a[2])));
      return s.slice(idx, idx + cnt);
    });
    b.set('string_char_at', (a) => {
      const s = String(a[0] ?? '');
      const idx = Math.max(0, Math.trunc(toNum(a[1])) - 1);
      return s[idx] ?? '';
    });
    b.set('string_replace', (a) => String(a[0] ?? '').replace(String(a[1] ?? ''), String(a[2] ?? '')));
    b.set('string_replace_all', (a) => String(a[0] ?? '').split(String(a[1] ?? '')).join(String(a[2] ?? '')));
    b.set('string_digits', (a) => String(a[0] ?? '').replace(/[^0-9]/g, ''));
    b.set('string_letters', (a) => String(a[0] ?? '').replace(/[^A-Za-z]/g, ''));
    b.set('string_count', (a) => {
      const sub = String(a[0] ?? '');
      const str = String(a[1] ?? '');
      if (!sub) return 0;
      return str.split(sub).length - 1;
    });
    b.set('is_array', (a) => (Array.isArray(a[0]) ? 1 : 0));
    b.set('is_real', (a) => (typeof a[0] === 'number' ? 1 : 0));
    b.set('is_string', (a) => (typeof a[0] === 'string' ? 1 : 0));
    b.set('is_undefined', (a) => (a[0] === undefined || a[0] === null ? 1 : 0));

    // Arrays
    b.set('array_create', (a) => {
      const n = Math.max(0, Math.min(50_000, Math.trunc(toNum(a[0]))));
      this.reserve(n);
      const fill = a.length >= 2 ? a[1] : 0;
      return new Array<GmlValue>(n).fill(fill);
    });
    const arrLen = (a: GmlValue[]) => (Array.isArray(a[0]) ? a[0].length : 0);
    b.set('array_length', arrLen);
    b.set('array_length_1d', arrLen);
    b.set('array_length_2d', (a) => {
      if (!Array.isArray(a[0])) return 0;
      const row = a[0][Math.trunc(toNum(a[1]))];
      return Array.isArray(row) ? row.length : 0;
    });
    b.set('array_push', (a) => {
      if (Array.isArray(a[0])) {
        for (let i = 1; i < a.length; i++) a[0].push(a[i]);
        return a[0].length;
      }
      return 0;
    });
    b.set('array_equals', (a) => {
      if (!Array.isArray(a[0]) || !Array.isArray(a[1]) || a[0].length !== a[1].length) return 0;
      for (let i = 0; i < a[0].length; i++) {
        if (!this.valuesEqual(a[0][i], a[1][i])) return 0;
      }
      return 1;
    });
    const arrFindIndex = (a: GmlValue[]) => {
      if (!Array.isArray(a[0]) || a.length < 2) return -1;
      for (let i = 0; i < a[0].length; i++) {
        if (this.valuesEqual(a[0][i], a[1])) return i;
      }
      return -1;
    };
    b.set('array_find_index', arrFindIndex);
    b.set('array_get_index', arrFindIndex);

    // DS Lists / Maps / Grids
    b.set('ds_list_create', () => {
      const id = this.nextDsId++;
      this.dsLists.set(id, []);
      return { __roaRef: 'ds_list', name: `ds_list_${id}`, id };
    });
    b.set('ds_list_add', (a) => {
      const ref = a[0];
      const list = isRoaRef(ref) && ref.id !== undefined ? this.dsLists.get(ref.id) : undefined;
      if (list) {
        for (let i = 1; i < a.length; i++) list.push(a[i]);
      }
      return 0;
    });
    b.set('ds_list_find_value', (a) => {
      const ref = a[0];
      const list = isRoaRef(ref) && ref.id !== undefined ? this.dsLists.get(ref.id) : undefined;
      return list ? (list[Math.trunc(toNum(a[1]))] ?? 0) : 0;
    });
    b.set('ds_list_find_index', (a) => {
      const ref = a[0];
      const list = isRoaRef(ref) && ref.id !== undefined ? this.dsLists.get(ref.id) : undefined;
      if (!list || a.length < 2) return -1;
      for (let i = 0; i < list.length; i++) {
        if (this.valuesEqual(list[i], a[1])) return i;
      }
      return -1;
    });
    b.set('ds_list_size', (a) => {
      const ref = a[0];
      const list = isRoaRef(ref) && ref.id !== undefined ? this.dsLists.get(ref.id) : undefined;
      return list ? list.length : 0;
    });
    b.set('ds_list_delete', (a) => {
      const ref = a[0];
      const list = isRoaRef(ref) && ref.id !== undefined ? this.dsLists.get(ref.id) : undefined;
      const idx = Math.trunc(toNum(a[1], -1));
      if (list && idx >= 0 && idx < list.length) list.splice(idx, 1);
      return 0;
    });
    b.set('ds_list_destroy', (a) => {
      const ref = a[0];
      if (isRoaRef(ref) && ref.id !== undefined) this.dsLists.delete(ref.id);
      return 0;
    });

    b.set('ds_map_create', () => {
      const id = this.nextDsId++;
      this.dsMaps.set(id, new Map());
      return { __roaRef: 'ds_map', name: `ds_map_${id}`, id };
    });
    b.set('ds_map_add', (a) => {
      const ref = a[0];
      const map = isRoaRef(ref) && ref.id !== undefined ? this.dsMaps.get(ref.id) : undefined;
      if (map) map.set(String(a[1]), a[2]);
      return 1;
    });
    b.set('ds_map_replace', (a) => {
      const ref = a[0];
      const map = isRoaRef(ref) && ref.id !== undefined ? this.dsMaps.get(ref.id) : undefined;
      if (map) map.set(String(a[1]), a[2]);
      return 1;
    });
    b.set('ds_map_find_value', (a) => {
      const ref = a[0];
      const map = isRoaRef(ref) && ref.id !== undefined ? this.dsMaps.get(ref.id) : undefined;
      return map ? map.get(String(a[1])) : undefined;
    });
    b.set('ds_map_exists', (a) => {
      const ref = a[0];
      const map = isRoaRef(ref) && ref.id !== undefined ? this.dsMaps.get(ref.id) : undefined;
      return map && map.has(String(a[1])) ? 1 : 0;
    });
    b.set('ds_map_destroy', (a) => {
      const ref = a[0];
      if (isRoaRef(ref) && ref.id !== undefined) this.dsMaps.delete(ref.id);
      return 0;
    });

    const getGrid = (ref: GmlValue) =>
      isRoaRef(ref) && ref.id !== undefined ? this.dsGrids.get(ref.id) : undefined;
    b.set('ds_grid_create', (a) => {
      const id = this.nextDsId++;
      const w = Math.max(0, Math.min(2000, Math.trunc(toNum(a[0]))));
      const h = Math.max(0, Math.min(2000, Math.trunc(toNum(a[1]))));
      this.reserve(w * h);
      this.dsGrids.set(id, { w, h, data: new Array<GmlValue>(w * h).fill(0) });
      return { __roaRef: 'ds_grid', name: `ds_grid_${id}`, id };
    });
    b.set('ds_grid_get', (a) => {
      const g = getGrid(a[0]);
      if (!g) return 0;
      const gx = Math.trunc(toNum(a[1], -1));
      const gy = Math.trunc(toNum(a[2], -1));
      if (gx < 0 || gx >= g.w || gy < 0 || gy >= g.h) return 0;
      return g.data[gy * g.w + gx] ?? 0;
    });
    b.set('ds_grid_set', (a) => {
      const g = getGrid(a[0]);
      if (!g) return 0;
      const gx = Math.trunc(toNum(a[1], -1));
      const gy = Math.trunc(toNum(a[2], -1));
      if (gx >= 0 && gx < g.w && gy >= 0 && gy < g.h) {
        g.data[gy * g.w + gx] = a[3] ?? 0;
      }
      return 0;
    });
    b.set('ds_grid_add', (a) => {
      const g = getGrid(a[0]);
      if (!g) return 0;
      const gx = Math.trunc(toNum(a[1], -1));
      const gy = Math.trunc(toNum(a[2], -1));
      if (gx >= 0 && gx < g.w && gy >= 0 && gy < g.h) {
        const idx = gy * g.w + gx;
        const cur = g.data[idx];
        g.data[idx] = typeof cur === 'string' || typeof a[3] === 'string'
          ? String(cur ?? '') + String(a[3] ?? '')
          : toNum(cur) + toNum(a[3]);
      }
      return 0;
    });
    b.set('ds_grid_clear', (a) => {
      const g = getGrid(a[0]);
      if (g) g.data.fill(a[1] ?? 0);
      return 0;
    });
    b.set('ds_grid_width', (a) => getGrid(a[0])?.w ?? 0);
    b.set('ds_grid_height', (a) => getGrid(a[0])?.h ?? 0);
    b.set('ds_grid_resize', (a) => {
      const g = getGrid(a[0]);
      if (!g) return 0;
      const nw = Math.max(0, Math.min(2000, Math.trunc(toNum(a[1]))));
      const nh = Math.max(0, Math.min(2000, Math.trunc(toNum(a[2]))));
      this.reserve(nw * nh);
      const next = new Array<GmlValue>(nw * nh).fill(0);
      const cw = Math.min(g.w, nw);
      const ch = Math.min(g.h, nh);
      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) next[y * nw + x] = g.data[y * g.w + x];
      }
      g.w = nw;
      g.h = nh;
      g.data = next;
      return 0;
    });
    b.set('ds_grid_destroy', (a) => {
      const ref = a[0];
      if (isRoaRef(ref) && ref.id !== undefined) this.dsGrids.delete(ref.id);
      return 0;
    });

    // Reflection & script_execute
    const isPlainStruct = (v: GmlValue): v is Record<string, GmlValue> =>
      typeof v === 'object' && v !== null && !Array.isArray(v) && !isRoaRef(v);
    const resolveVarTarget = (target: GmlValue): { map?: Map<string, GmlValue>; struct?: Record<string, GmlValue>; isSelf: boolean } => {
      if (isPlainStruct(target)) return { struct: target, isSelf: false };
      if (target === undefined || target === null || target === this.instanceVars.get('id')) {
        return { map: this.instanceVars, isSelf: true };
      }
      const inst = this.resolveInstance?.(target);
      if (inst) return { map: inst, isSelf: inst === this.instanceVars };
      return { map: this.instanceVars, isSelf: true };
    };
    const varExists = (a: GmlValue[]) => {
      const key = String(a[1] ?? '');
      const t = resolveVarTarget(a[0]);
      if (t.struct) return Object.prototype.hasOwnProperty.call(t.struct, key) ? 1 : 0;
      if (t.isSelf && this.lockedVars.has(key)) return 1;
      return t.map?.has(key) ? 1 : 0;
    };
    const varGet = (a: GmlValue[]) => {
      const key = String(a[1] ?? '');
      const t = resolveVarTarget(a[0]);
      if (t.struct) return t.struct[key] ?? 0;
      if (t.isSelf && this.lockedVars.has(key)) return this.lockedVars.get(key) ?? 0;
      return t.map?.get(key) ?? 0;
    };
    const varSet = (a: GmlValue[]) => {
      const key = String(a[1] ?? '');
      const t = resolveVarTarget(a[0]);
      if (t.struct) {
        t.struct[key] = a[2];
        return 0;
      }
      if (!(t.isSelf && this.lockedVars.has(key))) {
        t.map?.set(key, a[2]);
      }
      return 0;
    };
    b.set('variable_instance_exists', varExists);
    b.set('variable_instance_get', varGet);
    b.set('variable_instance_set', varSet);
    b.set('variable_struct_exists', varExists);
    b.set('variable_struct_get', varGet);
    b.set('variable_struct_set', varSet);
    b.set('variable_struct_get_names', (a) => {
      const target = a[0];
      if (isPlainStruct(target)) return Object.keys(target);
      return [];
    });
    b.set('script_execute', (a) => {
      if (!a.length) return 0;
      const fnName = String(a[0]);
      const rest = a.slice(1);
      const bi = this.builtins.get(fnName);
      if (bi) return bi(rest, this);
      if (this.defines.has(fnName)) return this.callDefine(fnName, rest);
      return 0;
    });
    b.set('get_match_setting', () => 0);
    b.set('get_gameplay_time', () => 0);
    b.set('get_player_color', () => 0);
    b.set('get_synced_var', () => 0);
    b.set('is_aether_stage', () => 0);
  }
}
