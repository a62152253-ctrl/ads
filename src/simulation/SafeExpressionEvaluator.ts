type TokenType =
  | 'num'
  | 'str'
  | 'bool'
  | 'ident'
  | 'op'
  | 'paren'
  | 'qmark'
  | 'colon'
  | 'dot'
  | 'eof';

interface Token {
  type: TokenType;
  value: string;
}

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      let s = '';
      while (i < expr.length && expr[i] !== quote) {
        if (expr[i] === '\\' && i + 1 < expr.length) {
          i += 1;
        }
        s += expr[i];
        i += 1;
      }
      i += 1;
      tokens.push({ type: 'str', value: s });
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(expr[i + 1] ?? ''))) {
      let n = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        n += expr[i];
        i += 1;
      }
      tokens.push({ type: 'num', value: n });
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i += 1;
      continue;
    }
    if (ch === '?') {
      tokens.push({ type: 'qmark', value: '?' });
      i += 1;
      continue;
    }
    if (ch === ':') {
      tokens.push({ type: 'colon', value: ':' });
      i += 1;
      continue;
    }
    if (ch === '.') {
      tokens.push({ type: 'dot', value: '.' });
      i += 1;
      continue;
    }
    const threeChar = expr.slice(i, i + 3);
    if (threeChar === '===' || threeChar === '!==') {
      tokens.push({ type: 'op', value: threeChar });
      i += 3;
      continue;
    }
    const twoChar = expr.slice(i, i + 2);
    if (
      twoChar === '==' ||
      twoChar === '!=' ||
      twoChar === '<=' ||
      twoChar === '>=' ||
      twoChar === '&&' ||
      twoChar === '||'
    ) {
      tokens.push({ type: 'op', value: twoChar });
      i += 2;
      continue;
    }
    if ('+-*/%<>!'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    if (/[a-zA-Z_$]/.test(ch)) {
      let id = '';
      while (i < expr.length && /[a-zA-Z0-9_$]/.test(expr[i])) {
        id += expr[i];
        i += 1;
      }
      if (id === 'true' || id === 'false') {
        tokens.push({ type: 'bool', value: id });
      } else {
        tokens.push({ type: 'ident', value: id });
      }
      continue;
    }
    throw new Error(`Niedozwolony znak w wyrażeniu symulacji: "${ch}"`);
  }
  tokens.push({ type: 'eof', value: '' });
  return tokens;
}

const DISALLOWED_PROPS = new Set(['__proto__', 'prototype', 'constructor']);

/**
 * Sandboxed AST recursive-descent evaluator with zero eval/Function code execution.
 */
export function evaluateSafeExpression(
  expression: string,
  variables: Record<string, unknown>,
): unknown {
  const trimmed = expression.trim();
  if (!trimmed) return true;
  if (trimmed.length > 512) {
    throw new Error('Wyrażenie przekracza limit 512 znaków.');
  }

  const tokens = tokenize(trimmed);
  let pos = 0;
  const peek = () => tokens[pos] ?? { type: 'eof', value: '' };
  const consume = () => tokens[pos++];

  const parseTernary = (): unknown => {
    const cond = parseOr();
    if (peek().type === 'qmark') {
      consume();
      const whenTrue = parseTernary();
      if (peek().type !== 'colon') throw new Error('Oczekiwano ":" w operatorze ? :');
      consume();
      const whenFalse = parseTernary();
      return cond ? whenTrue : whenFalse;
    }
    return cond;
  };

  const parseOr = (): unknown => {
    let left = parseAnd();
    while (peek().type === 'op' && peek().value === '||') {
      consume();
      const right = parseAnd();
      left = Boolean(left) || Boolean(right);
    }
    return left;
  };

  const parseAnd = (): unknown => {
    let left = parseEquality();
    while (peek().type === 'op' && peek().value === '&&') {
      consume();
      const right = parseEquality();
      left = Boolean(left) && Boolean(right);
    }
    return left;
  };

  const parseEquality = (): unknown => {
    let left = parseRelational();
    while (
      peek().type === 'op' &&
      (peek().value === '==' ||
        peek().value === '===' ||
        peek().value === '!=' ||
        peek().value === '!==')
    ) {
      const op = consume().value;
      const right = parseRelational();
      if (op === '==' || op === '===') left = left === right;
      else left = left !== right;
    }
    return left;
  };

  const parseRelational = (): unknown => {
    let left = parseAdditive();
    while (
      peek().type === 'op' &&
      (peek().value === '<' ||
        peek().value === '<=' ||
        peek().value === '>' ||
        peek().value === '>=')
    ) {
      const op = consume().value;
      const right = parseAdditive();
      const a = Number(left);
      const b = Number(right);
      if (op === '<') left = a < b;
      else if (op === '<=') left = a <= b;
      else if (op === '>') left = a > b;
      else left = a >= b;
    }
    return left;
  };

  const parseAdditive = (): unknown => {
    let left = parseMultiplicative();
    while (peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseMultiplicative();
      if (op === '+') {
        left =
          typeof left === 'string' || typeof right === 'string'
            ? `${String(left)}${String(right)}`
            : Number(left) + Number(right);
      } else {
        left = Number(left) - Number(right);
      }
    }
    return left;
  };

  const parseMultiplicative = (): unknown => {
    let left = parseUnary();
    while (
      peek().type === 'op' &&
      (peek().value === '*' || peek().value === '/' || peek().value === '%')
    ) {
      const op = consume().value;
      const right = parseUnary();
      if (op === '*') left = Number(left) * Number(right);
      else if (op === '/') left = Number(right) === 0 ? 0 : Number(left) / Number(right);
      else left = Number(right) === 0 ? 0 : Number(left) % Number(right);
    }
    return left;
  };

  const parseUnary = (): unknown => {
    if (peek().type === 'op' && peek().value === '!') {
      consume();
      return !parseUnary();
    }
    if (peek().type === 'op' && peek().value === '-') {
      consume();
      return -Number(parseUnary());
    }
    return parsePrimary();
  };

  const parsePrimary = (): unknown => {
    const t = peek();
    if (t.type === 'num') {
      consume();
      return Number(t.value);
    }
    if (t.type === 'str') {
      consume();
      return t.value;
    }
    if (t.type === 'bool') {
      consume();
      return t.value === 'true';
    }
    if (t.type === 'paren' && t.value === '(') {
      consume();
      const val = parseTernary();
      if (peek().type !== 'paren' || peek().value !== ')') {
        throw new Error('Brakujący nawias zamykający ")"');
      }
      consume();
      return val;
    }
    if (t.type === 'ident') {
      consume();
      if (t.value === 'null') return null;
      if (t.value === 'undefined') return undefined;
      if (DISALLOWED_PROPS.has(t.value)) {
        throw new Error(`Dostęp do zabronionej właściwości "${t.value}" został zablokowany.`);
      }
      let cur: unknown = variables[t.value];
      while (peek().type === 'dot') {
        consume();
        const propTok = peek();
        if (propTok.type !== 'ident') throw new Error('Oczekiwano nazwy właściwości po "."');
        consume();
        if (DISALLOWED_PROPS.has(propTok.value)) {
          throw new Error(`Dostęp do zabronionej właściwości "${propTok.value}" został zablokowany.`);
        }
        cur =
          cur && typeof cur === 'object'
            ? (cur as Record<string, unknown>)[propTok.value]
            : undefined;
      }
      return cur;
    }
    throw new Error(`Nieoczekiwany token "${t.value}" w wyrażeniu symulacji.`);
  };

  return parseTernary();
}
