import { z } from 'zod';

function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSafeThumbnailUrl(value: string): boolean {
  if (!value) return true;
  if (value.startsWith('/uploads/') || value.startsWith('/assets/')) {
    return !value.includes('..') && !value.includes('\\');
  }
  return isSafeHttpUrl(value);
}

const safePrivateGroupUrlSchema = z
  .string()
  .trim()
  .refine(isSafeHttpUrl, 'শুধুমাত্র বৈধ http:// বা https:// ফেসবুক প্রাইভেট গ্রুপ লিংক দিন।');

const safeThumbnailUrlSchema = z
  .string()
  .trim()
  .refine(
    isSafeThumbnailUrl,
    'ছবির লিংকটি অবশ্যই বৈধ http(s) URL অথবা /uploads/ পাথ হতে হবে।'
  )
  .optional()
  .nullable();

export const createCourseValidationSchema = z.object({
  id: z.string().trim().min(2, 'কোর্স আইডি / স্লাগ কমপক্ষে ২ অক্ষরের হতে হবে।').optional(),
  level: z.enum(['SSC', 'HSC'], {
    error: 'কোর্সের লেভেল (SSC অথবা HSC) নির্বাচন করুন।',
  }),
  title: z.string().trim().min(3, 'কোর্সের শিরোনাম কমপক্ষে ৩ অক্ষরের হতে হবে।'),
  subtitle: z.string().trim().min(3, 'কোর্সের সাব-টাইটেল কমপক্ষে ৩ অক্ষরের হতে হবে।'),
  subjects: z.array(z.string().trim()).min(1, 'কমপক্ষে একটি বিষয় বা সাবজেক্ট যোগ করুন।'),
  services: z.array(z.string().trim()).min(1, 'কমপক্ষে একটি সুবিধা বা ফিচার যোগ করুন।'),
  price: z.number().int().nonnegative('কোর্সের মূল্য ধনাত্মক সংখ্যা হতে হবে।'),
  oldPrice: z.number().int().nonnegative('আগের মূল্য ধনাত্মক সংখ্যা হতে হবে।'),
  privateGroupUrl: safePrivateGroupUrlSchema,
  thumbnailUrl: safeThumbnailUrlSchema,
  isActive: z.boolean().optional(),
});

export const updateCourseValidationSchema = z.object({
  level: z.enum(['SSC', 'HSC']).optional(),
  title: z.string().trim().min(3).optional(),
  subtitle: z.string().trim().min(3).optional(),
  subjects: z.array(z.string().trim()).min(1).optional(),
  services: z.array(z.string().trim()).min(1).optional(),
  price: z.number().int().nonnegative().optional(),
  oldPrice: z.number().int().nonnegative().optional(),
  privateGroupUrl: safePrivateGroupUrlSchema.optional(),
  thumbnailUrl: safeThumbnailUrlSchema,
  isActive: z.boolean().optional(),
});

export const toggleCourseStatusValidationSchema = z.object({
  isActive: z.boolean().optional(),
});

export const bulkDeleteCoursesValidationSchema = z.object({
  courseIds: z.array(z.string().trim().min(1)).min(1, 'কমপক্ষে একটি কোর্স আইডি প্রদান করুন।'),
});
