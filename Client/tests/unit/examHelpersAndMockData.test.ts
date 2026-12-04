import { describe, expect, it } from 'vitest';
import {
  getOptionLabel,
  formatBengaliDuration,
  formatTimerDisplay,
  formatBengaliNumberDecimal,
} from '../../src/lib/examHelpers';
import {
  toBengaliNumber,
  parseBengaliPrice,
  normalizeBdPhoneInput,
  formatBdPhoneBengali,
  getStoredUser,
  setStoredUser,
  getStoredEnrollments,
  saveEnrollment,
  updateEnrollmentStatus,
  type Enrollment,
  type UserProfile,
} from '../../src/data/mockData';

describe('examHelpers & Bengali numeral utilities', () => {
  it('maps MCQ option indices to Bengali letters and falls back after index 4', () => {
    expect(getOptionLabel(0)).toBe('ক');
    expect(getOptionLabel(1)).toBe('খ');
    expect(getOptionLabel(4)).toBe('ঙ');
    expect(getOptionLabel(5)).toBe('6');
  });

  it('formats durations into Bengali seconds/minutes cleanly', () => {
    expect(formatBengaliDuration(-5)).toBe('০ সেকেন্ড');
    expect(formatBengaliDuration(45)).toBe('৪৫ সেকেন্ড');
    expect(formatBengaliDuration(120)).toBe('২ মিনিট');
    expect(formatBengaliDuration(125)).toBe('২ মি. ৫ সে.');
  });

  it('formats timer displays with optional hours and zero-padding', () => {
    expect(formatTimerDisplay(-10)).toBe('00:00');
    expect(formatTimerDisplay(65)).toBe('01:05');
    expect(formatTimerDisplay(3661)).toBe('01:01:01');
  });

  it('formats decimal scores and integers into Bengali digits without trailing zeroes', () => {
    expect(formatBengaliNumberDecimal(10)).toBe('১০');
    expect(formatBengaliNumberDecimal(1.5)).toBe('১.৫');
    expect(formatBengaliNumberDecimal(1.25)).toBe('১.২৫');
    expect(formatBengaliNumberDecimal(-0.25)).toBe('-০.২৫');
  });

  it('converts numbers and parses Bengali price strings accurately', () => {
    expect(toBengaliNumber(2490)).toBe('২,৪৯০');
    expect(parseBengaliPrice('৳ ২,৪৯০')).toBe(2490);
    expect(parseBengaliPrice('৳০')).toBe(0);
    expect(parseBengaliPrice('')).toBe(0);
  });

  it('normalizes and formats Bangladeshi phone numbers into Bengali numerals', () => {
    expect(normalizeBdPhoneInput('০১৮১২-৩৪৫৬৭৮')).toBe('01812345678');
    expect(normalizeBdPhoneInput('+8801912345678')).toBe('01912345678');
    expect(formatBdPhoneBengali('01700000000')).toBe('০১৭০০-০০০০০০');
    expect(formatBdPhoneBengali('01812345678')).toBe('০১৮১২-৩৪৫৬৭৮');
  });
});

describe('mockData localStorage helpers', () => {
  it('stores and retrieves valid user while purging legacy demo accounts', () => {
    const validUser: UserProfile = {
      id: 'u1',
      name: 'তানভীর আহমেদ',
      father_name: 'রফিক আহমেদ',
      district: 'ঢাকা',
      upazila: 'মিরপুর',
      institution: 'ঢাকা কলেজ',
      email: 'tanvir@example.com',
      phone: '01711223344',
      facebook_url: 'https://facebook.com/tanvir',
      role: 'STUDENT',
    };

    setStoredUser(validUser);
    expect(getStoredUser()?.email).toBe('tanvir@example.com');

    localStorage.setItem('gs_current_user', JSON.stringify({ email: 'nabila@example.com' }));
    expect(getStoredUser()).toBeNull();
    expect(localStorage.getItem('gs_current_user')).toBeNull();

    localStorage.setItem('gs_current_user', '{invalid-json');
    expect(getStoredUser()).toBeNull();
  });

  it('saves, updates, and strips legacy dummy enrollments safely', () => {
    localStorage.setItem(
      'gs_enrollments',
      JSON.stringify([
        { id: 'enr_101', studentName: 'নাবিলা রহমান', studentEmail: 'nabila@example.com' },
      ])
    );
    expect(getStoredEnrollments()).toEqual([]);

    const enr: Enrollment = {
      id: 'enr_live_1',
      userId: 'u1',
      studentName: 'তানভীর',
      studentPhone: '01711223344',
      studentEmail: 'tanvir@example.com',
      facebookUrl: 'https://facebook.com/tanvir',
      institution: 'ঢাকা কলেজ',
      district: 'ঢাকা',
      courseId: 'ssc-final-revision',
      courseTitle: 'Final Revision Batch',
      amount: '2490',
      paymentMethod: 'bKash',
      senderNumber: '01711223344',
      transactionId: 'TRX998877',
      status: 'PENDING',
      createdAt: 'আজ',
    };

    const saved = saveEnrollment(enr);
    expect(saved).toHaveLength(1);

    const updated = updateEnrollmentStatus('enr_live_1', 'APPROVED');
    expect(updated[0].status).toBe('APPROVED');
    expect(updated[0].verifiedAt).toBeTruthy();
  });
});
