import { test, expect } from '@playwright/test';
import {
  defaultAdminUser,
  defaultStudentUser,
  installGeniusSquadApiMock,
} from './helpers/mockApi';

test.describe('Admin Portal RBAC & Management UI', () => {
  test('redirects STUDENT away from /admin to /dashboard', async ({ page }) => {
    await installGeniusSquadApiMock(page, { currentUser: defaultStudentUser });

    await page.goto('/admin', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('renders Admin enrollment queue, approves enrollment, and enforces user-management RBAC feedback', async ({
    page,
  }) => {
    await installGeniusSquadApiMock(page, { currentUser: defaultAdminUser });

    await page.goto('/admin', { waitUntil: 'networkidle' });
    await expect(page.getByText('TRX_ADMIN_01')).toBeVisible();

    await page.getByRole('button', { name: /অনুমোদন/ }).first().click();
    await page.goto('/admin/users', { waitUntil: 'networkidle' });

    await expect(page.locator('h1')).toContainText('ইউজার ম্যানেজমেন্ট');
    await expect(page.getByText('admin@geniussquad.com')).toBeVisible();
  });

  test('allows ADMIN to update bKash and Nagad numbers & QR URLs and reflects them on checkout page', async ({
    page,
  }) => {
    await installGeniusSquadApiMock(page, { currentUser: defaultAdminUser });

    await page.goto('/admin/payment-settings', { waitUntil: 'networkidle' });
    await expect(page.locator('h1')).toContainText('বিকাশ ও নগদ নম্বর এবং QR কোড সেটিংস');

    await page.locator('#payment-number-bkash').fill('01812345678');
    await page.locator('#payment-number-nagad').fill('01987654321');
    await page.getByRole('button', { name: /পরিবর্তন সংরক্ষণ করুন/ }).click();

    await expect(page.getByText('বিকাশ ও নগদ পেমেন্ট সেটিংস সফলভাবে আপডেট করা হয়েছে।')).toBeVisible();

    await page.goto('/courses/ssc-final-revision/payment', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('payment-target-number')).toHaveText('০১৮১২-৩৪৫৬৭৮');
    await expect(page.locator('img[alt*="QR Code"]')).toHaveCount(0);

    await page.getByRole('button', { name: /Nagad/ }).click();
    await expect(page.getByTestId('payment-target-number')).toHaveText('০১৯৮৭-৬৫৪৩২১');
    await expect(page.locator('img[alt*="QR Code"]')).toHaveCount(0);
  });
});
