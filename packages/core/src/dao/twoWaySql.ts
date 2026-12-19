import { DbDialect, defaultDialect } from "./dialect";

export interface TwoWaySqlResult {
  sql: string;
  params: any[];
}

type SqlNode =
  | { kind: "text"; text: string }
  | { kind: "bind"; expr: string; isListDummy: boolean }
  | { kind: "embed"; expr: string }
  | { kind: "begin"; children: SqlNode[] }
  | { kind: "if"; condition: string; thenBranch: SqlNode[]; elseBranch: SqlNode[] };

interface EvalOutcome {
  sql: string;
  hasActiveIf: boolean;
}

const SQL_LITERAL_OR_PAREN_RE = /^(?:\s*)(?:\([^)]*\)|'(?:''|[^'])*'|[-+]?\d+(?:\.\d+)?|\b(?:true|false|null)\b)/i;

/**
 * Builds a parameter lookup context for 2-way SQL evaluation from positional
 * method arguments, optional parameter names, and optional explicit named params.
 *
 * Follows S2Dao convention:
 * - Binds each argument by its declared parameter name (`paramNames[i]`).
 * - When a single plain object/entity argument is passed (e.g. `update(user)`),
 *   exposes its properties as top-level fallbacks so SQL bind comments for `name`
 *   resolve seamlessly alongside `user.name`.
 */
export function buildTwoWaySqlContext(
  args: any[] = [],
  paramNames?: string[],
  namedParams?: Record<string, any>
): Record<string, any> {
  const context: Record<string, any> = {};

  if (args.length === 1 && isPlainObjectOrInstance(args[0])) {
    for (const [key, val] of Object.entries(args[0])) {
      context[key] = val;
    }
  }

  if (paramNames && paramNames.length > 0) {
    for (let i = 0; i < paramNames.length; i++) {
      const name = paramNames[i];
      if (name) {
        context[name] = args[i];
      }
    }
  } else if (args.length === 1 && !isPlainObjectOrInstance(args[0])) {
    context["$0"] = args[0];
  }

  if (namedParams) {
    Object.assign(context, namedParams);
  }

  return context;
}

function isPlainObjectOrInstance(val: any): val is Record<string, any> {
  return (
    val !== null &&
    typeof val === "object" &&
    !Array.isArray(val) &&
    !(val instanceof Date) &&
    !(val instanceof Uint8Array)
  );
}

/**
 * Evaluates a S2Dao 2-way SQL template against a parameter context and target DbDialect.
 */
export function evaluateTwoWaySql(
  sql: string,
  context: Record<string, any> = {},
  dialect: DbDialect = defaultDialect
): TwoWaySqlResult {
  const tokens = tokenizeTwoWaySql(sql);
  const { nodes } = parseNodes(tokens, 0, false);

  const params: any[] = [];
  const state = { paramIndex: 1 };
  const outcome = evalNodes(nodes, context, dialect, params, state);

  return {
    sql: normalizeSqlWhitespace(outcome.sql),
    params
  };
}

type Token =
  | { type: "text"; value: string }
  | { type: "begin" }
  | { type: "if"; condition: string }
  | { type: "else" }
  | { type: "end" }
  | { type: "bind"; expr: string; isListDummy: boolean }
  | { type: "embed"; expr: string };

/**
 * Tokenizes SQL while respecting single/double-quoted literals and distinguishing
 * S2Dao directive/bind/embed comments from ordinary SQL comments.
 */
function tokenizeTwoWaySql(sql: string): Token[] {
  const tokens: Token[] = [];
  const len = sql.length;
  let i = 0;
  let textStart = 0;

  const flushText = (endIdx: number) => {
    if (endIdx > textStart) {
      tokens.push({ type: "text", value: sql.slice(textStart, endIdx) });
    }
  };

  while (i < len) {
    const ch = sql[i];

    // Preserve single-quoted string literals and double-quoted identifiers
    if (ch === "'" || ch === "\"") {
      const quote = ch;
      i++;
      while (i < len) {
        if (sql[i] === quote) {
          if (sql[i + 1] === quote) {
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    // Preserve line comments
    if (ch === "-" && sql[i + 1] === "-") {
      i += 2;
      while (i < len && sql[i] !== "\n") {
        i++;
      }
      continue;
    }

    // Inspect /* ... */ comments
    if (ch === "/" && sql[i + 1] === "*") {
      const commentStart = i;
      const closeIdx = sql.indexOf("*/", i + 2);
      if (closeIdx === -1) {
        i += 2;
        continue;
      }

      const rawInner = sql.slice(i + 2, closeIdx);
      const inner = rawInner.trim();
      const afterCommentIdx = closeIdx + 2;

      if (/^BEGIN$/i.test(inner)) {
        flushText(commentStart);
        tokens.push({ type: "begin" });
        i = afterCommentIdx;
        textStart = i;
        continue;
      }

      if (/^ELSE$/i.test(inner)) {
        flushText(commentStart);
        tokens.push({ type: "else" });
        i = afterCommentIdx;
        textStart = i;
        continue;
      }

      if (/^END$/i.test(inner)) {
        flushText(commentStart);
        tokens.push({ type: "end" });
        i = afterCommentIdx;
        textStart = i;
        continue;
      }

      const ifMatch = inner.match(/^IF\s+([\s\S]+)$/i);
      if (ifMatch) {
        flushText(commentStart);
        tokens.push({ type: "if", condition: ifMatch[1].trim() });
        i = afterCommentIdx;
        textStart = i;
        continue;
      }

      // Embedded variable: /*$expr*/ followed optionally by a dummy literal
      if (inner.startsWith("$") && /^[a-zA-Z_$][a-zA-Z0-9_$.]*$/.test(inner.slice(1))) {
        flushText(commentStart);
        const expr = inner.slice(1);
        const rest = sql.slice(afterCommentIdx);
        const dummyMatch = rest.match(SQL_LITERAL_OR_PAREN_RE);
        i = afterCommentIdx + (dummyMatch ? dummyMatch[0].length : 0);
        textStart = i;
        tokens.push({ type: "embed", expr });
        continue;
      }

      // Bind variable: /*expr*/ followed by a dummy literal
      if (/^[a-zA-Z_$][a-zA-Z0-9_$.]*$/.test(inner)) {
        const rest = sql.slice(afterCommentIdx);
        const dummyMatch = rest.match(SQL_LITERAL_OR_PAREN_RE);
        if (dummyMatch) {
          flushText(commentStart);
          const isListDummy = dummyMatch[0].trimStart().startsWith("(");
          i = afterCommentIdx + dummyMatch[0].length;
          textStart = i;
          tokens.push({ type: "bind", expr: inner, isListDummy });
          continue;
        }
      }

      // Ordinary block comment -> keep as literal SQL text
      i = afterCommentIdx;
      continue;
    }

    i++;
  }

  flushText(len);
  return tokens;
}

function parseNodes(
  tokens: Token[],
  startIdx: number,
  stopOnElse: boolean
): { nodes: SqlNode[]; nextIdx: number; stoppedAt: "eof" | "else" | "end" } {
  const nodes: SqlNode[] = [];
  let idx = startIdx;

  while (idx < tokens.length) {
    const tok = tokens[idx];

    if (tok.type === "else") {
      if (stopOnElse) {
        return { nodes, nextIdx: idx + 1, stoppedAt: "else" };
      }
      throw new Error("Unexpected /*ELSE*/ without matching /*IF*/ in 2-way SQL");
    }

    if (tok.type === "end") {
      return { nodes, nextIdx: idx + 1, stoppedAt: "end" };
    }

    if (tok.type === "text") {
      nodes.push({ kind: "text", text: tok.value });
      idx++;
      continue;
    }

    if (tok.type === "bind") {
      nodes.push({ kind: "bind", expr: tok.expr, isListDummy: tok.isListDummy });
      idx++;
      continue;
    }

    if (tok.type === "embed") {
      nodes.push({ kind: "embed", expr: tok.expr });
      idx++;
      continue;
    }

    if (tok.type === "begin") {
      const inner = parseNodes(tokens, idx + 1, false);
      if (inner.stoppedAt !== "end") {
        throw new Error("Unclosed /*BEGIN*/ block in 2-way SQL (missing /*END*/)");
      }
      nodes.push({ kind: "begin", children: inner.nodes });
      idx = inner.nextIdx;
      continue;
    }

    if (tok.type === "if") {
      const thenPart = parseNodes(tokens, idx + 1, true);
      let elseNodes: SqlNode[] = [];
      let nextIdx = thenPart.nextIdx;

      if (thenPart.stoppedAt === "else") {
        const elsePart = parseNodes(tokens, thenPart.nextIdx, false);
        if (elsePart.stoppedAt !== "end") {
          throw new Error(`Unclosed /*IF ${tok.condition}*/.../*ELSE*/ block in 2-way SQL`);
        }
        elseNodes = elsePart.nodes;
        nextIdx = elsePart.nextIdx;
      } else if (thenPart.stoppedAt !== "end") {
        throw new Error(`Unclosed /*IF ${tok.condition}*/ block in 2-way SQL (missing /*END*/)`);
      }

      nodes.push({
        kind: "if",
        condition: tok.condition,
        thenBranch: thenPart.nodes,
        elseBranch: elseNodes
      });
      idx = nextIdx;
    }
  }

  return { nodes, nextIdx: idx, stoppedAt: "eof" };
}

function evalNodes(
  nodes: SqlNode[],
  context: Record<string, any>,
  dialect: DbDialect,
  params: any[],
  state: { paramIndex: number }
): EvalOutcome {
  let out = "";
  let hasActiveIf = false;

  for (const node of nodes) {
    switch (node.kind) {
      case "text":
        out += node.text;
        break;

      case "bind": {
        const val = resolvePath(context, node.expr);
        if (node.isListDummy && Array.isArray(val)) {
          if (val.length === 0) {
            out += "(NULL)";
          } else {
            const phs: string[] = [];
            for (const item of val) {
              phs.push(dialect.formatPlaceholder(state.paramIndex++));
              params.push(item);
            }
            out += `(${phs.join(", ")})`;
          }
        } else {
          out += dialect.formatPlaceholder(state.paramIndex++);
          params.push(val);
        }
        break;
      }

      case "embed": {
        const val = resolvePath(context, node.expr);
        const embedded = val === undefined || val === null ? "" : String(val);
        if (/[;]|--|\/\*|\*\//.test(embedded)) {
          throw new Error(`Unsafe SQL fragment detected in embedded variable /*$${node.expr}*/`);
        }
        out += embedded;
        break;
      }

      case "if": {
        const condResult = Boolean(evaluateCondition(node.condition, context));
        const branch = condResult ? node.thenBranch : node.elseBranch;
        if (branch.length > 0) {
          const branchOutcome = evalNodes(branch, context, dialect, params, state);
          if (branchOutcome.sql.trim().length > 0) {
            out += branchOutcome.sql;
            hasActiveIf = true;
          }
        }
        break;
      }

      case "begin": {
        const checkpointParamsLen = params.length;
        const checkpointParamIndex = state.paramIndex;
        const beginOutcome = evalNodes(node.children, context, dialect, params, state);
        const containsIf = node.children.some(c => c.kind === "if" || c.kind === "begin");

        if (containsIf && !beginOutcome.hasActiveIf) {
          // Omit entire /*BEGIN*/ ... /*END*/ when all inner conditionals produced nothing
          params.length = checkpointParamsLen;
          state.paramIndex = checkpointParamIndex;
        } else if (beginOutcome.sql.trim().length > 0) {
          out += cleanBeginClause(beginOutcome.sql);
          hasActiveIf = true;
        }
        break;
      }
    }
  }

  return { sql: out, hasActiveIf };
}

/**
 * Strips leading `AND`/`OR` right after `WHERE` and leading/trailing commas around `SET`
 * inside an active BEGIN...END block.
 */
function cleanBeginClause(sql: string): string {
  let cleaned = sql.replace(/(\bWHERE\b)\s+(?:AND|OR)\b\s*/i, "$1 ");
  cleaned = cleaned.replace(/(\bSET\b)\s*,\s*/i, "$1 ");
  cleaned = cleaned.replace(/,\s*$/, "");
  return cleaned;
}

function normalizeSqlWhitespace(sql: string): string {
  return sql
    .split("\n")
    .map(line => line.trim().replace(/[ \t]{2,}/g, " "))
    .filter(line => line.length > 0)
    .join("\n")
    .replace(/\s+;/g, ";");
}

/**
 * Resolves a dot-delimited path (e.g. `user.name` or `id`) from context.
 * When `context` does not contain a top-level `id`, falls back to `$0` if scalar.
 */
export function resolvePath(context: Record<string, any>, expr: string): any {
  const parts = expr.split(".");
  const first = parts[0];

  if (!(first in context)) {
    if (parts.length === 1 && "$0" in context) {
      return context["$0"];
    }
    return undefined;
  }

  let cur: any = context[first];
  for (let i = 1; i < parts.length; i++) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[parts[i]];
  }
  return cur;
}

// ============================================================================
// Safe recursive-descent evaluator for /*IF <expr>*/ conditions (no eval)
// ============================================================================

type ExprToken =
  | { kind: "op"; val: string }
  | { kind: "paren"; val: "(" | ")" }
  | { kind: "dot" }
  | { kind: "number"; val: number }
  | { kind: "string"; val: string }
  | { kind: "ident"; val: string };

function tokenizeCondition(expr: string): ExprToken[] {
  const tokens: ExprToken[] = [];
  let i = 0;
  const len = expr.length;

  while (i < len) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    const twoChar = expr.slice(i, i + 2);
    if (["&&", "||", "==", "!=", "<=", ">="].includes(twoChar)) {
      tokens.push({ kind: "op", val: twoChar });
      i += 2;
      continue;
    }

    if (ch === "!" || ch === "<" || ch === ">") {
      tokens.push({ kind: "op", val: ch });
      i++;
      continue;
    }

    if (ch === "(" || ch === ")") {
      tokens.push({ kind: "paren", val: ch });
      i++;
      continue;
    }

    if (ch === ".") {
      tokens.push({ kind: "dot" });
      i++;
      continue;
    }

    if (ch === "'" || ch === "\"") {
      const quote = ch;
      let str = "";
      i++;
      while (i < len) {
        if (expr[i] === "\\" && i + 1 < len) {
          str += expr[i + 1];
          i += 2;
          continue;
        }
        if (expr[i] === quote) {
          if (quote === "'" && expr[i + 1] === "'") {
            str += "'";
            i += 2;
            continue;
          }
          i++;
          break;
        }
        str += expr[i++];
      }
      tokens.push({ kind: "string", val: str });
      continue;
    }

    if (/[0-9]/.test(ch) || (ch === "-" && /[0-9]/.test(expr[i + 1] || ""))) {
      const numMatch = expr.slice(i).match(/^-?\d+(?:\.\d+)?/);
      if (numMatch) {
        tokens.push({ kind: "number", val: Number(numMatch[0]) });
        i += numMatch[0].length;
        continue;
      }
    }

    if (/[a-zA-Z_$]/.test(ch)) {
      const idMatch = expr.slice(i).match(/^[a-zA-Z_$][a-zA-Z0-9_$]*/);
      if (idMatch) {
        tokens.push({ kind: "ident", val: idMatch[0] });
        i += idMatch[0].length;
        continue;
      }
    }

    throw new Error(`Unsupported token '${ch}' in /*IF*/ condition: ${expr}`);
  }

  return tokens;
}

export function evaluateCondition(expr: string, context: Record<string, any>): any {
  const tokens = tokenizeCondition(expr);
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseOr(): any {
    let left = parseAnd();
    while (peek()?.kind === "op" && (peek() as any).val === "||") {
      consume();
      const right = parseAnd();
      left = Boolean(left) || Boolean(right);
    }
    return left;
  }

  function parseAnd(): any {
    let left = parseEquality();
    while (peek()?.kind === "op" && (peek() as any).val === "&&") {
      consume();
      const right = parseEquality();
      left = Boolean(left) && Boolean(right);
    }
    return left;
  }

  function parseEquality(): any {
    let left = parseComparison();
    while (peek()?.kind === "op" && ((peek() as any).val === "==" || (peek() as any).val === "!=")) {
      const op = (consume() as any).val;
      const right = parseComparison();
      // Normalize null/undefined equality to match Java/JS null checks (`x != null`)
      const eq =
        (left === null || left === undefined) && (right === null || right === undefined)
          ? true
          : left === right;
      left = op === "==" ? eq : !eq;
    }
    return left;
  }

  function parseComparison(): any {
    let left = parseUnary();
    while (
      peek()?.kind === "op" &&
      ["<", "<=", ">", ">="].includes((peek() as any).val)
    ) {
      const op = (consume() as any).val;
      const right = parseUnary();
      if (left === null || left === undefined || right === null || right === undefined) {
        left = false;
      } else if (op === "<") left = left < right;
      else if (op === "<=") left = left <= right;
      else if (op === ">") left = left > right;
      else left = left >= right;
    }
    return left;
  }

  function parseUnary(): any {
    if (peek()?.kind === "op" && (peek() as any).val === "!") {
      consume();
      return !Boolean(parseUnary());
    }
    return parsePrimary();
  }

  function parsePrimary(): any {
    const tok = peek();
    if (!tok) {
      throw new Error(`Unexpected end of /*IF*/ condition: ${expr}`);
    }

    if (tok.kind === "paren" && tok.val === "(") {
      consume();
      const val = parseOr();
      const close = consume();
      if (!close || close.kind !== "paren" || close.val !== ")") {
        throw new Error(`Expected ')' in /*IF*/ condition: ${expr}`);
      }
      return parseMemberChain(val);
    }

    if (tok.kind === "number" || tok.kind === "string") {
      consume();
      return parseMemberChain(tok.val);
    }

    if (tok.kind === "ident") {
      consume();
      if (tok.val === "null") return null;
      if (tok.val === "undefined") return undefined;
      if (tok.val === "true") return true;
      if (tok.val === "false") return false;

      const baseVal = resolvePath(context, tok.val);
      return parseMemberChain(baseVal);
    }

    throw new Error(`Unexpected token in /*IF*/ condition: ${expr}`);
  }

  function parseMemberChain(initial: any): any {
    let val = initial;
    while (peek()?.kind === "dot") {
      consume();
      const memberTok = consume();
      if (!memberTok || memberTok.kind !== "ident") {
        throw new Error(`Expected property name after '.' in /*IF*/ condition: ${expr}`);
      }
      const member = memberTok.val;

      // Support 0-arg helper methods like .isEmpty(), .size(), .length()
      if (peek()?.kind === "paren" && (peek() as any).val === "(") {
        consume();
        const close = consume();
        if (!close || close.kind !== "paren" || close.val !== ")") {
          throw new Error(`Only 0-argument helper calls are supported in /*IF*/ condition: ${expr}`);
        }
        val = invokeSafeHelper(val, member);
      } else {
        val = val === null || val === undefined ? undefined : val[member];
      }
    }
    return val;
  }

  const result = parseOr();
  if (pos < tokens.length) {
    throw new Error(`Unexpected trailing tokens in /*IF*/ condition: ${expr}`);
  }
  return result;
}

function invokeSafeHelper(target: any, method: string): any {
  if (method === "isEmpty") {
    if (target === null || target === undefined) return true;
    if (Array.isArray(target) || typeof target === "string") return target.length === 0;
    if (target instanceof Map || target instanceof Set) return target.size === 0;
    if (typeof target === "object") return Object.keys(target).length === 0;
    return false;
  }
  if (method === "size" || method === "length") {
    if (target === null || target === undefined) return 0;
    if (Array.isArray(target) || typeof target === "string") return target.length;
    if (target instanceof Map || target instanceof Set) return target.size;
    if (typeof target === "object") return Object.keys(target).length;
    return 0;
  }
  throw new Error(`Unsupported method '${method}()' in /*IF*/ condition`);
}
