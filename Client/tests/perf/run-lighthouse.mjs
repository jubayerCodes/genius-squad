import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import lighthouse from 'lighthouse';
import desktopConfig from 'lighthouse/core/config/desktop-config.js';

const require = createRequire(import.meta.url);
const lighthouseDir = path.dirname(require.resolve('lighthouse'));
const chromeLauncher = require(require.resolve('chrome-launcher', { paths: [lighthouseDir] }));

const PORT = 3100;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

async function isServerUp(url) {
  try {
    const res = await fetch(url);
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForServer(url, timeoutMs = 45_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isServerUp(url)) return;
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function startNextServer() {
  const nextBin = path.resolve(import.meta.dirname, '../../node_modules/.bin/next.cmd');
  const child = spawn('cmd.exe', ['/c', nextBin, 'start', '-p', String(PORT)], {
    cwd: path.resolve(import.meta.dirname, '../..'),
    stdio: 'ignore',
    detached: false,
  });
  return child;
}

function summarizeLhr(url, preset, lhr) {
  const perf = Math.round((lhr.categories.performance?.score ?? 0) * 100);
  const a11y = Math.round((lhr.categories.accessibility?.score ?? 0) * 100);
  const bp = Math.round((lhr.categories['best-practices']?.score ?? 0) * 100);
  const seo = Math.round((lhr.categories.seo?.score ?? 0) * 100);

  const lcp = Math.round(lhr.audits['largest-contentful-paint']?.numericValue ?? 0);
  const fcp = Math.round(lhr.audits['first-contentful-paint']?.numericValue ?? 0);
  const cls = Number((lhr.audits['cumulative-layout-shift']?.numericValue ?? 0).toFixed(4));
  const tbt = Math.round(lhr.audits['total-blocking-time']?.numericValue ?? 0);
  const si = Math.round(lhr.audits['speed-index']?.numericValue ?? 0);

  return { url, preset, perf, a11y, bp, seo, lcpMs: lcp, fcpMs: fcp, cls, tbtMs: tbt, speedIndexMs: si };
}

async function main() {
  let serverProc = null;
  const alreadyUp = await isServerUp(BASE_URL);
  if (!alreadyUp) {
    serverProc = startNextServer();
    await waitForServer(BASE_URL);
  }

  const chrome = await chromeLauncher.launch({
    chromePath: CHROME_PATH,
    chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu'],
  });

  const results = [];
  try {
    const targets = ['/', '/exams'];
    const presets = ['desktop', 'mobile'];

    for (const route of targets) {
      for (const preset of presets) {
        const flags = {
          port: chrome.port,
          output: 'json',
          logLevel: 'error',
          onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'],
        };

        const runnerResult =
          preset === 'desktop'
            ? await lighthouse(`${BASE_URL}${route}`, flags, desktopConfig)
            : await lighthouse(`${BASE_URL}${route}`, flags);
        results.push(summarizeLhr(route, preset, runnerResult.lhr));
      }
    }

    const outDir = path.resolve(import.meta.dirname, '../../test-results');
    await fs.mkdir(outDir, { recursive: true });
    await fs.writeFile(path.join(outDir, 'lighthouse-summary.json'), JSON.stringify(results, null, 2));

    process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);

    const failures = results.filter((r) => r.lcpMs > 2500 || r.cls > 0.1 || r.perf < 70 || r.a11y < 90);
    if (failures.length > 0) {
      process.stderr.write(`Lighthouse budget breaches:\n${JSON.stringify(failures, null, 2)}\n`);
      process.exitCode = 1;
    }
  } finally {
    await chrome.kill();
    if (serverProc && !serverProc.killed) {
      spawn('taskkill', ['/pid', String(serverProc.pid), '/T', '/F'], { stdio: 'ignore' });
    }
  }
}

main().catch((err) => {
  process.stderr.write(`${err?.stack || err}\n`);
  process.exit(1);
});
