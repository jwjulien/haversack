import { describe, expect, it } from 'vitest';
import { evaluateCondition, resolveVisibleQuestions } from './conditions';
import type { Condition, DerivedVariables, Question } from './types';

const sampleDerived: DerivedVariables = {
  duration_days: 6,
  nights: 5,
  people: 2,
  month: 1,
  departure_weekday: 5,
};

describe('condition evaluation', () => {
  it('treats null condition as always true', () => {
    expect(evaluateCondition(null, {}, sampleDerived)).toBe(true);
  });

  it('evaluates question and derived variable comparisons', () => {
    const answers = {
      dog: 'travel',
      activities: ['hiking', 'kayaking'],
      has_boat: true,
      flying: false,
      dogs_count: 2,
    };

    expect(evaluateCondition({ q: 'dog', eq: 'travel' }, answers, sampleDerived)).toBe(true);
    expect(evaluateCondition({ q: 'dog', neq: 'none' }, answers, sampleDerived)).toBe(true);
    expect(evaluateCondition({ q: 'activities', contains: 'hiking' }, answers, sampleDerived)).toBe(
      true,
    );
    expect(evaluateCondition({ q: 'activities', in: ['swimming', 'kayaking'] }, answers, sampleDerived)).toBe(
      true,
    );
    expect(evaluateCondition({ q: 'activities', not_in: ['skiing'] }, answers, sampleDerived)).toBe(
      true,
    );
    expect(evaluateCondition({ q: 'has_boat', is_true: true }, answers, sampleDerived)).toBe(true);
    expect(evaluateCondition({ q: 'flying', is_false: true }, answers, sampleDerived)).toBe(true);
    expect(evaluateCondition({ q: 'dogs_count', gte: 2 }, answers, sampleDerived)).toBe(true);
    expect(evaluateCondition({ var: 'duration_days', gt: 4 }, answers, sampleDerived)).toBe(true);
    expect(evaluateCondition({ var: 'month', in: [11, 12, 1, 2, 3] }, answers, sampleDerived)).toBe(
      true,
    );
  });

  it('evaluates nested all/any/not groups', () => {
    const cond: Condition = {
      all: [
        { q: 'lodging', eq: 'tent' },
        {
          any: [{ var: 'duration_days', gt: 4 }, { q: 'camp_access', eq: 'hike_in' }],
        },
        { not: { q: 'dog', eq: 'boarding' } },
      ],
    };

    expect(
      evaluateCondition(cond, { lodging: 'tent', dog: 'travel' }, sampleDerived),
    ).toBe(true);
    expect(
      evaluateCondition(cond, { lodging: 'tent', dog: 'boarding' }, sampleDerived),
    ).toBe(false);
  });

  it('safely evaluates comparisons against null derived variables to false', () => {
    const ideaDerived: DerivedVariables = {
      duration_days: null,
      nights: null,
      people: 2,
      month: null,
      departure_weekday: null,
    };

    expect(evaluateCondition({ var: 'duration_days', gt: 4 }, {}, ideaDerived)).toBe(false);
    expect(evaluateCondition({ var: 'month', in: [12, 1, 2] }, {}, ideaDerived)).toBe(false);
    expect(evaluateCondition({ var: 'duration_days', neq: 4 }, {}, ideaDerived)).toBe(false);
  });

  it('strips answers for questions hidden by show_when', () => {
    const questions: Question[] = [
      {
        id: 'q1',
        key: 'lodging',
        label: 'Lodging',
        type: 'single',
        order: 1,
        show_when: null,
      },
      {
        id: 'q2',
        key: 'camp_access',
        label: 'Camp access',
        type: 'single',
        order: 2,
        show_when: { q: 'lodging', eq: 'tent' },
      },
    ];

    const hidden = resolveVisibleQuestions(
      questions,
      { lodging: 'trailer', camp_access: 'hike_in' },
      sampleDerived,
    );
    expect(hidden.visibleQuestionKeys).toEqual(['lodging']);
    expect(hidden.activeAnswers).toEqual({ lodging: 'trailer' });

    const shown = resolveVisibleQuestions(
      questions,
      { lodging: 'tent', camp_access: 'hike_in' },
      sampleDerived,
    );
    expect(shown.visibleQuestionKeys).toEqual(['lodging', 'camp_access']);
    expect(shown.activeAnswers).toEqual({ lodging: 'tent', camp_access: 'hike_in' });
  });
});
