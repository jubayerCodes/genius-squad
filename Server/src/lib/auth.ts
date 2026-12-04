import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import type { CookieOptions } from 'express';
import { AppError } from './AppError.js';

const DEV_FALLBACK_JWT_SECRET = 'genius_squad_jwt_super_secret_dev_key_2026_xyz';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (secret) {
    return secret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new AppError(500, 'সার্ভার কনফিগারেশন ত্রুটি: JWT_SECRET নির্ধারিত নয়।');
  }
  return DEV_FALLBACK_JWT_SECRET;
}

export const AUTH_COOKIE_NAME = 'genius_token';

/**
 * Derive a compact opaque password-version digest so password changes
 * invalidate all previously issued JWTs without exposing hash bytes.
 */
export function computePasswordVersion(passwordHash: string): string {
  return crypto
    .createHmac('sha256', getJwtSecret())
    .update(passwordHash)
    .digest('hex')
    .slice(0, 16);
}

export function getAuthCookieOptions(): CookieOptions {
  const isProduction = process.env.NODE_ENV === 'production';
  const sameSite = isProduction && process.env.SAME_SITE_COOKIES !== 'lax' ? 'none' : 'lax';
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite,
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days in milliseconds
    path: '/',
  };
}

export interface TokenPayload {
  userId: string;
  email: string;
  role: Role;
  name: string;
  pwdVer?: string;
}

export function signToken(payload: TokenPayload): string {
  return jwt.sign(payload, getJwtSecret(), {
    expiresIn: JWT_EXPIRES_IN as any,
  });
}

export function verifyToken(token: string): TokenPayload {
  try {
    return jwt.verify(token, getJwtSecret()) as TokenPayload;
  } catch (error: any) {
    if (error.name === 'TokenExpiredError') {
      throw new AppError(401, 'আপনার সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার লগইন করুন।');
    }
    throw new AppError(401, 'অবৈধ অথেনটিকেশন টোকেন। আবার লগইন করুন।');
  }
}
