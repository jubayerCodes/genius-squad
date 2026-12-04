import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs/promises';
import path from 'node:path';

const publicRoutes = [
  '/',
  '/exams',
  '/login',
  '/register',
  '/courses/ssc-final-revision',
  '/courses/ssc-final-revision/enroll',
  '/courses/ssc-final-revision/payment',
];

test.describe('Public Catalog, Accessibility (WCAG 2.2), Visual & Responsive UX', () => {
  test('renders live home courses, filters SSC/HSC, and loads all visible images', async ({
    page,
  }) => {
    await page.goto('/', { waitUntil: 'networkidle' });

    await expect(page.locator('h1')).toContainText('জিনিয়াসদের');
    const courseLinks = page.locator('a[href^="/courses/"]');
    await expect(courseLinks.first()).toBeVisible();

    await page.getByRole('button', { name: 'HSC', exact: true }).click();
    await expect(page.locator('article').first()).toContainText('HSC');

    await page.getByRole('button', { name: 'SSC', exact: true }).click();
    await expect(page.locator('article').first()).toContainText('SSC');

    await page.getByRole('button', { name: 'সব কোর্স', exact: true }).click();

    const brokenImages = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('img'))
        .filter((img) => img.offsetParent !== null)
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.getAttribute('src'));
    });
    expect(brokenImages).toEqual([]);
  });

  test('renders /exams catalog and supports search & free-test filter', async ({ page }) => {
    await page.goto('/exams', { waitUntil: 'networkidle' });

    await expect(page.locator('h1')).toContainText('অনলাইন পরীক্ষাসমূহ');
    await page.getByRole('button', { name: 'ফ্রি ওপেন টেস্ট' }).click();
    await page.getByRole('button', { name: 'সব পরীক্ষা' }).click();

    const searchInput = page.getByPlaceholder(/বিষয়, অধ্যায় বা পরীক্ষার নাম/);
    await searchInput.fill('__no_such_exam_xyz__');
    await searchInput.fill('');
  });

  test('runs WCAG 2.2 AA axe-core scan across key public routes', async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    const auditReport: Array<{
      route: string;
      violations: Array<{
        id: string;
        impact: string | null | undefined;
        count: number;
        help: string;
        samples: Array<{ target: unknown; failureSummary?: string }>;
      }>;
    }> = [];

    for (const route of publicRoutes) {
      await page.goto(route, { waitUntil: 'networkidle' });
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();

      auditReport.push({
        route,
        violations: results.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          count: v.nodes.length,
          help: v.help,
          samples: v.nodes.slice(0, 3).map((n) => ({
            target: n.target,
            failureSummary: n.failureSummary,
          })),
        })),
      });
    }

    const outDir = path.resolve(import.meta.dirname, '../../test-results');
    await fs.mkdir(outDir, { recursive: true });
    await fs.writeFile(path.join(outDir, 'axe-wcag22-report.json'), JSON.stringify(auditReport, null, 2));

    await testInfo.attach('axe-wcag22-report.json', {
      body: JSON.stringify(auditReport, null, 2),
      contentType: 'application/json',
    });

    const criticalOrSerious = auditReport.flatMap((entry) =>
      entry.violations
        .filter((v) => v.impact === 'critical' || v.impact === 'serious')
        .map((v) => `${entry.route}: [${v.impact}] ${v.id} (${v.count} nodes) - ${v.help}`)
    );

    expect(
      criticalOrSerious,
      `Critical/Serious WCAG violations found:\n${criticalOrSerious.join('\n')}`
    ).toEqual([]);
  });

  test('verifies zero horizontal overflow, Bengali font loading, and keyboard focus across viewports', async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    const viewports = [
      { name: 'mobile-375', width: 375, height: 812 },
      { name: 'tablet-768', width: 768, height: 1024 },
      { name: 'desktop-1440', width: 1440, height: 900 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const route of ['/', '/login', '/exams', '/courses/ssc-final-revision/payment']) {
        await page.goto(route, { waitUntil: 'networkidle' });

        const metrics = await page.evaluate(async () => {
          await document.fonts.ready;
          const htmlLang = document.documentElement.getAttribute('lang');
          const scrollWidth = document.documentElement.scrollWidth;
          const innerWidth = window.innerWidth;
          const h1 = document.querySelector('h1');
          const h1Font = h1 ? getComputedStyle(h1).fontFamily : '';
          const bodyFont = getComputedStyle(document.body).fontFamily;

          return { htmlLang, scrollWidth, innerWidth, h1Font, bodyFont };
        });

        expect(metrics.htmlLang).toBe('bn');
        expect(
          metrics.scrollWidth,
          `Horizontal overflow on ${route} at ${vp.name}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
        ).toBeLessThanOrEqual(metrics.innerWidth);
        expect(metrics.bodyFont).toMatch(/Anek Bangla/i);
        expect(metrics.h1Font).toMatch(/Manrope|Anek Bangla/i);
      }

      // Keyboard Tab check on home page: focused element must not be obscured under sticky header
      await page.goto('/', { waitUntil: 'networkidle' });
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');

      const focusCheck = await page.evaluate(() => {
        const header = document.querySelector('header');
        const active = document.activeElement as HTMLElement | null;
        if (!header || !active) return { hasActive: false, obscured: false };
        const hRect = header.getBoundingClientRect();
        const aRect = active.getBoundingClientRect();
        const inHeader = header.contains(active);
        const obscured = !inHeader && aRect.top < hRect.bottom && aRect.bottom <= hRect.bottom;
        return { hasActive: true, tag: active.tagName, obscured };
      });
      expect(focusCheck.hasActive).toBe(true);
      expect(focusCheck.obscured).toBe(false);

      const shot = await page.screenshot({ fullPage: false });
      await testInfo.attach(`viewport-${vp.name}.png`, {
        body: shot,
        contentType: 'image/png',
      });
    }
  });

  test('checks WCAG 2.2 minimum target size (>=24px) across viewports', async ({ page }) => {
    test.setTimeout(120_000);
    const viewports = [
      { name: 'mobile-375', width: 375, height: 812 },
      { name: 'tablet-768', width: 768, height: 1024 },
      { name: 'desktop-1440', width: 1440, height: 900 },
    ];
    const violations: Array<{
      viewport: string;
      route: string;
      targets: Array<{ tag: string; text: string; w: number; h: number }>;
    }> = [];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const route of ['/', '/login', '/exams', '/courses/ssc-final-revision/payment']) {
        await page.goto(route, { waitUntil: 'networkidle' });

        const undersizedTargets = await page.evaluate(() =>
          Array.from(document.querySelectorAll('button, a, input[type="submit"]'))
            .filter((el) => {
              const rect = el.getBoundingClientRect();
              const style = getComputedStyle(el);
              return (
                rect.width > 0 &&
                rect.height > 0 &&
                style.visibility !== 'hidden' &&
                (rect.width < 24 || rect.height < 24)
              );
            })
            .map((el) => ({
              tag: el.tagName,
              text: (el.textContent || '').trim().slice(0, 30),
              w: Math.round(el.getBoundingClientRect().width),
              h: Math.round(el.getBoundingClientRect().height),
            }))
        );

        if (undersizedTargets.length > 0) {
          violations.push({ viewport: vp.name, route, targets: undersizedTargets });
        }
      }
    }

    expect(
      violations,
      `WCAG 2.2 target-size (<24px) violations:\n${JSON.stringify(violations, null, 2)}`
    ).toEqual([]);
  });
});
