import type { AnswersMap, DerivedVariables } from './types';

type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: '+' | '-' | '*' | '/' }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let start = i;
      while (i < expr.length && /[0-9.]/.test(expr[i])) i++;
      const num = Number(expr.slice(start, i));
      if (!Number.isFinite(num)) {
        throw new Error(`Invalid number literal in quantity expression: "${expr}"`);
      }
      tokens.push({ type: 'number', value: num });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let start = i;
      while (i < expr.length && /[a-zA-Z0-9_.]/.test(expr[i])) i++;
      tokens.push({ type: 'ident', value: expr.slice(start, i) });
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }

    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }

    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }

    throw new Error(`Unexpected character "${ch}" in quantity expression: "${expr}"`);
  }

  return tokens;
}

class Parser {
  private pos = 0;

  constructor(
    private readonly tokens: Token[],
    private readonly lookup: (name: string) => number,
  ) {}

  parse(): number {
    const value = this.parseAddSub();
    if (this.pos < this.tokens.length) {
      throw new Error('Unexpected trailing tokens in quantity expression');
    }
    return value;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    const tok = this.tokens[this.pos];
    if (!tok) throw new Error('Unexpected end of quantity expression');
    this.pos++;
    return tok;
  }

  private parseAddSub(): number {
    let left = this.parseMulDiv();
    while (true) {
      const tok = this.peek();
      if (tok?.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        this.consume();
        const right = this.parseMulDiv();
        left = tok.value === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  private parseMulDiv(): number {
    let left = this.parseUnary();
    while (true) {
      const tok = this.peek();
      if (tok?.type === 'op' && (tok.value === '*' || tok.value === '/')) {
        this.consume();
        const right = this.parseUnary();
        if (tok.value === '*') {
          left = left * right;
        } else {
          left = right === 0 ? 0 : left / right;
        }
      } else {
        break;
      }
    }
    return left;
  }

  private parseUnary(): number {
    const tok = this.peek();
    if (tok?.type === 'op' && (tok.value === '+' || tok.value === '-')) {
      this.consume();
      const val = this.parseUnary();
      return tok.value === '-' ? -val : val;
    }
    return this.parsePrimary();
  }

  private parsePrimary(): number {
    const tok = this.peek();
    if (!tok) {
      throw new Error('Unexpected end of quantity expression');
    }

    if (tok.type === 'number') {
      this.consume();
      return tok.value;
    }

    if (tok.type === 'ident') {
      this.consume();
      if (this.peek()?.type === 'lparen') {
        this.consume(); // '('
        const args: number[] = [];
        if (this.peek()?.type !== 'rparen') {
          args.push(this.parseAddSub());
          while (this.peek()?.type === 'comma') {
            this.consume();
            args.push(this.parseAddSub());
          }
        }
        const close = this.consume();
        if (close.type !== 'rparen') {
          throw new Error(`Expected ")" after arguments to ${tok.value}`);
        }
        return this.evalFunction(tok.value, args);
      }
      return this.lookup(tok.value);
    }

    if (tok.type === 'lparen') {
      this.consume();
      const val = this.parseAddSub();
      const close = this.consume();
      if (close.type !== 'rparen') {
        throw new Error('Expected ")" in quantity expression');
      }
      return val;
    }

    throw new Error('Invalid token in quantity expression');
  }

  private evalFunction(name: string, args: number[]): number {
    switch (name) {
      case 'ceil':
        return Math.ceil(args[0] ?? 0);
      case 'floor':
        return Math.floor(args[0] ?? 0);
      case 'round':
        return Math.round(args[0] ?? 0);
      case 'min':
        return args.length ? Math.min(...args) : 0;
      case 'max':
        return args.length ? Math.max(...args) : 0;
      default:
        throw new Error(`Unsupported function "${name}" in quantity expression`);
    }
  }
}

/**
 * Safely evaluates a quantity expression (e.g. "2", "people", "nights + 1", "ceil(nights / 2) * people")
 * without using eval or Function(). Clamps result to a minimum integer of 1.
 */
export function evaluateQuantityExpr(
  expr: string | null | undefined,
  answers: AnswersMap,
  derived: DerivedVariables,
): number {
  const trimmed = expr?.trim();
  if (!trimmed) return 1;

  const lookup = (rawName: string): number => {
    const name = rawName.startsWith('var.') ? rawName.slice(4) : rawName;

    if (name in derived) {
      const val = derived[name as keyof DerivedVariables];
      return typeof val === 'number' && Number.isFinite(val) ? val : 0;
    }

    const answer = answers[name];
    if (typeof answer === 'number' && Number.isFinite(answer)) {
      return answer;
    }
    if (typeof answer === 'boolean') {
      return answer ? 1 : 0;
    }
    return 0;
  };

  try {
    const tokens = tokenize(trimmed);
    if (tokens.length === 0) return 1;
    const raw = new Parser(tokens, lookup).parse();
    if (!Number.isFinite(raw)) return 1;
    return Math.max(1, Math.round(raw));
  } catch {
    return 1;
  }
}
