import type { Expr, GmlProgram, Stmt } from './ast';
import { tokenizeGml, type Token } from './lexer';

const ASSIGN_OPS = new Set(['=', ':=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=']);

/** Expands #macro identifiers into token slices (with recursion depth protection). */
function expandMacroTokens(tokens: Token[], macros: Record<string, string>): Token[] {
  const macroNames = Object.keys(macros);
  if (macroNames.length === 0) return tokens;

  const macroTokenMap: Record<string, Token[]> = {};
  for (const name of macroNames) {
    const sub = tokenizeGml(macros[name]).tokens;
    macroTokenMap[name] = sub.slice(0, -1); // remove EOF
  }

  let current = tokens;
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    const next: Token[] = [];
    for (let i = 0; i < current.length; i++) {
      const tok = current[i];
      if (tok.type === 'ident' && Object.prototype.hasOwnProperty.call(macroTokenMap, tok.value)) {
        // Don't expand if right after a dot (member property)
        const prev = current[i - 1];
        if (prev && prev.type === 'punct' && prev.value === '.') {
          next.push(tok);
          continue;
        }
        const replacement = macroTokenMap[tok.value];
        for (let j = 0; j < replacement.length; j++) {
          next.push({
            ...replacement[j],
            line: tok.line,
            lineStart: j === 0 ? tok.lineStart : false,
          });
        }
        changed = true;
      } else {
        next.push(tok);
      }
    }
    current = next;
    if (!changed) break;
  }
  return current;
}

class GmlParser {
  private tokens: Token[];
  private pos = 0;
  public errors: string[] = [];

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): Token {
    const idx = Math.min(this.pos + offset, this.tokens.length - 1);
    return this.tokens[idx];
  }

  private advance(): Token {
    const tok = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos++;
    return tok;
  }

  private is(type: Token['type'], value?: string): boolean {
    const t = this.peek();
    if (t.type !== type) return false;
    return value === undefined || t.value === value;
  }

  private match(type: Token['type'], value?: string): boolean {
    if (this.is(type, value)) {
      this.advance();
      return true;
    }
    return false;
  }

  private expect(type: Token['type'], value?: string): Token | null {
    if (this.is(type, value)) return this.advance();
    const got = this.peek();
    this.errors.push(`Line ${got.line}: expected ${value || type}, got '${got.value || got.type}'`);
    return null;
  }

  public parseProgram(macros: Record<string, string>): GmlProgram {
    const main: Stmt[] = [];
    const defines: Record<string, { params: string[]; body: Stmt[] }> = {};

    while (!this.is('eof') && !this.is('define')) {
      const before = this.pos;
      const stmt = this.parseStatement();
      if (stmt.kind !== 'empty') main.push(stmt);
      if (this.pos === before) {
        this.errors.push(`Line ${this.peek().line}: unexpected token '${this.peek().value}'`);
        this.advance();
      }
    }

    while (this.is('define')) {
      const defTok = this.advance();
      let name = defTok.value;
      let params: string[] = [];
      const pm = defTok.value.match(/^([A-Za-z_][A-Za-z0-9_]*)\((.*)\)$/);
      if (pm) {
        name = pm[1];
        params = pm[2]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
      const body: Stmt[] = [];
      while (!this.is('eof') && !this.is('define')) {
        const before = this.pos;
        const stmt = this.parseStatement();
        if (stmt.kind !== 'empty') body.push(stmt);
        if (this.pos === before) {
          this.errors.push(`Line ${this.peek().line}: unexpected token '${this.peek().value}' in #define ${name}`);
          this.advance();
        }
      }
      if (name) {
        defines[name] = { params, body };
      }
    }

    return { main, defines, macros, errors: this.errors };
  }

  private parseStatement(): Stmt {
    // Skip stray semicolons
    if (this.match('punct', ';')) return { kind: 'empty' };

    const t = this.peek();

    if (t.type === 'punct' && t.value === '{') {
      return this.parseBlock();
    }

    if (t.type === 'keyword') {
      switch (t.value) {
        case 'var':
        case 'globalvar':
          return this.parseVarDecl();
        case 'if':
          return this.parseIf();
        case 'while':
          return this.parseWhile();
        case 'do':
          return this.parseDoUntil();
        case 'repeat':
          return this.parseRepeat();
        case 'for':
          return this.parseFor();
        case 'with':
          return this.parseWith();
        case 'switch':
          return this.parseSwitch();
        case 'return': {
          this.advance();
          const next = this.peek();
          if (
            next.type === 'eof' ||
            next.type === 'define' ||
            (next.type === 'punct' && (next.value === ';' || next.value === '}')) ||
            next.lineStart
          ) {
            this.match('punct', ';');
            return { kind: 'return', value: null };
          }
          const value = this.parseExpr(false);
          this.match('punct', ';');
          return { kind: 'return', value };
        }
        case 'exit':
          this.advance();
          this.match('punct', ';');
          return { kind: 'return', value: null };
        case 'break':
          this.advance();
          this.match('punct', ';');
          return { kind: 'break' };
        case 'continue':
          this.advance();
          this.match('punct', ';');
          return { kind: 'continue' };
        case 'enum':
          return this.parseEnum();
        case 'function':
          return this.parseFuncDecl();
        default:
          break;
      }
    }

    // Expression / Assignment statement
    const expr = this.parseExpr(true);
    this.match('punct', ';');
    return { kind: 'expr', expr };
  }

  private parseBlock(): Stmt {
    this.expect('punct', '{');
    const body: Stmt[] = [];
    while (!this.is('eof') && !this.is('define') && !this.is('punct', '}')) {
      const before = this.pos;
      const stmt = this.parseStatement();
      if (stmt.kind !== 'empty') body.push(stmt);
      if (this.pos === before) {
        this.errors.push(`Line ${this.peek().line}: unexpected token '${this.peek().value}' inside block`);
        this.advance();
      }
    }
    this.match('punct', '}');
    return { kind: 'block', body };
  }

  private parseVarDecl(): Stmt {
    this.advance(); // var / globalvar
    const decls: Array<{ name: string; init: Expr | null }> = [];
    while (this.is('ident')) {
      const nameTok = this.advance();
      let init: Expr | null = null;
      if (this.match('op', '=') || this.match('op', ':=')) {
        init = this.parseExpr(false);
      }
      decls.push({ name: nameTok.value, init });
      if (!this.match('punct', ',')) break;
    }
    this.match('punct', ';');
    return { kind: 'var', decls };
  }

  private parseIf(): Stmt {
    this.advance(); // if
    const cond = this.parseExpr(false);
    this.match('keyword', 'then');
    const consequent = this.parseStatement();
    let alternate: Stmt | null = null;
    if (this.match('keyword', 'else')) {
      alternate = this.parseStatement();
    }
    return { kind: 'if', cond, consequent, alternate };
  }

  private parseWhile(): Stmt {
    this.advance(); // while
    const cond = this.parseExpr(false);
    this.match('keyword', 'do');
    const body = this.parseStatement();
    return { kind: 'while', cond, body };
  }

  private parseDoUntil(): Stmt {
    this.advance(); // do
    const body = this.parseStatement();
    this.expect('keyword', 'until');
    const cond = this.parseExpr(false);
    this.match('punct', ';');
    return { kind: 'do_until', body, cond };
  }

  private parseRepeat(): Stmt {
    this.advance(); // repeat
    const count = this.parseExpr(false);
    const body = this.parseStatement();
    return { kind: 'repeat', count, body };
  }

  private parseFor(): Stmt {
    this.advance(); // for
    const hasParen = this.match('punct', '(');
    let init: Stmt | null = null;
    if (!this.is('punct', ';')) {
      if (this.is('keyword', 'var')) {
        init = this.parseVarDecl();
      } else {
        const expr = this.parseExpr(true);
        init = { kind: 'expr', expr };
        this.match('punct', ';');
      }
    } else {
      this.advance();
    }

    let cond: Expr | null = null;
    if (!this.is('punct', ';')) {
      cond = this.parseExpr(false);
    }
    this.match('punct', ';');

    let update: Stmt | null = null;
    if (!(hasParen && this.is('punct', ')')) && !this.is('punct', '{')) {
      const expr = this.parseExpr(true);
      update = { kind: 'expr', expr };
    }
    this.match('punct', ';');
    if (hasParen) this.match('punct', ')');

    const body = this.parseStatement();
    return { kind: 'for', init, cond, update, body };
  }

  private parseWith(): Stmt {
    this.advance(); // with
    const target = this.parseExpr(false);
    const body = this.parseStatement();
    return { kind: 'with', target, body };
  }

  private parseSwitch(): Stmt {
    this.advance(); // switch
    const discriminant = this.parseExpr(false);
    this.expect('punct', '{');
    const cases: Array<{ test: Expr | null; body: Stmt[] }> = [];

    while (!this.is('eof') && !this.is('define') && !this.is('punct', '}')) {
      if (this.match('keyword', 'case')) {
        const test = this.parseExpr(false);
        this.match('punct', ':');
        const body: Stmt[] = [];
        while (
          !this.is('eof') &&
          !this.is('define') &&
          !this.is('punct', '}') &&
          !this.is('keyword', 'case') &&
          !this.is('keyword', 'default')
        ) {
          const before = this.pos;
          const st = this.parseStatement();
          if (st.kind !== 'empty') body.push(st);
          if (this.pos === before) this.advance();
        }
        cases.push({ test, body });
      } else if (this.match('keyword', 'default')) {
        this.match('punct', ':');
        const body: Stmt[] = [];
        while (
          !this.is('eof') &&
          !this.is('define') &&
          !this.is('punct', '}') &&
          !this.is('keyword', 'case') &&
          !this.is('keyword', 'default')
        ) {
          const before = this.pos;
          const st = this.parseStatement();
          if (st.kind !== 'empty') body.push(st);
          if (this.pos === before) this.advance();
        }
        cases.push({ test: null, body });
      } else {
        this.advance();
      }
    }
    this.match('punct', '}');
    return { kind: 'switch', discriminant, cases };
  }

  private parseEnum(): Stmt {
    this.advance(); // enum
    const nameTok = this.expect('ident');
    this.expect('punct', '{');
    const members: Array<{ name: string; value: Expr | null }> = [];
    while (!this.is('eof') && !this.is('punct', '}')) {
      if (!this.is('ident')) {
        this.advance();
        continue;
      }
      const mName = this.advance().value;
      let val: Expr | null = null;
      if (this.match('op', '=')) {
        val = this.parseExpr(false);
      }
      members.push({ name: mName, value: val });
      if (!this.match('punct', ',')) break;
    }
    this.match('punct', '}');
    this.match('punct', ';');
    return { kind: 'enum', name: nameTok ? nameTok.value : '_anon', members };
  }

  private parseFuncDecl(): Stmt {
    this.advance(); // function
    const name = this.is('ident') ? this.advance().value : '_anon';
    const params: string[] = [];
    if (this.match('punct', '(')) {
      while (!this.is('eof') && !this.is('punct', ')')) {
        if (this.is('ident')) {
          params.push(this.advance().value);
          // Optional default value: ignore default expr for now
          if (this.match('op', '=')) this.parseExpr(false);
        } else {
          this.advance();
        }
        if (!this.match('punct', ',')) break;
      }
      this.match('punct', ')');
    }
    const blk = this.parseBlock();
    return {
      kind: 'func_decl',
      name,
      params,
      body: blk.kind === 'block' ? blk.body : [blk],
    };
  }

  // --- Expressions ---

  private parseExpr(allowAssign: boolean): Expr {
    if (allowAssign) {
      const left = this.parseTernary(false);
      const t = this.peek();
      if (t.type === 'op' && ASSIGN_OPS.has(t.value)) {
        this.advance();
        const right = this.parseExpr(false);
        return { kind: 'assign', op: t.value === ':=' ? '=' : t.value, target: left, value: right };
      }
      return left;
    }
    return this.parseTernary(true);
  }

  private parseTernary(eqAsComparison: boolean): Expr {
    let expr = this.parseOr(eqAsComparison);
    if (this.match('punct', '?')) {
      const consequent = this.parseExpr(false);
      this.expect('punct', ':');
      const alternate = this.parseExpr(false);
      expr = { kind: 'ternary', cond: expr, consequent, alternate };
    }
    return expr;
  }

  private parseOr(eqAsComparison: boolean): Expr {
    let left = this.parseXor(eqAsComparison);
    while (this.is('op', '||') || this.is('keyword', 'or')) {
      this.advance();
      const right = this.parseXor(eqAsComparison);
      left = { kind: 'binary', op: '||', left, right };
    }
    return left;
  }

  private parseXor(eqAsComparison: boolean): Expr {
    let left = this.parseAnd(eqAsComparison);
    while (this.is('op', '^^') || this.is('keyword', 'xor')) {
      this.advance();
      const right = this.parseAnd(eqAsComparison);
      left = { kind: 'binary', op: '^^', left, right };
    }
    return left;
  }

  private parseAnd(eqAsComparison: boolean): Expr {
    let left = this.parseBitOr(eqAsComparison);
    while (this.is('op', '&&') || this.is('keyword', 'and')) {
      this.advance();
      const right = this.parseBitOr(eqAsComparison);
      left = { kind: 'binary', op: '&&', left, right };
    }
    return left;
  }

  private parseBitOr(eqAsComparison: boolean): Expr {
    let left = this.parseBitXor(eqAsComparison);
    while (this.is('op', '|')) {
      this.advance();
      const right = this.parseBitXor(eqAsComparison);
      left = { kind: 'binary', op: '|', left, right };
    }
    return left;
  }

  private parseBitXor(eqAsComparison: boolean): Expr {
    let left = this.parseBitAnd(eqAsComparison);
    while (this.is('op', '^')) {
      this.advance();
      const right = this.parseBitAnd(eqAsComparison);
      left = { kind: 'binary', op: '^', left, right };
    }
    return left;
  }

  private parseBitAnd(eqAsComparison: boolean): Expr {
    let left = this.parseEquality(eqAsComparison);
    while (this.is('op', '&')) {
      this.advance();
      const right = this.parseEquality(eqAsComparison);
      left = { kind: 'binary', op: '&', left, right };
    }
    return left;
  }

  private parseEquality(eqAsComparison: boolean): Expr {
    let left = this.parseRelational();
    while (true) {
      const t = this.peek();
      if (t.type === 'op' && (t.value === '==' || t.value === '!=' || t.value === '<>')) {
        this.advance();
        const right = this.parseRelational();
        left = { kind: 'binary', op: t.value === '<>' ? '!=' : t.value, left, right };
      } else if (eqAsComparison && t.type === 'op' && t.value === '=') {
        this.advance();
        const right = this.parseRelational();
        left = { kind: 'binary', op: '==', left, right };
      } else {
        break;
      }
    }
    return left;
  }

  private parseRelational(): Expr {
    let left = this.parseShift();
    while (true) {
      if (
        this.is('op', '<') ||
        this.is('op', '<=') ||
        this.is('op', '>') ||
        this.is('op', '>=')
      ) {
        const op = this.advance().value;
        const right = this.parseShift();
        left = { kind: 'binary', op, left, right };
      } else if (this.is('keyword', 'in')) {
        this.advance();
        const right = this.parseShift();
        left = { kind: 'binary', op: 'in', left, right };
      } else if (
        this.is('keyword', 'not') &&
        this.peek(1).type === 'keyword' &&
        this.peek(1).value === 'in'
      ) {
        this.advance();
        this.advance();
        const right = this.parseShift();
        left = { kind: 'binary', op: 'not_in', left, right };
      } else {
        break;
      }
    }
    return left;
  }

  private parseShift(): Expr {
    let left = this.parseAdditive();
    while (this.is('op', '<<') || this.is('op', '>>')) {
      const op = this.advance().value;
      const right = this.parseAdditive();
      left = { kind: 'binary', op, left, right };
    }
    return left;
  }

  private parseAdditive(): Expr {
    let left = this.parseMultiplicative();
    while ((this.is('op', '+') || this.is('op', '-')) && !this.isLineStartAmbiguousUnary()) {
      const op = this.advance().value;
      const right = this.parseMultiplicative();
      left = { kind: 'binary', op, left, right };
    }
    return left;
  }

  private isLineStartAmbiguousUnary(): boolean {
    // Allow multiline `a\n+ b` only when not preceded by a complete statement? Usually safe to allow `+`/`-` unless needed.
    return false;
  }

  private parseMultiplicative(): Expr {
    let left = this.parseUnary();
    while (
      this.is('op', '*') ||
      this.is('op', '/') ||
      this.is('op', '%') ||
      this.is('keyword', 'div') ||
      this.is('keyword', 'mod')
    ) {
      const op = this.advance().value;
      const right = this.parseUnary();
      left = { kind: 'binary', op, left, right };
    }
    return left;
  }

  private parseUnary(): Expr {
    const t = this.peek();
    if (
      (t.type === 'op' && (t.value === '+' || t.value === '-' || t.value === '!' || t.value === '~')) ||
      (t.type === 'keyword' && t.value === 'not')
    ) {
      this.advance();
      const op = t.value === 'not' ? '!' : t.value;
      return { kind: 'unary', op, arg: this.parseUnary() };
    }
    if (t.type === 'op' && (t.value === '++' || t.value === '--')) {
      this.advance();
      return { kind: 'update', op: t.value, prefix: true, target: this.parsePostfix() };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): Expr {
    let expr = this.parsePrimary();
    while (true) {
      const t = this.peek();
      // Function call: only attach if not on a brand new line unless callee is an ident
      if (t.type === 'punct' && t.value === '(' && !t.lineStart) {
        this.advance();
        const args: Expr[] = [];
        while (!this.is('eof') && !this.is('punct', ')')) {
          args.push(this.parseExpr(false));
          if (!this.match('punct', ',')) break;
          // Allow trailing comma before ')'
          if (this.is('punct', ')')) break;
        }
        this.match('punct', ')');
        expr = { kind: 'call', callee: expr, args };
        continue;
      }

      // Indexing / accessors: a[i], a[i, j], a[@ i], a[| i], a[? k], a[# x, y]
      if (t.type === 'punct' && t.value === '[' && !t.lineStart) {
        this.advance();
        let accessor: '' | '@' | '|' | '?' | '#' = '';
        const next = this.peek();
        if (next.type === 'op' && (next.value === '@' || next.value === '|' || next.value === '#')) {
          accessor = next.value;
          this.advance();
        } else if (next.type === 'punct' && next.value === '?') {
          accessor = '?';
          this.advance();
        }
        const indices: Expr[] = [];
        while (!this.is('eof') && !this.is('punct', ']')) {
          indices.push(this.parseExpr(false));
          if (!this.match('punct', ',')) break;
          if (this.is('punct', ']')) break;
        }
        this.match('punct', ']');
        expr = { kind: 'index', object: expr, accessor, indices };
        continue;
      }

      // Member access: obj.prop
      if (t.type === 'punct' && t.value === '.') {
        this.advance();
        const propTok = this.advance();
        expr = { kind: 'member', object: expr, property: propTok.value };
        continue;
      }

      // Postfix ++ / -- (only on same line!)
      if (t.type === 'op' && (t.value === '++' || t.value === '--') && !t.lineStart) {
        this.advance();
        expr = { kind: 'update', op: t.value, prefix: false, target: expr };
        continue;
      }

      break;
    }
    return expr;
  }

  private parsePrimary(): Expr {
    const t = this.peek();

    if (t.type === 'number') {
      this.advance();
      return { kind: 'number', value: t.numValue ?? 0 };
    }
    if (t.type === 'string') {
      this.advance();
      return { kind: 'string', value: t.value };
    }
    if (t.type === 'ident') {
      this.advance();
      return { kind: 'ident', name: t.value };
    }
    if (t.type === 'punct' && t.value === '(') {
      this.advance();
      const inner = this.parseExpr(false);
      this.match('punct', ')');
      return inner;
    }
    if (t.type === 'punct' && t.value === '[') {
      this.advance();
      const elements: Expr[] = [];
      while (!this.is('eof') && !this.is('punct', ']')) {
        elements.push(this.parseExpr(false));
        if (!this.match('punct', ',')) break;
        if (this.is('punct', ']')) break;
      }
      this.match('punct', ']');
      return { kind: 'array', elements };
    }
    if (t.type === 'punct' && t.value === '{') {
      // Struct literal (GML 2.3 style)
      this.advance();
      const entries: Array<{ key: string; value: Expr }> = [];
      while (!this.is('eof') && !this.is('punct', '}')) {
        const keyTok = this.advance();
        this.match('punct', ':');
        const val = this.parseExpr(false);
        entries.push({ key: keyTok.value, value: val });
        if (!this.match('punct', ',')) break;
        if (this.is('punct', '}')) break;
      }
      this.match('punct', '}');
      return { kind: 'struct', entries };
    }

    // Fallback for unexpected tokens (don't crash)
    this.errors.push(`Line ${t.line}: unexpected token '${t.value || t.type}' in expression`);
    if (t.type !== 'eof' && t.type !== 'define') this.advance();
    return { kind: 'number', value: 0 };
  }
}

export function parseGml(source: string): GmlProgram {
  const { tokens, macros } = tokenizeGml(source);
  const expanded = expandMacroTokens(tokens, macros);
  const parser = new GmlParser(expanded);
  return parser.parseProgram(macros);
}
