import { describe, expect, it } from 'vitest';
import { evaluateQuantityExpr } from './quantity';
import type { DerivedVariables } from './types';

const derived: DerivedVariables = {
  duration_days: 5,
  nights: 4,
  people: 2,
  month: 7,
  departure_weekday: 5,
};

describe('evaluateQuantityExpr', () => {
  it('defaults to 1 when expression is null or empty', () => {
    expect(evaluateQuantityExpr(null, {}, derived)).toBe(1);
    expect(evaluateQuantityExpr('   ', {}, derived)).toBe(1);
  });

  it('evaluates numeric literals, derived variables, and arithmetic', () => {
    expect(evaluateQuantityExpr('3', {}, derived)).toBe(3);
    expect(evaluateQuantityExpr('people', {}, derived)).toBe(2);
    expect(evaluateQuantityExpr('nights + 1', {}, derived)).toBe(5);
    expect(evaluateQuantityExpr('(nights + 1) * people', {}, derived)).toBe(10);
    expect(evaluateQuantityExpr('var.duration_days * 2', {}, derived)).toBe(10);
  });

  it('supports math helpers and question answers', () => {
    expect(evaluateQuantityExpr('ceil(nights / 3) * people', {}, derived)).toBe(4);
    expect(evaluateQuantityExpr('max(2, extra_towels)', { extra_towels: 5 }, derived)).toBe(5);
  });

  it('clamps non-positive or malformed expressions safely to 1', () => {
    expect(evaluateQuantityExpr('0', {}, derived)).toBe(1);
    expect(evaluateQuantityExpr('nights - 10', {}, derived)).toBe(1);
    expect(evaluateQuantityExpr('not a valid +++ expr', {}, derived)).toBe(1);
  });
});
