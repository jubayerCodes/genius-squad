import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import autocannon from 'autocannon';
import bcrypt from 'bcryptjs';
import { PrismaClient, Level, ExamSubmissionStatus } from '@prisma/client';
import { signToken, computePasswordVersion } from '../../src/lib/auth.js';

const dbUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || '';
if (!dbUrl || (dbUrl.includes('neon.tech') && process.env.ALLOW_REMOTE_BENCH !== '1')) {
  throw new Error('Refusing to run Phase 6 load suite without isolated TEST_DATABASE_URL.');
}
process.env.DATABASE_URL = dbUrl;

const JWT_SECRET = 'phase6_load_test_secret_key_minimum_32_chars_long';
const LB_PORT = 5200;
const WORKER_PORTS = [5201, 5202];

interface Upstream {
  id: string;
  host: string;
  port: number;
  healthy: boolean;
  requests: number;
  errors: number;
}

function killTree(pid?: number) {
  if (!pid) return;
  spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
}

async function waitForHealth(url: string, timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status === 200) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function runAutocannon(opts: autocannon.Options): Promise<autocannon.Result> {
  return new Promise((resolve, reject) => {
    autocannon(opts, (err, result) => {
      if (err) return reject(err);
      resolve(result);
    });
  });
}

function createLoadBalancer(upstreams: Upstream[]) {
  let cursor = 0;

  const pickHealthy = (excludeIdx?: number): { upstream: Upstream; idx: number } | null => {
    for (let i = 0; i < upstreams.length; i++) {
      const idx = (cursor + i) % upstreams.length;
      if (idx !== excludeIdx && upstreams[idx].healthy) {
        cursor = (idx + 1) % upstreams.length;
        return { upstream: upstreams[idx], idx };
      }
    }
    return null;
  };

  const server = http.createServer((clientReq, clientRes) => {
    const bodyChunks: Buffer[] = [];
    clientReq.on('data', (chunk) => bodyChunks.push(chunk));
    clientReq.on('end', () => {
      const body = Buffer.concat(bodyChunks);

      const attemptProxy = (excludeIdx?: number) => {
        const picked = pickHealthy(excludeIdx);
        if (!picked) {
          clientRes.writeHead(502, { 'Content-Type': 'application/json' });
          clientRes.end(JSON.stringify({ success: false, message: 'No healthy upstream' }));
          return;
        }

        const { upstream, idx } = picked;
        upstream.requests++;

        const headers = { ...clientReq.headers };
        delete headers['connection'];
        headers['x-lb-worker'] = upstream.id;

        const proxyReq = http.request(
          {
            hostname: upstream.host,
            port: upstream.port,
            path: clientReq.url,
            method: clientReq.method,
            headers,
          },
          (proxyRes) => {
            const resHeaders = { ...proxyRes.headers, 'x-served-by': upstream.id };
            clientRes.writeHead(proxyRes.statusCode || 500, resHeaders);
            proxyRes.pipe(clientRes);
          }
        );

        proxyReq.on('error', () => {
          upstream.errors++;
          upstream.healthy = false;
          if (excludeIdx === undefined) {
            attemptProxy(idx);
          } else {
            clientRes.writeHead(502, { 'Content-Type': 'application/json' });
            clientRes.end(JSON.stringify({ success: false, message: 'Upstream failure' }));
          }
        });

        if (body.length > 0) proxyReq.write(body);
        proxyReq.end();
      };

      attemptProxy();
    });
  });

  // Active health probe every 400ms (2s timeout avoids false positives under bcrypt CPU spikes)
  const healthTimer = setInterval(async () => {
    await Promise.all(
      upstreams.map(async (u) => {
        try {
          const controller = new AbortController();
          const t = setTimeout(() => controller.abort(), 2000);
          const res = await fetch(`http://${u.host}:${u.port}/api/v1/health`, {
            signal: controller.signal,
          });
          clearTimeout(t);
          u.healthy = res.status === 200;
        } catch {
          u.healthy = false;
        }
      })
    );
  }, 400);

  return {
    server,
    stop: () => {
      clearInterval(healthTimer);
      server.close();
    },
  };
}

function getWindowsProcessRssKb(pid: number): number | null {
  const res = spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `(Get-Process -Id ${pid} -ErrorAction SilentlyContinue).WorkingSet64`,
    ],
    { encoding: 'utf8' }
  );
  const bytes = Number((res.stdout || '').trim());
  return Number.isFinite(bytes) && bytes > 0 ? Math.round(bytes / 1024) : null;
}

async function seedLoadDatabase() {
  const prisma = new PrismaClient();
  try {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE exam_submissions, exam_questions, exams, enrollments, courses, users RESTART IDENTITY CASCADE'
    );

    const passwordHash = await bcrypt.hash('loadpass123', 10);
    const TOTAL_USERS = 1200;

    const users = Array.from({ length: TOTAL_USERS }, (_, i) => ({
      id: `load_u_${i}`,
      name: `Load Student ${i}`,
      fatherName: `Father ${i}`,
      district: 'ঢাকা',
      upazila: 'মিরপুর',
      institution: 'Dhaka College',
      email: `load_u_${i}@test.local`,
      phone: `017${String(20000000 + i).slice(0, 8)}`,
      facebookUrl: `https://facebook.com/load.${i}`,
      passwordHash,
      role: 'STUDENT' as const,
    }));
    await prisma.user.createMany({ data: users });

    await prisma.course.create({
      data: {
        id: 'load-course-1',
        level: Level.SSC,
        title: 'Load Test Course',
        subtitle: 'SSC ২০২৬',
        subjects: ['Physics'],
        services: ['MCQ'],
        price: 2490,
        oldPrice: 4000,
        privateGroupUrl: 'https://facebook.com/groups/load-course',
        isActive: true,
      },
    });

    await prisma.exam.create({
      data: {
        id: 'load_exam_1',
        courseId: 'load-course-1',
        title: 'Phase 6 Load Spike Exam',
        durationMinutes: 30,
        totalMarks: 20,
        passMarks: 8,
        negativeMarking: 0.25,
        isPublic: true,
        isActive: true,
      },
    });

    await prisma.examQuestion.createMany({
      data: Array.from({ length: 20 }, (_, q) => ({
        id: `load_q_${q}`,
        examId: 'load_exam_1',
        question: `Load Question ${q + 1}`,
        options: ['A', 'B', 'C', 'D'],
        correctOption: 0,
        marks: 1,
        orderIndex: q,
      })),
    });

    // Pre-seed 1,000 submissions (users 200..1199) so leaderboard has realistic 1k-row payload;
    // users 0..199 remain unstarted for live k6 start/sync/submit spikes.
    await prisma.examSubmission.createMany({
      data: Array.from({ length: 1000 }, (_, i) => ({
        id: `load_sub_${i}`,
        examId: 'load_exam_1',
        userId: `load_u_${200 + i}`,
        status: ExamSubmissionStatus.SUBMITTED,
        answers: { load_q_0: 0 },
        totalScore: Number((i % 20).toFixed(2)),
        totalQuestions: 20,
        correctCount: i % 20,
        wrongCount: 0,
        unattemptedCount: 20 - (i % 20),
        timeTakenSeconds: 120 + (i % 600),
        startedAt: new Date(Date.now() - 600_000),
        submittedAt: new Date(Date.now() - 300_000 + i),
      })),
    });

    // Generate JWT tokens for the 200 unstarted load VUs (setting JWT_SECRET first)
    process.env.JWT_SECRET = JWT_SECRET;
    const pwdVer = computePasswordVersion(passwordHash);
    const studentTokens = Array.from({ length: 200 }, (_, i) =>
      signToken({
        userId: `load_u_${i}`,
        email: `load_u_${i}@test.local`,
        role: 'STUDENT',
        name: `Load Student ${i}`,
        pwdVer,
      })
    );

    return { studentTokens, pwdVer };
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  const serverDir = path.resolve(import.meta.dirname, '../..');
  const { studentTokens, pwdVer } = await seedLoadDatabase();

  const workers: Array<{ id: string; port: number; proc: ReturnType<typeof spawn> }> = [];
  const upstreams: Upstream[] = WORKER_PORTS.map((port, idx) => ({
    id: `worker-${idx + 1}`,
    host: '127.0.0.1',
    port,
    healthy: true,
    requests: 0,
    errors: 0,
  }));

  const lb = createLoadBalancer(upstreams);
  const report: Record<string, any> = {};

  try {
    // Spawn 2 production Express workers (dist/server.js)
    for (let i = 0; i < WORKER_PORTS.length; i++) {
      const port = WORKER_PORTS[i];
      const proc = spawn('node', ['dist/server.js'], {
        cwd: serverDir,
        env: {
          ...process.env,
          PORT: String(port),
          NODE_ENV: 'production',
          DATABASE_URL: dbUrl,
          DIRECT_URL: dbUrl,
          JWT_SECRET,
          CLIENT_URL: 'http://localhost:3000',
        },
        stdio: 'ignore',
      });
      workers.push({ id: `worker-${i + 1}`, port, proc });
      await waitForHealth(`http://127.0.0.1:${port}/api/v1/health`);
    }

    await new Promise<void>((resolve) => lb.server.listen(LB_PORT, '0.0.0.0', resolve));
    const lbUrl = `http://127.0.0.1:${LB_PORT}`;

    const worker1RssStartKb = getWindowsProcessRssKb(workers[0].proc.pid!);

    // 1. Stateless Round-Robin & Cross-Worker Session + Cache Isolation Test
    const loginRes = await fetch(`${lbUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.250',
      },
      body: JSON.stringify({ email: 'load_u_0@test.local', password: 'loadpass123' }),
    });
    assert.equal(loginRes.status, 200);
    const cookieHeader = (loginRes.headers.get('set-cookie') || '').split(';')[0];
    assert.ok(cookieHeader.includes('genius_token='), 'Login must return genius_token cookie');

    const servedByWorkers = new Set<string>();
    for (let i = 0; i < 10; i++) {
      const meRes = await fetch(`${lbUrl}/api/v1/auth/me`, {
        headers: {
          Cookie: cookieHeader,
          'X-Forwarded-For': '198.51.100.251',
        },
      });
      assert.equal(meRes.status, 200);
      assert.match(meRes.headers.get('cache-control') || '', /no-store/i);
      const workerId = meRes.headers.get('x-served-by') || '';
      servedByWorkers.add(workerId);
    }
    assert.equal(servedByWorkers.size, 2, 'Traffic must balance across both workers statelessly');

    // Cross-user isolation check (Student 0 vs Student 1)
    const me0 = (await (
      await fetch(`${lbUrl}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${studentTokens[0]}`, 'X-Forwarded-For': '198.51.100.252' },
      })
    ).json()) as any;
    const me1 = (await (
      await fetch(`${lbUrl}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${studentTokens[1]}`, 'X-Forwarded-For': '198.51.100.253' },
      })
    ).json()) as any;
    assert.equal(me0.data.user.id, 'load_u_0');
    assert.equal(me1.data.user.id, 'load_u_1');

    report.statelessLoadBalancing = {
      workersReached: Array.from(servedByWorkers),
      crossUserIsolationVerified: true,
    };

    // 2. Smoke Baseline (GET /api/v1/courses, c=10, 5s, distinct client IPs to measure real 200 OK capacity)
    let smokeCounter = 0;
    const smokeRes = await runAutocannon({
      url: `${lbUrl}/api/v1/courses`,
      connections: 10,
      duration: 5,
      setupClient: (client) => {
        const assignIp = () => {
          smokeCounter++;
          client.setHeaders({
            'X-Forwarded-For': `198.51.${Math.floor(smokeCounter / 250) % 250}.${(smokeCounter % 250) + 1}`,
          });
        };
        assignIp();
        client.on('response', assignIp);
      },
    });
    report.smokeCourses = {
      requestsPerSecAvg: smokeRes.requests.average,
      p50Ms: smokeRes.latency.p50,
      p975Ms: smokeRes.latency.p97_5,
      p99Ms: smokeRes.latency.p99,
      status2xx: smokeRes['2xx'],
      non2xx: smokeRes.non2xx,
      statusCodeStats: (smokeRes as any).statusCodeStats,
      errors: smokeRes.errors,
    };

    // 3. Leaderboard 1k-Row Serialization Stress (c=40, 8s)
    const submittedToken = signToken({
      userId: 'load_u_200',
      email: 'load_u_200@test.local',
      role: 'STUDENT',
      name: 'Load Student 200',
      pwdVer,
    });
    let lbReqCounter = 0;
    const leaderboardStress = await runAutocannon({
      url: `${lbUrl}/api/v1/exams/load_exam_1/leaderboard`,
      connections: 40,
      duration: 8,
      setupClient: (client) => {
        const assignIp = () => {
          lbReqCounter++;
          client.setHeaders({
            Authorization: `Bearer ${submittedToken}`,
            'X-Forwarded-For': `198.52.${Math.floor(lbReqCounter / 250) % 250}.${(lbReqCounter % 250) + 1}`,
          });
        };
        assignIp();
        client.on('response', assignIp);
      },
    });
    report.leaderboard1kStress = {
      requestsPerSecAvg: leaderboardStress.requests.average,
      throughputBytesPerSecAvg: leaderboardStress.throughput.average,
      p50Ms: leaderboardStress.latency.p50,
      p975Ms: leaderboardStress.latency.p97_5,
      p99Ms: leaderboardStress.latency.p99,
      status2xx: leaderboardStress['2xx'],
      non2xx: leaderboardStress.non2xx,
      errors: leaderboardStress.errors,
    };

    // 4. bcryptjs Login CPU Saturation Benchmark (c=25, 6s, unique client IPs per request)
    let loginReqCounter = 0;
    const loginSaturation = await runAutocannon({
      url: `${lbUrl}/api/v1/auth/login`,
      method: 'POST',
      connections: 25,
      duration: 6,
      body: JSON.stringify({ email: 'load_u_1@test.local', password: 'loadpass123' }),
      setupClient: (client) => {
        const assignIp = () => {
          loginReqCounter++;
          client.setHeaders({
            'Content-Type': 'application/json',
            'X-Forwarded-For': `198.53.${Math.floor(loginReqCounter / 250) % 250}.${(loginReqCounter % 250) + 1}`,
          });
        };
        assignIp();
        client.on('response', assignIp);
      },
    });
    report.loginBcryptSaturation = {
      requestsPerSecAvg: loginSaturation.requests.average,
      p50Ms: loginSaturation.latency.p50,
      p975Ms: loginSaturation.latency.p97_5,
      p99Ms: loginSaturation.latency.p99,
      status2xx: loginSaturation['2xx'],
      non2xx: loginSaturation.non2xx,
      statusCodeStats: (loginSaturation as any).statusCodeStats,
      errors: loginSaturation.errors,
    };

    // 5. Shared College Wi-Fi NAT Rate-Limit Check (650 reqs from 1 shared IP across 2 workers)
    let okUnderLimit = 0;
    let throttled429 = 0;
    let otherStatuses = 0;
    for (let i = 0; i < 650; i++) {
      const r = await fetch(`${lbUrl}/api/v1/courses`, {
        headers: { 'X-Forwarded-For': '203.0.113.77' },
      });
      if (r.status === 200) okUnderLimit++;
      else if (r.status === 429) throttled429++;
      else otherStatuses++;
    }
    report.sharedNatRateLimit = {
      totalSent: 650,
      ok200: okUnderLimit,
      throttled429,
      otherStatuses,
      note: '2 workers with in-memory rate limits yield ~2x300=600 allowed requests before 429',
    };

    // 6. Realistic 80-VU Multi-Step Exam Thundering-Herd Spike on 127.0.0.1:5200
    // (Same user journey as exam-spike.k6.js, avoiding Windows->Docker host firewall blocks)
    const spikeLatencies: number[] = [];
    let spikeRequests = 0;
    let spikeCompletedJourneys = 0;
    let spikeFailedRequests = 0;
    let spikeCacheHeaderVerified = true;

    const runVuSession = async (vuId: number, durationMs: number) => {
      const endAt = Date.now() + durationMs;
      const token = studentTokens[vuId % studentTokens.length];
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'X-Forwarded-For': `198.55.${Math.floor(vuId / 250)}.${(vuId % 250) + 1}`,
      };

      while (Date.now() < endAt) {
        const timedFetch = async (url: string, init?: RequestInit) => {
          const t0 = performance.now();
          const res = await fetch(url, init);
          const ms = performance.now() - t0;
          spikeLatencies.push(ms);
          spikeRequests++;
          if (res.status >= 400) spikeFailedRequests++;
          return res;
        };

        try {
          await timedFetch(`${lbUrl}/api/v1/courses`, { headers });
          const meR = await timedFetch(`${lbUrl}/api/v1/auth/me`, { headers });
          const cc = meR.headers.get('cache-control') || '';
          if (!cc.toLowerCase().includes('no-store')) spikeCacheHeaderVerified = false;

          const startR = await timedFetch(`${lbUrl}/api/v1/exams/load_exam_1/start`, {
            method: 'POST',
            headers,
          });
          const startJson = (await startR.json()) as any;
          if (startR.status === 200 && startJson?.data?.alreadySubmitted === false) {
            await timedFetch(`${lbUrl}/api/v1/exams/load_exam_1/sync`, {
              method: 'PATCH',
              headers,
              body: JSON.stringify({ answers: { load_q_0: 0, load_q_1: 1 } }),
            });
          }
          await timedFetch(`${lbUrl}/api/v1/exams/load_exam_1/submit`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ answers: { load_q_0: 0, load_q_1: 1 } }),
          });
          spikeCompletedJourneys++;
        } catch {
          spikeFailedRequests++;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
    };

    // Warmup 10 VUs (3s) then spike 80 VUs (10s)
    await Promise.all(Array.from({ length: 10 }, (_, idx) => runVuSession(idx, 3000)));
    await Promise.all(Array.from({ length: 80 }, (_, idx) => runVuSession(idx, 10000)));

    spikeLatencies.sort((a, b) => a - b);
    const pct = (p: number) =>
      spikeLatencies.length > 0
        ? Number(spikeLatencies[Math.min(spikeLatencies.length - 1, Math.floor(spikeLatencies.length * p))].toFixed(1))
        : 0;

    report.examSpike80VUs = {
      completedJourneys: spikeCompletedJourneys,
      totalRequests: spikeRequests,
      failedRequests: spikeFailedRequests,
      errorRatePct: Number(((spikeFailedRequests / Math.max(1, spikeRequests)) * 100).toFixed(2)),
      p50Ms: pct(0.5),
      p95Ms: pct(0.95),
      p99Ms: pct(0.99),
      privateCacheNoStoreVerified: spikeCacheHeaderVerified,
    };

    // 7. Hard Worker Failover Test (Kill Worker-2 Mid-Traffic)
    let failoverRunning = true;
    const failoverStats = {
      preKillOk: 0,
      preKillFail: 0,
      postKillOk: 0,
      postKillFail: 0,
    };
    let killedWorker2 = false;

    const trafficLoop = async () => {
      let c = 0;
      while (failoverRunning) {
        c++;
        try {
          const r = await fetch(`${lbUrl}/api/v1/courses`, {
            headers: { 'X-Forwarded-For': `198.54.1.${(c % 200) + 1}` },
          });
          if (r.status === 200) {
            killedWorker2 ? failoverStats.postKillOk++ : failoverStats.preKillOk++;
          } else {
            killedWorker2 ? failoverStats.postKillFail++ : failoverStats.preKillFail++;
          }
        } catch {
          killedWorker2 ? failoverStats.postKillFail++ : failoverStats.preKillFail++;
        }
        await new Promise((r) => setTimeout(r, 30));
      }
    };

    const loadWorkers = Array.from({ length: 4 }, () => trafficLoop());
    await new Promise((r) => setTimeout(r, 1500));
    killedWorker2 = true;
    killTree(workers[1].proc.pid);
    await new Promise((r) => setTimeout(r, 3000));
    failoverRunning = false;
    await Promise.all(loadWorkers);

    const worker1RssEndKb = getWindowsProcessRssKb(workers[0].proc.pid!);

    report.failoverAndMemory = {
      failoverStats,
      worker1HealthyAfter: upstreams[0].healthy,
      worker2HealthyAfter: upstreams[1].healthy,
      upstreamRequestDistribution: upstreams.map((u) => ({
        id: u.id,
        requests: u.requests,
        errors: u.errors,
        healthy: u.healthy,
      })),
      worker1RssStartKb,
      worker1RssEndKb,
      worker1RssDeltaKb:
        worker1RssStartKb && worker1RssEndKb ? worker1RssEndKb - worker1RssStartKb : null,
    };

    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } finally {
    lb.stop();
    for (const w of workers) {
      killTree(w.proc.pid);
    }
  }
}

main().catch((err) => {
  process.stderr.write(`${err?.stack || err}\n`);
  process.exit(1);
});
