export type Expr =
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'ident'; name: string }
  | { kind: 'array'; elements: Expr[] }
  | { kind: 'struct'; entries: Array<{ key: string; value: Expr }> }
  | { kind: 'unary'; op: string; arg: Expr }
  | { kind: 'update'; op: '++' | '--'; prefix: boolean; target: Expr }
  | { kind: 'binary'; op: string; left: Expr; right: Expr }
  | { kind: 'ternary'; cond: Expr; consequent: Expr; alternate: Expr }
  | { kind: 'assign'; op: string; target: Expr; value: Expr }
  | { kind: 'call'; callee: Expr; args: Expr[] }
  | { kind: 'index'; object: Expr; accessor: '' | '@' | '|' | '?' | '#'; indices: Expr[] }
  | { kind: 'member'; object: Expr; property: string };

export type Stmt =
  | { kind: 'empty' }
  | { kind: 'block'; body: Stmt[] }
  | { kind: 'var'; decls: Array<{ name: string; init: Expr | null }> }
  | { kind: 'expr'; expr: Expr }
  | { kind: 'if'; cond: Expr; consequent: Stmt; alternate: Stmt | null }
  | { kind: 'while'; cond: Expr; body: Stmt }
  | { kind: 'do_until'; body: Stmt; cond: Expr }
  | { kind: 'repeat'; count: Expr; body: Stmt }
  | { kind: 'for'; init: Stmt | null; cond: Expr | null; update: Stmt | null; body: Stmt }
  | { kind: 'with'; target: Expr; body: Stmt }
  | { kind: 'switch'; discriminant: Expr; cases: Array<{ test: Expr | null; body: Stmt[] }> }
  | { kind: 'return'; value: Expr | null }
  | { kind: 'break' }
  | { kind: 'continue' }
  | { kind: 'enum'; name: string; members: Array<{ name: string; value: Expr | null }> }
  | { kind: 'func_decl'; name: string; params: string[]; body: Stmt[] };

export interface GmlProgram {
  main: Stmt[];
  defines: Record<string, { params: string[]; body: Stmt[] }>;
  macros: Record<string, string>;
  errors: string[];
}
