import { test, expect } from '@playwright/test';
import {
  defaultStudentUser,
  installGeniusSquadApiMock,
} from './helpers/mockApi';

test.describe('Student Checkout, Exam Resilience & Interaction Latency', () => {
  test('logs in via /login, purges legacy token, and persists session on reload', async ({
    page,
  }) => {
    await installGeniusSquadApiMock(page, { currentUser: null });

    await page.addInitScript(() => {
      localStorage.setItem('genius_token', 'legacy_insecure_token');
    });

    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.getByPlaceholder('name@example.com').fill(defaultStudentUser.email);
    await page.getByPlaceholder('আপনার পাসওয়ার্ড দিন').fill('student123');
    await page.getByRole('button', { name: /লগইন/ }).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.locator('h1')).toContainText(defaultStudentUser.name);

    const legacyToken = await page.evaluate(() => localStorage.getItem('genius_token'));
    expect(legacyToken).toBeNull();

    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('h1')).toContainText(defaultStudentUser.name);
  });

  test('completes course enrollment -> bKash/Nagad MFS payment -> dashboard PENDING state', async ({
    page,
  }) => {
    await installGeniusSquadApiMock(page);

    await page.goto('/courses/ssc-final-revision/enroll', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /পেমেন্টে এগিয়ে যান/ }).click();

    await expect(page).toHaveURL(/\/courses\/ssc-final-revision\/payment$/);

    // Switch payment method Nagad -> bKash
    await page.getByRole('button', { name: /Nagad/ }).click();
    await expect(page.getByText('Nagad Send Money নম্বর:')).toBeVisible();
    await page.getByRole('button', { name: /bKash/ }).click();
    await expect(page.getByText('bKash Send Money নম্বর:')).toBeVisible();

    // Test TrxID client validation
    await page.getByPlaceholder('01XXXXXXXXX').fill('01711223344');
    await page.getByPlaceholder('যেমন: 8N7A2BCX1').fill('123');
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByText(/সঠিক ট্রানজেকশন আইডি দিন/)).toBeVisible();

    // Valid TrxID submit
    await page.getByPlaceholder('যেমন: 8N7A2BCX1').fill('trx889900');
    await page.locator('form button[type="submit"]').click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText('Final Revision Batch')).toBeVisible();
    await expect(page.getByText(/যাচাইকরণাধীন/)).toBeVisible();
  });

  test('preserves MCQ drafts across hard refresh, enforces <200ms INP click responsiveness, and auto-submits on timeout', async ({
    page,
  }) => {
    const state = await installGeniusSquadApiMock(page, { examRemainingSeconds: 120 });

    await page.goto('/exams/exam_pw_1/take', { waitUntil: 'networkidle' });
    await expect(page.getByText('নিউটনের দ্বিতীয় সূত্র কোনটি?')).toBeVisible();

    // Security check: answer key must never exist in rendered DOM
    const html = await page.content();
    expect(html).not.toContain('correctOption');

    // Measure UI click-to-paint latency (INP proxy) on MCQ option selection
    const optButton = page.locator('#question-q_pw_1 button', { hasText: 'F = ma' });
    const interactionMs = await page.evaluate(async () => {
      const btn = Array.from(document.querySelectorAll('#question-q_pw_1 button')).find((b) =>
        b.textContent?.includes('F = ma')
      ) as HTMLButtonElement;
      const t0 = performance.now();
      btn.click();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return performance.now() - t0;
    });
    expect(interactionMs).toBeLessThan(200);
    await expect(optButton).toBeVisible();

    // Verify localStorage draft stored and survives hard reload
    const storedDraft = await page.evaluate(() =>
      localStorage.getItem('gs_exam_draft_exam_pw_1_stu_pw_1')
    );
    expect(storedDraft).toContain('"q_pw_1":0');

    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByText('নিউটনের দ্বিতীয় সূত্র কোনটি?')).toBeVisible();

    // Now test timer-expiry auto-submit with short remainingSeconds
    state.examRemainingSeconds = 2;
    await page.goto('/exams/exam_pw_1/take', { waitUntil: 'networkidle' });

    await expect(page).toHaveURL(/\/exams\/exam_pw_1\/result$/, { timeout: 10_000 });
    expect(state.submitCalls).toHaveLength(1);
    await expect(page.getByText('বল = ভর × ত্বরণ')).toBeVisible();

    // Switch to leaderboard tab
    await page.getByRole('button', { name: /মেধাতালিকা \/ Leaderboard/ }).click();
    await expect(page.getByText(defaultStudentUser.name)).toBeVisible();
  });
});
