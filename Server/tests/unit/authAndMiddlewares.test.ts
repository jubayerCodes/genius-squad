import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import jwt from 'jsonwebtoken';
import { ZodError, z } from 'zod';

const mockPrisma = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn(),
  },
}));

vi.mock('../../src/lib/prisma.js', () => ({
  prisma: mockPrisma,
  default: mockPrisma,
}));

vi.mock('../../src/lib/dbStore.js', () => ({
  isDbConfigured: true,
  memoryStore: {
    users: new Map(),
    enrollments: new Map(),
  },
}));

import {
  AUTH_COOKIE_NAME,
  computePasswordVersion,
  getAuthCookieOptions,
  signToken,
  verifyToken,
} from '../../src/lib/auth.js';
import { AppError } from '../../src/lib/AppError.js';
import { catchAsync } from '../../src/lib/catchAsync.js';
import { sendResponse } from '../../src/lib/sendResponse.js';
import { authGuard } from '../../src/middlewares/authGuard.js';
import { optionalAuth } from '../../src/middlewares/optionalAuth.js';
import { validateRequest } from '../../src/middlewares/validateRequest.js';
import { globalErrorHandler } from '../../src/middlewares/globalErrorHandler.js';

function createMockResponse() {
  const res: any = {
    statusCode: 200,
    body: undefined,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('JWT & Cookie Helpers', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  it('signs and verifies JWT payloads cleanly', () => {
    const token = signToken({
      userId: 'usr_1',
      email: 'student@geniussquad.com',
      role: 'STUDENT',
      name: 'আব্দুল করিম',
    });

    const decoded = verifyToken(token);
    expect(decoded.userId).toBe('usr_1');
    expect(decoded.role).toBe('STUDENT');
  });

  it('throws AppError(401) for tampered or expired tokens', () => {
    expect(() => verifyToken('invalid.jwt.token')).toThrowError(AppError);

    const expiredToken = jwt.sign(
      { userId: 'u1', email: 'a@b.com', role: 'STUDENT', name: 'Test' },
      process.env.JWT_SECRET || 'genius_squad_jwt_super_secret_dev_key_2026_xyz',
      { expiresIn: -10 }
    );
    try {
      verifyToken(expiredToken);
      expect.fail('Expected expired token to throw');
    } catch (err: any) {
      expect(err).toBeInstanceOf(AppError);
      expect(err.statusCode).toBe(401);
    }
  });

  it('sets hardened cookie attributes based on NODE_ENV', () => {
    process.env.NODE_ENV = 'development';
    expect(getAuthCookieOptions()).toMatchObject({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/',
    });

    process.env.NODE_ENV = 'production';
    expect(getAuthCookieOptions()).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
    });
  });
});

describe('authGuard & optionalAuth Middlewares', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests with 401 AppError', async () => {
    const next = vi.fn();
    const req: any = { cookies: {}, headers: {} };

    await authGuard('STUDENT')(req, {} as any, next);

    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(AppError);
    expect(err.statusCode).toBe(401);
  });

  it('blocks STUDENT on ADMIN routes with 403 but grants SUPER_ADMIN access', async () => {
    const studentToken = signToken({
      userId: 'u_stu',
      email: 's@test.com',
      role: 'STUDENT',
      name: 'Student',
    });
    mockPrisma.user.findUnique.mockResolvedValueOnce({
      id: 'u_stu',
      email: 's@test.com',
      role: 'STUDENT',
      name: 'Student',
      isSuspended: false,
    });
    const nextDenied = vi.fn();
    await authGuard('ADMIN')(
      { cookies: { [AUTH_COOKIE_NAME]: studentToken }, headers: {} } as any,
      {} as any,
      nextDenied
    );
    expect(nextDenied.mock.calls[0][0]).toBeInstanceOf(AppError);
    expect(nextDenied.mock.calls[0][0].statusCode).toBe(403);

    const superToken = signToken({
      userId: 'u_super',
      email: 'admin@geniussquad.com',
      role: 'SUPER_ADMIN',
      name: 'Super',
    });
    mockPrisma.user.findUnique.mockResolvedValueOnce({
      id: 'u_super',
      email: 'admin@geniussquad.com',
      role: 'SUPER_ADMIN',
      name: 'Super',
      isSuspended: false,
    });
    const reqAllowed: any = {
      cookies: {},
      headers: { authorization: `Bearer ${superToken}` },
    };
    const nextAllowed = vi.fn();
    await authGuard('ADMIN')(reqAllowed, {} as any, nextAllowed);

    expect(nextAllowed).toHaveBeenCalledWith();
    expect(reqAllowed.user?.role).toBe('SUPER_ADMIN');
  });

  it('authGuard invalidates older JWTs after password hash rotation', async () => {
    const oldToken = signToken({
      userId: 'u_pwd_1',
      email: 'pwd@test.com',
      role: 'STUDENT',
      name: 'User',
      pwdVer: computePasswordVersion('$2b$10$oldhashvalue0000000000000000000'),
    });
    const newHash = '$2b$10$newhashvalue1111111111111111111';

    mockPrisma.user.findUnique.mockResolvedValueOnce({
      id: 'u_pwd_1',
      email: 'pwd@test.com',
      role: 'STUDENT',
      name: 'User',
      isSuspended: false,
      passwordHash: newHash,
    });
    const nextOld = vi.fn();
    await authGuard('STUDENT')(
      { cookies: { [AUTH_COOKIE_NAME]: oldToken }, headers: {} } as any,
      {} as any,
      nextOld
    );
    expect(nextOld.mock.calls[0][0]).toBeInstanceOf(AppError);
    expect(nextOld.mock.calls[0][0].statusCode).toBe(401);

    const freshToken = signToken({
      userId: 'u_pwd_1',
      email: 'pwd@test.com',
      role: 'STUDENT',
      name: 'User',
      pwdVer: computePasswordVersion(newHash),
    });
    mockPrisma.user.findUnique.mockResolvedValueOnce({
      id: 'u_pwd_1',
      email: 'pwd@test.com',
      role: 'STUDENT',
      name: 'User',
      isSuspended: false,
      passwordHash: newHash,
    });
    const nextFresh = vi.fn();
    await authGuard('STUDENT')(
      { cookies: { [AUTH_COOKIE_NAME]: freshToken }, headers: {} } as any,
      {} as any,
      nextFresh
    );
    expect(nextFresh).toHaveBeenCalledWith();
  });

  it('optionalAuth attaches valid user and silently ignores invalid tokens', () => {
    const validToken = signToken({
      userId: 'u_1',
      email: 'u@test.com',
      role: 'STUDENT',
      name: 'User',
    });
    const reqValid: any = { cookies: { [AUTH_COOKIE_NAME]: validToken }, headers: {} };
    const nextValid = vi.fn();
    optionalAuth(reqValid, {} as any, nextValid);
    expect(reqValid.user?.userId).toBe('u_1');
    expect(nextValid).toHaveBeenCalledWith();

    const reqBad: any = { cookies: { token: 'corrupt.token' }, headers: {} };
    const nextBad = vi.fn();
    optionalAuth(reqBad, {} as any, nextBad);
    expect(reqBad.user).toBeUndefined();
    expect(nextBad).toHaveBeenCalledWith();
  });
});

describe('validateRequest, catchAsync, sendResponse & globalErrorHandler', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  it('validateRequest parses & transforms request body and forwards ZodError on failure', async () => {
    const schema = z.object({ code: z.string().trim().toUpperCase() });
    const reqOk: any = { body: { code: ' abc ' } };
    const nextOk = vi.fn();

    await validateRequest(schema)(reqOk, {} as any, nextOk);
    expect(reqOk.body.code).toBe('ABC');
    expect(nextOk).toHaveBeenCalledWith();

    const reqBad: any = { body: { code: 123 } };
    const nextBad = vi.fn();
    await validateRequest(schema)(reqBad, {} as any, nextBad);
    expect(nextBad.mock.calls[0][0]).toBeInstanceOf(ZodError);
  });

  it('catchAsync forwards async rejections to next()', async () => {
    const boom = new AppError(400, 'Boom');
    const handler = catchAsync(async () => {
      throw boom;
    });
    const next = vi.fn();

    await handler({} as any, {} as any, next);
    expect(next).toHaveBeenCalledWith(boom);
  });

  it('sendResponse emits standardized JSON envelope', () => {
    const res = createMockResponse();
    sendResponse(res, {
      statusCode: 201,
      success: true,
      message: 'Created',
      data: { id: '123' },
      meta: { total: 1 },
    });

    expect(res.statusCode).toBe(201);
    expect(res.body).toEqual({
      success: true,
      statusCode: 201,
      message: 'Created',
      data: { id: '123' },
      meta: { total: 1 },
    });
  });

  it('globalErrorHandler maps ZodError(422), AppError, P2002(409), and masks 500 details in production', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    // ZodError -> 422
    const zodResult = z.object({ email: z.string().email() }).safeParse({ email: 'bad' });
    const resZod = createMockResponse();
    globalErrorHandler((zodResult as any).error, {} as any, resZod, vi.fn());
    expect(resZod.statusCode).toBe(422);
    expect(resZod.body.errors[0].field).toBe('email');

    // Prisma P2002 -> 409
    const resP2002 = createMockResponse();
    globalErrorHandler(
      { code: 'P2002', meta: { target: ['transaction_id'] } },
      {} as any,
      resP2002,
      vi.fn()
    );
    expect(resP2002.statusCode).toBe(409);
    expect(resP2002.body.message).toContain('transaction_id');

    // Generic 500 in production hides raw internal error message
    process.env.NODE_ENV = 'production';
    const resProd = createMockResponse();
    globalErrorHandler(new Error('SQL syntax leak details'), {} as any, resProd, vi.fn());
    expect(resProd.statusCode).toBe(500);
    expect(resProd.body.message).not.toContain('SQL syntax leak details');
  });
});
