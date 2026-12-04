import { z } from 'zod';

const bdPhoneRegex = /^01[3-9]\d{8}$/;

const BENGALI_TO_ENGLISH_DIGITS: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export function normalizeBdPhone(raw: string): string {
  const ascii = raw
    .trim()
    .split('')
    .map((ch) => BENGALI_TO_ENGLISH_DIGITS[ch] ?? ch)
    .join('')
    .replace(/[\s\-()]/g, '');

  if (ascii.startsWith('+880') && ascii.length === 14) {
    return ascii.slice(3);
  }
  if (ascii.startsWith('880') && ascii.length === 13) {
    return ascii.slice(2);
  }
  return ascii;
}

function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeQrImageUrl(value: string): boolean {
  if (!value) return true;
  if (
    (value.startsWith('/uploads/') ||
      value.startsWith('/assets/') ||
      value.startsWith('/api/v1/payment-settings/qr/')) &&
    !value.includes('..') &&
    !value.includes('\\')
  ) {
    return true;
  }
  return isSafeHttpUrl(value);
}

const optionalBdPhoneSchema = z
  .string()
  .transform(normalizeBdPhone)
  .refine(
    (val) => bdPhoneRegex.test(val),
    'সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন (যেমন: 01700000000)'
  )
  .optional();

const optionalQrUrlSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    const trimmed = val.trim();
    return trimmed.length === 0 ? null : trimmed;
  })
  .refine(
    (val) => val === undefined || val === null || isSafeQrImageUrl(val),
    'QR ছবির লিংকটি অবশ্যই বৈধ http(s) URL অথবা অনুমোদিত আপলোড পাথ হতে হবে।'
  );

export const updatePaymentSettingsValidationSchema = z
  .object({
    bkashNumber: optionalBdPhoneSchema,
    nagadNumber: optionalBdPhoneSchema,
    bkashQrUrl: optionalQrUrlSchema,
    nagadQrUrl: optionalQrUrlSchema,
  })
  .refine(
    (data) =>
      data.bkashNumber !== undefined ||
      data.nagadNumber !== undefined ||
      data.bkashQrUrl !== undefined ||
      data.nagadQrUrl !== undefined,
    { message: 'আপডেট করার জন্য কমপক্ষে একটি তথ্য প্রদান করুন।' }
  );
