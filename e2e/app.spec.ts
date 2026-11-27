import { expect, test, type Page } from '@playwright/test';

const SUPABASE = 'https://e2e-test.supabase.co';
const EVENT = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Office Christmas 2026',
  description: 'Our yearly mutual gift exchange.',
  eventDate: '2026-12-20',
  budgetMin: 200000,
  budgetMax: 500000,
  currency: 'VND',
  revealOpen: true,
};
const RECIPIENT = {
  fullName: 'Lê Tuấn Vũ',
  nickname: 'Vũ',
  interests: ['Gaming', 'Technology', 'Mechanical keyboards'],
  wishlist: 'Desk accessories',
  note: 'Prefers practical gifts',
};

async function mockBackend(page: Page) {
  const revealRequests: { email: string; eventId: string }[] = [];
  await page.route(`${SUPABASE}/rest/v1/rpc/get_public_event`, (route) =>
    route.fulfill({ json: EVENT, headers: { 'access-control-allow-origin': '*' } }),
  );
  await page.route(`${SUPABASE}/functions/v1/reveal-match`, async (route) => {
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    }
    const body = route.request().postDataJSON() as { email: string; eventId: string };
    revealRequests.push(body);
    const headers = { 'access-control-allow-origin': '*' };
    if (body.email === 'thanh@company.com') return route.fulfill({ json: { success: true, recipient: RECIPIENT }, headers });
    return route.fulfill({
      status: 404,
      json: { success: false, code: 'not_found', message: "We couldn't find a participant with that email. Please check and try again." },
      headers,
    });
  });
  return revealRequests;
}

async function noHorizontalOverflow(page: Page) {
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(client);
}

test('landing page renders without loading the admin bundle', async ({ page }) => {
  await mockBackend(page);
  const scripts: string[] = [];
  page.on('request', (r) => r.resourceType() === 'script' && scripts.push(r.url()));
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: /Office Christmas 2026/ })).toBeVisible();
  await expect(page.getByLabel('Your email')).toBeVisible();
  await expect(page.getByRole('button', { name: /Reveal My Match/ })).toBeEnabled();
  await expect(page.getByText('Only you see your match')).toBeVisible();
  expect(scripts.some((s) => /supabase-.*\.js/.test(s))).toBe(false);
  await noHorizontalOverflow(page);
});

test('full reveal: ~5s animation, minimal result card, replay without a new request', async ({ page }) => {
  const requests = await mockBackend(page);
  await page.goto('./');
  await page.getByLabel('Your email').fill('  Thanh@Company.com ');
  const started = Date.now();
  await page.getByRole('button', { name: /Reveal My Match/ }).click();

  await expect(page.getByText(/Santa is checking the list/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Lê Tuấn Vũ' })).toBeVisible({ timeout: 9000 });
  const elapsed = Date.now() - started;
  expect(elapsed).toBeGreaterThan(4000);
  expect(elapsed).toBeLessThan(8000);

  expect(requests).toHaveLength(1);
  expect(requests[0]).toEqual({ eventId: EVENT.id, email: 'thanh@company.com' });
  await expect(page.getByText('Mechanical keyboards')).toBeVisible();
  await expect(page.getByText('Desk accessories')).toBeVisible();
  await expect(page.getByText(/200[.,]000/).first()).toBeVisible(); // budget shown when configured
  expect(await page.locator('body').innerText()).not.toMatch(/@/);
  await noHorizontalOverflow(page);

  await page.getByRole('button', { name: /Replay reveal/ }).click();
  await expect(page.getByText(/Santa is checking the list/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Lê Tuấn Vũ' })).toBeVisible({ timeout: 9000 });
  expect(requests).toHaveLength(1);
});

test('unknown email shows the generic message', async ({ page }) => {
  await mockBackend(page);
  await page.goto('./');
  await page.getByLabel('Your email').fill('stranger@company.com');
  await page.getByRole('button', { name: /Reveal My Match/ }).click();
  await expect(page.getByText(/couldn't find a participant with that email/)).toBeVisible();
});

test('reduced motion reveals quickly', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await mockBackend(page);
  await page.goto('http://127.0.0.1:4173/santa_secret/');
  await page.getByLabel('Your email').fill('thanh@company.com');
  const started = Date.now();
  await page.getByRole('button', { name: /Reveal My Match/ }).click();
  await expect(page.getByRole('heading', { name: 'Lê Tuấn Vũ' })).toBeVisible({ timeout: 4000 });
  expect(Date.now() - started).toBeLessThan(3000);
  await context.close();
});

test('admin deep link works under the Pages sub-path and requires sign-in', async ({ page }) => {
  await page.goto('admin/participants');
  await expect(page.getByRole('heading', { name: 'Organizer sign in' })).toBeVisible();
  await expect(page).toHaveURL(/\/santa_secret\/admin\/login$/);
  await noHorizontalOverflow(page);
});

for (const width of [320, 375, 768, 1024, 1440]) {
  test(`no horizontal overflow at ${width}px`, async ({ page }) => {
    await mockBackend(page);
    await page.setViewportSize({ width, height: 800 });
    await page.goto('./');
    await expect(page.getByLabel('Your email')).toBeVisible();
    await noHorizontalOverflow(page);
  });
}
