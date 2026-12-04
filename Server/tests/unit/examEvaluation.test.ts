import { describe, expect, it } from 'vitest';
import {
  evaluateExamAnswers,
  validateQuestionOptions,
  type QuestionForEvaluation,
} from '../../src/modules/exam/exam.service.js';
import { AppError } from '../../src/lib/AppError.js';

const sampleQuestions: QuestionForEvaluation[] = [
  {
    id: 'q1',
    question: 'নিউটনের দ্বিতীয় সূত্র কোনটি?',
    options: ['F = ma', 'E = mc^2', 'V = IR', 'P = VI'],
    correctOption: 0,
    explanation: 'বল = ভর × ত্বরণ',
    marks: 1,
    orderIndex: 0,
  },
  {
    id: 'q2',
    question: 'পানির রাসায়নিক সংকেত কী?',
    options: ['CO2', 'H2O', 'NaCl', 'O2'],
    correctOption: 1,
    explanation: null,
    marks: 2,
    orderIndex: 1,
  },
  {
    id: 'q3',
    question: 'আলোর বেগ কত?',
    options: ['3×10^8 m/s', '3×10^6 m/s', '3×10^5 m/s'],
    correctOption: 0,
    explanation: 'শূন্য মাধ্যমে আলোর বেগ 3×10^8 m/s',
    marks: 1,
    orderIndex: 2,
  },
];

describe('validateQuestionOptions', () => {
  it('accepts boundary option indices', () => {
    expect(() => validateQuestionOptions(['A', 'B', 'C', 'D'], 0)).not.toThrow();
    expect(() => validateQuestionOptions(['A', 'B', 'C', 'D'], 3)).not.toThrow();
  });

  it('rejects negative or out-of-range option indices with AppError(400)', () => {
    expect(() => validateQuestionOptions(['A', 'B'], -1)).toThrowError(AppError);
    expect(() => validateQuestionOptions(['A', 'B'], 2)).toThrowError(AppError);
  });
});

describe('evaluateExamAnswers', () => {
  it('calculates totalScore with fractional negative marking and precision rounding', () => {
    const result = evaluateExamAnswers(
      sampleQuestions,
      {
        q1: 0, // correct (+1)
        q2: 2, // wrong (-0.25)
        // q3 unattempted (0)
      },
      0.25
    );

    expect(result.correctCount).toBe(1);
    expect(result.wrongCount).toBe(1);
    expect(result.unattemptedCount).toBe(1);
    expect(result.totalQuestions).toBe(3);
    expect(result.totalScore).toBe(0.75);
    expect(result.cleanAnswers).toEqual({ q1: 0, q2: 2 });
    expect(result.answerSheet[0].isCorrect).toBe(true);
    expect(result.answerSheet[1].isCorrect).toBe(false);
    expect(result.answerSheet[2].selectedOption).toBeNull();
  });

  it('allows negative net totalScore when wrong penalties exceed earned marks', () => {
    const result = evaluateExamAnswers(
      sampleQuestions,
      { q1: 1, q2: 0, q3: 2 },
      0.33
    );

    expect(result.correctCount).toBe(0);
    expect(result.wrongCount).toBe(3);
    expect(result.totalScore).toBe(-0.99);
  });

  it('sanitizes out-of-range, non-integer, and null selections as unattempted', () => {
    const result = evaluateExamAnswers(
      sampleQuestions,
      {
        q1: -1,
        q2: 1.5,
        q3: 3, // sampleQuestions[2] only has 3 options (0..2)
      },
      0.5
    );

    expect(result.correctCount).toBe(0);
    expect(result.wrongCount).toBe(0);
    expect(result.unattemptedCount).toBe(3);
    expect(result.totalScore).toBe(0);
    expect(result.cleanAnswers).toEqual({});
  });
});
