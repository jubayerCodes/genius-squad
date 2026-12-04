import multer from 'multer';
import path from 'path';
import fs from 'fs';
import os from 'os';
import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../lib/AppError.js';

export const MAX_COURSE_IMAGE_BYTES = 4 * 1024 * 1024; // 4MB (safe under Vercel's 4.5MB serverless limit)

let uploadDir = path.join(process.cwd(), 'uploads', 'courses');

try {
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
} catch {
  // Read-only filesystem fallback (e.g., Vercel serverless functions)
  uploadDir = path.join(os.tmpdir(), 'uploads', 'courses');
  try {
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
  } catch {
    // Ignore in read-only sandbox
  }
}

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function detectImageTypeFromMagicBytes(
  buffer: Buffer
): { ext: '.jpg' | '.png' | '.webp'; mimetype: string } | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: '.jpg', mimetype: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (pngSig.every((byte, idx) => buffer[idx] === byte)) {
    return { ext: '.png', mimetype: 'image/png' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: '.webp', mimetype: 'image/webp' };
  }

  return null;
}

const fileFilter = (
  _req: any,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (ALLOWED_MIME_TYPES.has(file.mimetype) && ALLOWED_EXTENSIONS.has(ext)) {
    cb(null, true);
  } else {
    cb(new AppError(400, 'শুধুমাত্র JPG, PNG অথবা WebP ফরম্যাটের ছবি আপলোড করা যাবে।'));
  }
};

export const courseImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_COURSE_IMAGE_BYTES,
  },
  fileFilter,
});

export function validateUploadedImageBuffer(buffer: Buffer): {
  ext: '.jpg' | '.png' | '.webp';
  mimetype: string;
} {
  const detected = detectImageTypeFromMagicBytes(buffer);
  if (!detected) {
    throw new AppError(
      400,
      'অবৈধ বা ক্ষতিগ্রস্ত ছবির ফাইল। শুধুমাত্র বৈধ JPG, PNG অথবা WebP ছবি আপলোড করুন।'
    );
  }
  return detected;
}

export function validateUploadedImage(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!req.file) {
    return next();
  }

  try {
    const detected = validateUploadedImageBuffer(req.file.buffer);
    req.file.mimetype = detected.mimetype;
    next();
  } catch (err) {
    next(err);
  }
}

export async function persistValidatedCourseImage(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.file) {
    return next();
  }

  let detected: { ext: '.jpg' | '.png' | '.webp'; mimetype: string };
  try {
    detected = validateUploadedImageBuffer(req.file.buffer);
  } catch (err) {
    return next(err);
  }

  try {
    await fs.promises.mkdir(uploadDir, { recursive: true });
    const safeFilename = `course-${Date.now()}-${Math.round(Math.random() * 1e9)}${detected.ext}`;
    const fullPath = path.join(uploadDir, safeFilename);
    await fs.promises.writeFile(fullPath, req.file.buffer);

    req.file.filename = safeFilename;
    req.file.path = fullPath;
    req.file.destination = uploadDir;
    req.file.mimetype = detected.mimetype;
    next();
  } catch (err) {
    next(err);
  }
}
