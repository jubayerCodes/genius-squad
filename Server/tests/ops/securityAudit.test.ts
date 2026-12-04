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

describe('Phase 4: Security & Hardening Audit (Failing assertions prove active vulnerabilities)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockPrisma.course.findMany.mockResolvedValue([]);
    mockPrisma.enrollment.findMany.mockResolvedValue([]);
  });

  afterEach(async () => {
    while (createdUploadFiles.length > 0) {
      const f = createdUploadFiles.pop()!;
      await cleanupUploadedFile(f);
    }
  });

  it('VULN-01 [CORS]: must NOT reflect arbitrary untrusted origins with Access-Control-Allow-Credentials: true', async () => {
    const res = await request(app)
      .get('/api/v1/courses')
      .set('Origin', 'https://evil-attacker.example');

    expect(res.headers['access-control-allow-origin']).not.toBe('https://evil-attacker.example');
  });

  it('VULN-02 [Auth Revocation]: authGuard must reject JWT belonging to a suspended user', async () => {
    const token = signToken({
      userId: 'usr_suspended',
      email: 'suspended@test.com',
      role: 'STUDENT',
      name: 'Suspended Student',
    });

    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'usr_suspended',
      isSuspended: true,
      role: 'STUDENT',
    });

    const res = await request(app)
      .get('/api/v1/enrollments/my-courses')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${token}`]);

    expect([401, 403]).toContain(res.status);
  });

  it('VULN-03 [Ghost User in /auth/me]: GET /api/v1/auth/me must NOT return 200 synthetic user when user was deleted from DB', async () => {
    const token = signToken({
      userId: 'usr_deleted',
      email: 'deleted@test.com',
      role: 'ADMIN',
      name: 'Deleted Admin',
    });

    mockPrisma.user.findUnique.mockResolvedValue(null);

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${token}`]);

    expect([401, 404]).toContain(res.status);
  });

  it('VULN-04 [Stored XSS via Multer Upload]: upload filter must reject .html/.svg filename and spoofed magic bytes even if Content-Type claims image/png', async () => {
    const adminToken = signToken({
      userId: 'adm_1',
      email: 'admin@geniussquad.com',
      role: 'ADMIN',
      name: 'Admin',
    });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'adm_1',
      email: 'admin@geniussquad.com',
      role: 'ADMIN',
      name: 'Admin',
      isSuspended: false,
    });

    const xssPayload = Buffer.from('<script>alert(document.domain)</script>');
    const resHtmlExt = await request(app)
      .post('/api/v1/admin/upload')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${adminToken}`])
      .attach('image', xssPayload, { filename: 'exploit.html', contentType: 'image/png' });

    if (resHtmlExt.body?.data?.filename) {
      createdUploadFiles.push(resHtmlExt.body.data.filename);
    }
    expect(resHtmlExt.status).toBeGreaterThanOrEqual(400);

    // Even with a .png extension, invalid magic bytes must be rejected before disk write
    const resFakePng = await request(app)
      .post('/api/v1/admin/upload')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${adminToken}`])
      .attach('image', xssPayload, { filename: 'fake.png', contentType: 'image/png' });

    if (resFakePng.body?.data?.filename) {
      createdUploadFiles.push(resFakePng.body.data.filename);
    }
    expect(resFakePng.status).toBe(400);
  });

  it('VULN-05 [Security Headers]: response should include hardening headers and hide X-Powered-By', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBeDefined();
  });

  it('VULN-06 [Brute-Force Rate Limiting]: repeated failed logins should trigger HTTP 429 rate limiting', async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);

    const statuses: number[] = [];
    for (let i = 0; i < 20; i++) {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .set('X-Forwarded-For', '203.0.113.99')
        .send({ email: 'victim@geniussquad.com', password: 'wrongpassword' });
      statuses.push(res.status);
    }

    expect(statuses).toContain(429);
  });

  it('VULN-07 [Malformed JSON Status]: invalid JSON body should return 400 Bad Request instead of 500 Internal Server Error', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "bad-json"');

    expect(res.status).toBe(400);
  });

  it('VULN-08 [Private Route Cache Control]: private student endpoints must set Cache-Control: no-store/private', async () => {
    const token = signToken({
      userId: 'usr_1',
      email: 'student@test.com',
      role: 'STUDENT',
      name: 'Student',
    });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'usr_1',
      email: 'student@test.com',
      role: 'STUDENT',
      name: 'Student',
      isSuspended: false,
    });

    const res = await request(app)
      .get('/api/v1/enrollments/my-courses')
      .set('Cookie', [`${AUTH_COOKIE_NAME}=${token}`]);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control'] || '').toMatch(/no-store|private/i);
  });

  it('OPS-01 [Deep Health Probe]: /api/v1/health should report degraded/503 when DB query fails', async () => {
    mockPrisma.$queryRaw.mockRejectedValue(new Error('DB connection refused'));
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(503);
  });

  it('VULN-09 [Hardcoded JWT Secret Fallback]: production mode must fail closed when JWT_SECRET is missing', async () => {
    const prevSecret = process.env.JWT_SECRET;
    const prevEnv = process.env.NODE_ENV;
    delete process.env.JWT_SECRET;
    process.env.NODE_ENV = 'production';
    vi.resetModules();

    try {
      const freshAuth = await import('../../src/lib/auth.js');
      expect(() =>
        freshAuth.signToken({
          userId: 'attacker',
          email: 'admin@geniussquad.com',
          role: 'SUPER_ADMIN',
          name: 'Attacker',
        })
      ).toThrow();
    } finally {
      if (prevSecret !== undefined) process.env.JWT_SECRET = prevSecret;
      process.env.NODE_ENV = prevEnv;
      vi.resetModules();
    }
  });

  it('VULN-10 [CSRF Defense]: rejects untrusted Origin/Sec-Fetch-Site and form-encoded mutations', async () => {
    const badOriginRes = await request(app)
      .post('/api/v1/enrollments')
      .set('Origin', 'https://evil-attacker.example')
      .send({ courseId: 'ssc-final-revision' });
    expect(badOriginRes.status).toBe(403);

    const formPostRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('csrf=1');
    expect(formPostRes.status).toBe(415);

    const crossSiteRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Sec-Fetch-Site', 'cross-site');
    expect(crossSiteRes.status).toBe(403);
  });
});
