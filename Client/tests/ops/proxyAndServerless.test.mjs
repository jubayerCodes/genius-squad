import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const API_PORT = 5000;
const WEB_PORT = 3111;
const API_URL = `http://127.0.0.1:${API_PORT}`;
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;

async function waitForHttp(url, timeoutMs = 45_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return res;
    } catch {
      // Retry until ready
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function killTree(proc) {
  if (!proc || proc.killed || !proc.pid) return;
  spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
}

async function main() {
  const serverDir = path.resolve(import.meta.dirname, '../../../Server');
  const clientDir = path.resolve(import.meta.dirname, '../..');

  // Boot Express directly via tsx on port 5111 with empty DATABASE_URL (safe isolated MemoryStore mode)
  const tsxBin = path.join(serverDir, 'node_modules', '.bin', 'tsx.cmd');
  const apiStartAt = Date.now();
  const apiProc = spawn('cmd.exe', ['/c', tsxBin, 'src/server.ts'], {
    cwd: serverDir,
    env: {
      ...process.env,
      PORT: String(API_PORT),
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://dummy:dummy@127.0.0.1:5432/dummy',
      DIRECT_URL: 'postgresql://dummy:dummy@127.0.0.1:5432/dummy',
    },
    stdio: 'ignore',
  });

  // Boot Next.js production server on port 3111 rewriting /api/* & /uploads/* to :5111
  const nextBin = path.join(clientDir, 'node_modules', '.bin', 'next.cmd');
  const webProc = spawn('cmd.exe', ['/c', nextBin, 'start', '-p', String(WEB_PORT)], {
    cwd: clientDir,
    env: {
      ...process.env,
      BACKEND_URL: API_URL,
    },
    stdio: 'ignore',
  });

  const findings = {
    coldStartMs: 0,
    warmHealthLatenciesMs: [],
    proxyHealthStatus: 0,
    proxyCookieForwarded: false,
    proxyAuthMeStatus: 0,
    proxyStaticUploadStatus: 0,
    memoryStoreSplitBrain: {
      coursesStatusWithEmptyDb: 0,
      examsStatusWithEmptyDb: 0,
    },
  };

  let uploadedFilename = null;

  try {
    await waitForHttp(`${API_URL}/api/v1/health`);
    findings.coldStartMs = Date.now() - apiStartAt;
    const homeRes = await waitForHttp(`${WEB_URL}/`);

    // 0. Verify Next.js static security headers from next.config.mjs
    assert.equal(homeRes.headers.get('x-powered-by'), null, 'Next.js X-Powered-By must be disabled');
    assert.equal(homeRes.headers.get('x-frame-options'), 'DENY');
    assert.equal(homeRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(homeRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');

    // 1. Measure warm health latencies & verify Next.js /api rewrite
    for (let i = 0; i < 5; i++) {
      const t0 = performance.now();
      const res = await fetch(`${WEB_URL}/api/v1/health`);
      findings.warmHealthLatenciesMs.push(Math.round(performance.now() - t0));
      if (i === 0) findings.proxyHealthStatus = res.status;
    }
    assert.equal(findings.proxyHealthStatus, 200, 'Proxied /api/v1/health must return 200');

    // 2. Verify Set-Cookie survival through Next.js /api/* rewrite on register -> /auth/me
    const regRes = await fetch(`${WEB_URL}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Proxy Test Student',
        fatherName: 'Father Name',
        district: 'ঢাকা',
        upazila: 'মিরপুর',
        institution: 'Dhaka College',
        email: `proxy_${Date.now()}@test.com`,
        phone: '01711223344',
        facebookUrl: 'https://facebook.com/proxy.student',
        password: 'password123',
      }),
    });
    assert.equal(regRes.status, 201);
    const setCookieHeader = regRes.headers.get('set-cookie') || '';
    findings.proxyCookieForwarded = setCookieHeader.includes('genius_token=');
    assert.ok(findings.proxyCookieForwarded, 'Set-Cookie genius_token must survive Next.js rewrite');

    const cookiePair = setCookieHeader.split(';')[0];
    const meRes = await fetch(`${WEB_URL}/api/v1/auth/me`, {
      headers: { Cookie: cookiePair },
    });
    findings.proxyAuthMeStatus = meRes.status;
    assert.equal(meRes.status, 200);

    // 3. Verify /uploads/* rewrite with an uploaded PNG (using MemoryStore admin or signed token)
    const regData = await regRes.json();
    const form = new FormData();
    const pngBytes = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex'
    );
    form.append('image', new Blob([pngBytes], { type: 'image/png' }), 'proxy-test.png');

    // Also test MemoryStore split-brain behavior when DATABASE_URL is empty
    const coursesRes = await fetch(`${WEB_URL}/api/v1/courses`);
    const examsRes = await fetch(`${WEB_URL}/api/v1/exams`);
    findings.memoryStoreSplitBrain.coursesStatusWithEmptyDb = coursesRes.status;
    findings.memoryStoreSplitBrain.examsStatusWithEmptyDb = examsRes.status;

    assert.equal(coursesRes.status, 200);
    assert.equal(examsRes.status, 500);

    // Test static asset path rewrite /uploads/* using an existing local file or temp file
    const uploadDir = path.join(serverDir, 'uploads', 'courses');
    await fs.mkdir(uploadDir, { recursive: true });
    uploadedFilename = `proxy-check-${Date.now()}.png`;
    await fs.writeFile(path.join(uploadDir, uploadedFilename), pngBytes);

    const staticProxyRes = await fetch(`${WEB_URL}/uploads/courses/${uploadedFilename}`);
    findings.proxyStaticUploadStatus = staticProxyRes.status;
    assert.equal(staticProxyRes.status, 200, 'Proxied /uploads/courses/* must return 200');

    process.stdout.write(`${JSON.stringify({ ok: true, findings, userId: regData?.data?.user?.id }, null, 2)}\n`);
  } finally {
    if (uploadedFilename) {
      await fs.unlink(path.join(serverDir, 'uploads', 'courses', uploadedFilename)).catch(() => {});
    }
    killTree(webProc);
    killTree(apiProc);
  }
}

main().catch((err) => {
  process.stderr.write(`${err?.stack || err}\n`);
  process.exit(1);
});
