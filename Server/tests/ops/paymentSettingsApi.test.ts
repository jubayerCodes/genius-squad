import { describe, expect, it, vi, beforeEach } from 'vitest';
import request from 'supertest';

const mockPrisma = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn(),
  },
  paymentSettings: {
    findUnique: vi.fn(),
    upsert: vi.fn(),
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

import app from '../../src/app.js';
import { signToken, AUTH_COOKIE_NAME } from '../../src/lib/auth.js';

const pngBytes = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

describe('Payment Settings API & Security Guard Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('serves GET /api/v1/payment-settings publicly with no-store cache headers', async () => {
    mockPrisma.paymentSettings.findUnique.mockResolvedValue({
      bkashNumber: '01811223344',
      nagadNumber: '01911223344',
      bkashQrUrl: '/api/v1/payment-settings/qr/bkash?v=123',
      nagadQrUrl: null,
      updatedBy: 'Admin',
      updatedAt: new Date(),
    });

    const res = await request(app).get('/api/v1/payment-settings');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.settings.bkashNumber).toBe('01811223344');
    expect(res.body.data.settings.nagadNumber).toBe('01911223344');
    expect(res.headers['cache-control']).toContain('no-store');
  });

  it('enforces authGuard(ADMIN) on all /api/v1/admin/payment-settings endpoints', async () => {
    const unauthRes = await request(app).get('/api/v1/admin/payment-settings');
    expect(unauthRes.status).toBe(401);

    const studentToken = signToken({
      userId: 'stu_1',
      email: 'student@geniussquad.com',
      role: 'STUDENT',
      name: 'Student',
    });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'stu_1',
      email: 'student@geniussquad.com',
      role: 'STUDENT',
      name: 'Student',
      isSuspended: false,
    });

    const forbiddenPatch = await request(app)
      .patch('/api/v1/admin/payment-settings')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${studentToken}`])
      .send({ bkashNumber: '01811223344' });
    expect(forbiddenPatch.status).toBe(403);

    const forbiddenUpload = await request(app)
      .post('/api/v1/admin/payment-settings/qr/bkash')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${studentToken}`])
      .attach('image', pngBytes, { filename: 'qr.png', contentType: 'image/png' });
    expect(forbiddenUpload.status).toBe(403);
  });

  it('allows ADMIN to update bKash & Nagad numbers, upload valid QR PNG, and serve QR image with nosniff headers', async () => {
    const adminToken = signToken({
      userId: 'adm_1',
      email: 'admin@geniussquad.com',
      role: 'ADMIN',
      name: 'Admin User',
    });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'adm_1',
      email: 'admin@geniussquad.com',
      role: 'ADMIN',
      name: 'Admin User',
      isSuspended: false,
    });

    mockPrisma.paymentSettings.upsert.mockImplementation(async ({ update }: any) => ({
      bkashNumber: update.bkashNumber ?? '01700000000',
      nagadNumber: update.nagadNumber ?? '01700000000',
      bkashQrUrl: update.bkashQrUrl ?? null,
      nagadQrUrl: update.nagadQrUrl ?? null,
      updatedBy: update.updatedBy ?? 'Admin User',
      updatedAt: new Date(),
    }));

    const patchRes = await request(app)
      .patch('/api/v1/admin/payment-settings')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${adminToken}`])
      .send({ bkashNumber: '০১৮১১২২৩৩৪৪', nagadNumber: '01911-223344' });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.settings.bkashNumber).toBe('01811223344');
    expect(patchRes.body.data.settings.nagadNumber).toBe('01911223344');

    const uploadRes = await request(app)
      .post('/api/v1/admin/payment-settings/qr/bkash')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${adminToken}`])
      .attach('image', pngBytes, { filename: 'bkash-qr.png', contentType: 'image/png' });

    expect(uploadRes.status).toBe(200);
    expect(uploadRes.body.data.url).toMatch(/^\/api\/v1\/payment-settings\/qr\/bkash\?v=\d+$/);

    mockPrisma.paymentSettings.findUnique.mockResolvedValue({
      bkashQrImageData: pngBytes.toString('base64'),
      bkashQrImageMime: 'image/png',
    });

    const imgRes = await request(app).get(uploadRes.body.data.url);
    expect(imgRes.status).toBe(200);
    expect(imgRes.headers['content-type']).toMatch(/image\/png/);
    expect(imgRes.headers['x-content-type-options']).toBe('nosniff');
    expect(imgRes.headers['content-security-policy']).toBe("default-src 'none'");
  });

  it('rejects spoofed HTML/SVG QR uploads and invalid payment methods with 400', async () => {
    const adminToken = signToken({
      userId: 'adm_1',
      email: 'admin@geniussquad.com',
      role: 'ADMIN',
      name: 'Admin User',
    });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'adm_1',
      email: 'admin@geniussquad.com',
      role: 'ADMIN',
      name: 'Admin User',
      isSuspended: false,
    });

    const xssPayload = Buffer.from('<svg onload="alert(1)"></svg>');
    const fakePngRes = await request(app)
      .post('/api/v1/admin/payment-settings/qr/nagad')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${adminToken}`])
      .attach('image', xssPayload, { filename: 'fake-qr.png', contentType: 'image/png' });

    expect(fakePngRes.status).toBe(400);

    const invalidMethodRes = await request(app)
      .post('/api/v1/admin/payment-settings/qr/rocket')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${adminToken}`])
      .attach('image', pngBytes, { filename: 'qr.png', contentType: 'image/png' });

    expect(invalidMethodRes.status).toBe(400);
  });
});
