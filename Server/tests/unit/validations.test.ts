import { describe, expect, it } from 'vitest';
import {
  registerValidationSchema,
  loginValidationSchema,
} from '../../src/modules/auth/auth.validation.js';
import { updateProfileValidationSchema } from '../../src/modules/user/user.validation.js';
import { createEnrollmentValidationSchema } from '../../src/modules/enrollment/enrollment.validation.js';
import {
  createExamValidationSchema,
  createQuestionValidationSchema,
  bulkCreateQuestionsValidationSchema,
  submitExamValidationSchema,
  syncDraftValidationSchema,
} from '../../src/modules/exam/exam.validation.js';
import {
  createCourseValidationSchema,
  bulkDeleteCoursesValidationSchema,
} from '../../src/modules/course/course.validation.js';
import {
  verifyEnrollmentValidationSchema,
  updateUserRoleValidationSchema,
  updateUserStatusValidationSchema,
} from '../../src/modules/admin/admin.validation.js';
import { updatePaymentSettingsValidationSchema } from '../../src/modules/paymentSettings/paymentSettings.validation.js';

const validRegisterPayload = {
  name: '  রাকিব হাসান  ',
  fatherName: 'কামাল হাসান',
  district: 'ঢাকা',
  upazila: 'মিরপুর',
  institution: 'নটর ডেম কলেজ',
  email: '  Student@Example.COM ',
  phone: '01711223344',
  facebookUrl: 'https://www.facebook.com/rakib.hasan',
  password: 'password123',
};

describe('Auth & User validation schemas', () => {
  it('accepts valid registration data and normalizes email & whitespace', () => {
    const parsed = registerValidationSchema.parse(validRegisterPayload);
    expect(parsed.email).toBe('student@example.com');
    expect(parsed.name).toBe('রাকিব হাসান');
  });

  it('rejects invalid Bangladesh mobile numbers and non-Facebook URLs', () => {
    const badPhone = registerValidationSchema.safeParse({
      ...validRegisterPayload,
      phone: '01211223344',
    });
    expect(badPhone.success).toBe(false);

    const badFb = registerValidationSchema.safeParse({
      ...validRegisterPayload,
      facebookUrl: 'https://twitter.com/rakib',
    });
    expect(badFb.success).toBe(false);
  });

  it('validates login email normalization and non-empty password', () => {
    const parsed = loginValidationSchema.parse({
      email: ' ADMIN@GeniusSquad.COM ',
      password: 'secret',
    });
    expect(parsed.email).toBe('admin@geniussquad.com');
    expect(loginValidationSchema.safeParse({ email: 'a@b.com', password: '' }).success).toBe(false);
  });

  it('allows optional empty strings and enforces currentPassword when changing password', () => {
    const parsed = updateProfileValidationSchema.safeParse({
      name: 'নতুন নাম',
      facebookUrl: '',
      password: '',
    });
    expect(parsed.success).toBe(true);

    const shortPw = updateProfileValidationSchema.safeParse({
      currentPassword: 'oldpassword',
      password: '12345',
    });
    expect(shortPw.success).toBe(false);

    const missingCurrent = updateProfileValidationSchema.safeParse({
      password: 'newpassword123',
    });
    expect(missingCurrent.success).toBe(false);

    const validChange = updateProfileValidationSchema.safeParse({
      currentPassword: 'oldpassword123',
      password: 'newpassword123',
    });
    expect(validChange.success).toBe(true);
  });
});

describe('Enrollment validation schema', () => {
  it('normalizes transactionId to uppercase trimmed and enforces BD phone & method', () => {
    const parsed = createEnrollmentValidationSchema.parse({
      courseId: 'ssc-final-revision',
      paymentMethod: 'BKASH',
      senderNumber: '01811223344',
      transactionId: '  trx998877  ',
    });
    expect(parsed.transactionId).toBe('TRX998877');

    expect(
      createEnrollmentValidationSchema.safeParse({
        courseId: 'ssc-final-revision',
        paymentMethod: 'ROCKET',
        senderNumber: '01811223344',
        transactionId: 'TRX12345',
      }).success
    ).toBe(false);

    expect(
      createEnrollmentValidationSchema.safeParse({
        courseId: 'ssc-final-revision',
        paymentMethod: 'NAGAD',
        senderNumber: '01811223344',
        transactionId: '12345',
      }).success
    ).toBe(false);
  });
});

describe('Exam, Course & Admin validation schemas', () => {
  it('enforces exam duration, negativeMarking bounds, and question option counts', () => {
    expect(
      createExamValidationSchema.safeParse({
        title: 'ফিজিক্স মডেল টেস্ট',
        durationMinutes: 60,
        negativeMarking: 0.25,
      }).success
    ).toBe(true);

    expect(
      createExamValidationSchema.safeParse({
        title: 'ফিজিক্স মডেল টেস্ট',
        durationMinutes: 301,
      }).success
    ).toBe(false);

    expect(
      createQuestionValidationSchema.safeParse({
        question: 'প্রশ্ন ১?',
        options: ['শুধু একটি অপশন'],
        correctOption: 0,
      }).success
    ).toBe(false);

    const hundredQuestions = Array.from({ length: 101 }, (_, i) => ({
      question: `প্রশ্ন ${i + 1}`,
      options: ['ক', 'খ'],
      correctOption: 0,
    }));
    expect(
      bulkCreateQuestionsValidationSchema.safeParse({ questions: hundredQuestions }).success
    ).toBe(false);

    expect(submitExamValidationSchema.parse({}).answers).toEqual({});
    expect(
      syncDraftValidationSchema.safeParse({ answers: { q1: 2, q2: null } }).success
    ).toBe(true);
  });

  it('enforces course creation fields and admin role promotion enum (no SUPER_ADMIN)', () => {
    expect(
      createCourseValidationSchema.safeParse({
        level: 'HSC',
        title: 'HSC Master',
        subtitle: 'Science Full',
        subjects: ['Physics'],
        services: ['Live Class'],
        price: 2990,
        oldPrice: 4000,
        privateGroupUrl: 'https://facebook.com/groups/hsc',
      }).success
    ).toBe(true);

    expect(bulkDeleteCoursesValidationSchema.safeParse({ courseIds: [] }).success).toBe(false);
    expect(
      createCourseValidationSchema.safeParse({
        level: 'SSC',
        title: 'XSS Course Test',
        subtitle: 'Safety check',
        subjects: ['Math'],
        services: ['Live'],
        price: 1000,
        oldPrice: 1500,
        privateGroupUrl: 'javascript:alert(1)',
      }).success
    ).toBe(false);
    expect(
      createCourseValidationSchema.safeParse({
        level: 'SSC',
        title: 'XSS Thumb Test',
        subtitle: 'Safety check',
        subjects: ['Math'],
        services: ['Live'],
        price: 1000,
        oldPrice: 1500,
        privateGroupUrl: 'https://facebook.com/groups/safe',
        thumbnailUrl: 'javascript:alert(1)',
      }).success
    ).toBe(false);
    expect(verifyEnrollmentValidationSchema.safeParse({ status: 'APPROVED' }).success).toBe(true);
    expect(updateUserRoleValidationSchema.safeParse({ role: 'SUPER_ADMIN' }).success).toBe(false);
    expect(updateUserStatusValidationSchema.safeParse({ isSuspended: true }).success).toBe(true);
  });

  it('normalizes and validates bKash/Nagad payment settings numbers and safe QR URLs', () => {
    const parsed = updatePaymentSettingsValidationSchema.parse({
      bkashNumber: '০১৮১২-৩৪৫৬৭৮',
      nagadNumber: '+8801912345678',
      bkashQrUrl: 'https://cdn.example.com/bkash-qr.png',
      nagadQrUrl: '',
    });

    expect(parsed.bkashNumber).toBe('01812345678');
    expect(parsed.nagadNumber).toBe('01912345678');
    expect(parsed.bkashQrUrl).toBe('https://cdn.example.com/bkash-qr.png');
    expect(parsed.nagadQrUrl).toBeNull();

    expect(
      updatePaymentSettingsValidationSchema.safeParse({
        bkashNumber: '01200000000',
      }).success
    ).toBe(false);

    expect(
      updatePaymentSettingsValidationSchema.safeParse({
        bkashQrUrl: 'javascript:alert(1)',
      }).success
    ).toBe(false);

    expect(
      updatePaymentSettingsValidationSchema.safeParse({
        nagadQrUrl: '/uploads/../secret.png',
      }).success
    ).toBe(false);

    expect(updatePaymentSettingsValidationSchema.safeParse({}).success).toBe(false);
  });
});
