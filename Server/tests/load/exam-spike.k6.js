import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate } from 'k6/metrics';

export const errorRate = new Rate('app_errors');

const BASE_URL = __ENV.BASE_URL || 'http://host.docker.internal:5200';
const TOKENS = JSON.parse(open('/scripts/.tmp-k6-tokens.json'));
const EXAM_ID = __ENV.EXAM_ID || 'load_exam_1';

export const options = {
  stages: [
    { duration: '5s', target: 10 }, // Smoke warmup
    { duration: '10s', target: 80 }, // Exam start thundering-herd spike
    { duration: '10s', target: 80 }, // Sustained peak exam sync/submit
    { duration: '5s', target: 0 }, // Ramp down
  ],
  thresholds: {
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<1000'],
    app_errors: ['rate<0.02'],
  },
};

export default function () {
  const idx = (__VU - 1) % TOKENS.length;
  const token = TOKENS[idx];
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
    'X-Forwarded-For': `198.51.100.${(__VU % 250) + 1}`,
  };

  // 1. Browse public courses
  const coursesRes = http.get(`${BASE_URL}/api/v1/courses`, { headers });
  const ok1 = check(coursesRes, { 'courses 200': (r) => r.status === 200 });

  // 2. Check private auth/me cache isolation
  const meRes = http.get(`${BASE_URL}/api/v1/auth/me`, { headers });
  const cacheHdr = String(meRes.headers['Cache-Control'] || meRes.headers['cache-control'] || '');
  const ok2 = check(meRes, {
    'me 200': (r) => r.status === 200,
    'me no-store': () => cacheHdr.toLowerCase().includes('no-store'),
  });

  // 3. Start or resume timed exam
  const startRes = http.post(`${BASE_URL}/api/v1/exams/${EXAM_ID}/start`, null, { headers });
  const ok3 = check(startRes, { 'exam start 200': (r) => r.status === 200 });

  // 4. Sync draft if still in progress
  let ok4 = true;
  if (startRes.status === 200 && startRes.json('data.alreadySubmitted') === false) {
    const syncRes = http.patch(
      `${BASE_URL}/api/v1/exams/${EXAM_ID}/sync`,
      JSON.stringify({ answers: { load_q_0: 0, load_q_1: 1 } }),
      { headers }
    );
    ok4 = check(syncRes, { 'exam sync 200': (r) => r.status === 200 });
  }

  // 5. Submit & fetch leaderboard
  const submitRes = http.post(
    `${BASE_URL}/api/v1/exams/${EXAM_ID}/submit`,
    JSON.stringify({ answers: { load_q_0: 0, load_q_1: 1 } }),
    { headers }
  );
  const ok5 = check(submitRes, { 'exam submit 200': (r) => r.status === 200 });

  errorRate.add(!(ok1 && ok2 && ok3 && ok4 && ok5));
  sleep(0.2);
}
