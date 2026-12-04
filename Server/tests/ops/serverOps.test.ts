import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const mockPrisma = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn(),
  },
  course: {
    findMany: vi.fn(),
  },
  enrollment: {
    findMany: vi.fn(),
  },
  $queryRaw: vi.fn(),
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

const createdUploadFiles: string[] = [];

async function cleanupUploadedFile(filename: string) {
  const candidates = [
    path.join(process.cwd(), 'uploads', 'courses', filename),
    path.join(os.tmpdir(), 'uploads', 'courses', filename),
  ];
  for (const p of candidates) {
    await fs.unlink(p).catch(() => {});
  }
}

describe('Phase 4: Server Operations & Runtime Behavior', () => {
  const originalEnv = process.env.NODE_ENV;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockPrisma.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'adm_ops_1',
      email: 'admin@geniussquad.com',
      role: 'SUPER_ADMIN',
      name: 'Super Admin',
      isSuspended: false,
    });
  });

  afterEach(async () => {
    process.env.NODE_ENV = originalEnv;
    while (createdUploadFiles.length > 0) {
      const f = createdUploadFiles.pop()!;
      await cleanupUploadedFile(f);
    }
  });

  it('serves root operational status and static /api/v1/health endpoint', async () => {
    const rootRes = await request(app).get('/');
    expect(rootRes.status).toBe(200);
    expect(rootRes.body.success).toBe(true);
    expect(rootRes.body.healthCheck).toBe('/api/v1/health');

    const healthRes = await request(app).get('/api/v1/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.status).toBe('healthy');
  });

  it('returns standardized 404 JSON envelope for unknown routes', async () => {
    const res = await request(app).get('/api/v1/nonexistent-route-probe');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.statusCode).toBe(404);
  });

  it('masks internal error stack/messages when NODE_ENV=production', async () => {
    process.env.NODE_ENV = 'production';
    mockPrisma.course.findMany.mockRejectedValue(
      new Error('FATAL: password authentication failed for user "neondb_owner"')
    );

    const res = await request(app).get('/api/v1/courses');
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(JSON.stringify(res.body)).not.toContain('neondb_owner');
    expect(JSON.stringify(res.body)).not.toContain('password authentication');
  });

  it('accepts valid PNG upload under 4.5MB and serves it via /uploads/courses/*', async () => {
    const adminToken = signToken({
      userId: 'adm_ops_1',
      email: 'admin@geniussquad.com',
      role: 'SUPER_ADMIN',
      name: 'Super Admin',
    });

    // Minimal valid 1x1 PNG header bytes
    const pngBytes = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex'
    );

    const uploadRes = await request(app)
      .post('/api/v1/admin/upload')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${adminToken}`])
      .attach('image', pngBytes, { filename: 'valid-course.png', contentType: 'image/png' });

    expect(uploadRes.status).toBe(200);
    expect(uploadRes.body.data.url).toMatch(/^\/uploads\/courses\/course-.*\.png$/);
    createdUploadFiles.push(uploadRes.body.data.filename);

    const staticRes = await request(app).get(uploadRes.body.data.url);
    expect(staticRes.status).toBe(200);
    expect(staticRes.headers['content-type']).toMatch(/image\/png/);
  });

  it('rejects oversized (>5MB) image uploads via Multer limit', async () => {
    const adminToken = signToken({
      userId: 'adm_ops_1',
      email: 'admin@geniussquad.com',
      role: 'SUPER_ADMIN',
      name: 'Super Admin',
    });

    const over5Mb = Buffer.alloc(5 * 1024 * 1024 + 1024, 0);
    const res = await request(app)
      .post('/api/v1/admin/upload')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${adminToken}`])
      .attach('image', over5Mb, { filename: 'too-big.png', contentType: 'image/png' });

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.body.success).toBe(false);
  });

  it('rejects 4.7MB uploads (>4MB Multer cap aligned under Vercel 4.5MB limit) with 413', async () => {
    const adminToken = signToken({
      userId: 'adm_ops_1',
      email: 'admin@geniussquad.com',
      role: 'SUPER_ADMIN',
      name: 'Super Admin',
    });

    const over4Mb = Buffer.alloc(Math.floor(4.7 * 1024 * 1024), 0);
    const res = await request(app)
      .post('/api/v1/admin/upload')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${adminToken}`])
      .attach('image', over4Mb, { filename: 'vercel-mismatch.png', contentType: 'image/png' });

    expect(res.status).toBe(413);
    expect(res.body.success).toBe(false);
  });
});
