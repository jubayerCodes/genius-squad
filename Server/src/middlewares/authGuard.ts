import { Request, Response, NextFunction } from 'express';
import { Role } from '@prisma/client';
import { AppError } from '../lib/AppError.js';
import {
  verifyToken,
  TokenPayload,
  AUTH_COOKIE_NAME,
  computePasswordVersion,
} from '../lib/auth.js';
import { prisma } from '../lib/prisma.js';
import { isDbConfigured, memoryStore } from '../lib/dbStore.js';

declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
    }
  }
}

function assertPasswordVersionValid(payload: TokenPayload, passwordHash?: string | null): void {
  if (!passwordHash) return;
  const expected = computePasswordVersion(passwordHash);
  if (!payload.pwdVer || payload.pwdVer !== expected) {
    throw new AppError(
      401,
      'আপনার পাসওয়ার্ড পরিবর্তিত হয়েছে অথবা সেশন মেয়াদোত্তীর্ণ হয়েছে। অনুগ্রহ করে আবার লগইন করুন।'
    );
  }
}

export const authGuard = (...allowedRoles: Role[]) => {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    // 1. Extract token from cookie (primary)
    let token = req.cookies?.[AUTH_COOKIE_NAME] || req.cookies?.token;

    // 2. Fallback to Authorization header if cookie is absent
    if (!token) {
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        token = authHeader.split(' ')[1];
      }
    }

    if (!token) {
      return next(new AppError(401, 'অনুমতি নেই। অনুগ্রহ করে প্রথমে লগইন করুন।'));
    }

    try {
      const payload = verifyToken(token);
      let activeUser: TokenPayload = payload;

      if (isDbConfigured) {
        const dbUser = await prisma.user.findUnique({
          where: { id: payload.userId },
          select: {
            id: true,
            email: true,
            role: true,
            name: true,
            isSuspended: true,
            passwordHash: true,
          },
        });

        if (!dbUser) {
          return next(
            new AppError(401, 'ব্যবহারকারী অ্যাকাউন্ট খুঁজে পাওয়া যায়নি। অনুগ্রহ করে আবার লগইন করুন।')
          );
        }

        if (dbUser.isSuspended) {
          return next(
            new AppError(
              403,
              'আপনার অ্যাকাউন্টটি স্থগিত (Suspended) করা হয়েছে। সহায়তার জন্য কর্তৃপক্ষের সাথে যোগাযোগ করুন।'
            )
          );
        }

        assertPasswordVersionValid(payload, dbUser.passwordHash);

        activeUser = {
          userId: dbUser.id,
          email: dbUser.email,
          role: dbUser.role,
          name: dbUser.name,
          pwdVer: payload.pwdVer,
        };
      } else {
        const memUser = memoryStore.users.get(payload.userId);
        if (!memUser) {
          return next(
            new AppError(401, 'ব্যবহারকারী অ্যাকাউন্ট খুঁজে পাওয়া যায়নি। অনুগ্রহ করে আবার লগইন করুন।')
          );
        }

        if (memUser.isSuspended) {
          return next(
            new AppError(
              403,
              'আপনার অ্যাকাউন্টটি স্থগিত (Suspended) করা হয়েছে। সহায়তার জন্য কর্তৃপক্ষের সাথে যোগাযোগ করুন।'
            )
          );
        }

        assertPasswordVersionValid(payload, memUser.passwordHash);

        activeUser = {
          userId: memUser.id,
          email: memUser.email,
          role: memUser.role as Role,
          name: memUser.name,
          pwdVer: payload.pwdVer,
        };
      }

      // Super Admin inherits all Admin rights
      const hasPermission =
        allowedRoles.length === 0 ||
        allowedRoles.includes(activeUser.role) ||
        (activeUser.role === 'SUPER_ADMIN' && allowedRoles.includes('ADMIN'));

      if (!hasPermission) {
        return next(new AppError(403, 'আপনার এই পেইজ বা ডেটা দেখার অনুমতি নেই (Forbidden)।'));
      }

      req.user = activeUser;
      next();
    } catch (err) {
      next(err);
    }
  };
};

export default authGuard;
