import { expect, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { sent } from '@/core/fixtures';
import { items, profiles, sessions, translations, userSources, users } from '@/db/schema';
import { testDb } from '@/db/testing';

const { db, pool } = testDb();
const USER = 'e2e-reader';
const TOKEN = 'e2e-session-token';
const SOURCE = 'e2e-test';

async function cleanUp() {
  await db.delete(users).where(eq(users.id, USER)); // cascades to session, profile, sources, words
  await db.delete(items).where(eq(items.sourceId, SOURCE)); // cascades to translations
}

test.beforeAll(async () => {
  await cleanUp();
  await db.insert(users).values({ id: USER, email: 'e2e-reader@example.com' });
  await db.insert(sessions).values({ sessionToken: TOKEN, userId: USER, expires: new Date(Date.now() + 3600_000) });
  await db.insert(profiles).values({ userId: USER, homeLang: 'en', targetLang: 'de' });
  await db.insert(userSources).values({ userId: USER, sourceId: SOURCE });
  for (const n of [1, 2, 3]) {
    const sentences = [
      sent(`Alpha${n} leaders met today.`, [[`Alpha${n}`, `Alfa${n}`, 100]], { part: 'headline' }),
      sent(`The Beta${n} report was long.`, [[`Beta${n}`, `Bericht${n}`, 200]]),
      sent(`A Gamma${n} remark followed.`, [[`Gamma${n}`, `Bemerkung${n}`, 300]]),
    ];
    const [item] = await db
      .insert(items)
      .values({
        sourceId: SOURCE,
        url: `https://example.com/e2e/${n}`,
        headline: `Alpha${n} leaders met today.`,
        body: `The Beta${n} report was long. A Gamma${n} remark followed.`,
        textHash: `e2e-${n}`,
        publishedAt: new Date(Date.UTC(2026, 10, 20 - n)),
      })
      .returning();
    await db.insert(translations).values({
      itemId: item.id,
      targetLang: 'de',
      status: 'ok',
      textHash: `e2e-${n}`,
      record: { sentences },
    });
  }
});

test.afterAll(async () => {
  await cleanUp();
  await pool.end();
});

test('read, tap a word, say Got it, and it stays foreign after reload', async ({ page, context }, testInfo) => {
  await context.addCookies([{ name: 'authjs.session-token', value: TOKEN, url: 'http://localhost:3100' }]);
  await page.goto('/feed');

  const first = page.locator('article').first();
  await expect(first.getByRole('heading')).toBeVisible();
  // Three sentences, one foreign word each.
  await expect(first.locator('.feed-word')).toHaveCount(3);
  await expect(first.getByText('Read original')).toHaveAttribute('href', 'https://example.com/e2e/1');
  await expect(first.getByText('E2E Test Source (fake)')).toBeVisible();
  await expect(first.getByText(/Fake attribution for tests/)).toBeVisible();

  const word = first.getByRole('button', { name: 'Alfa1' });
  const box = (await word.boundingBox())!;
  console.log(`word button box: ${box.width.toFixed(1)} x ${box.height.toFixed(1)}`);
  expect(box.height).toBeGreaterThanOrEqual(44);

  await page.emulateMedia({ colorScheme: 'light' });
  await page.screenshot({ path: testInfo.outputPath('feed-light.png') });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: testInfo.outputPath('feed-dark.png') });
  await word.click();
  await expect(page.getByRole('dialog')).toContainText('Alfa1 = Alpha1');
  await page.screenshot({ path: testInfo.outputPath('feed-dark-popover.png') });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.screenshot({ path: testInfo.outputPath('feed-light-popover.png') });
  for (const name of ['Practise more', 'Got it']) {
    const b = (await page.getByRole('button', { name }).boundingBox())!;
    console.log(`${name} box: ${b.width.toFixed(1)} x ${b.height.toFixed(1)}`);
    expect(b.height).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(word).toBeFocused();

  await page.reload();
  await expect(page.locator('article').first().getByRole('button', { name: 'Alfa1' })).toBeVisible();

  await page.goto('/settings');
  await expect(page.getByText('1 words known')).toBeVisible();

  await page.goto('/feed');
  await expect(page.locator('article').first().locator('.feed-word')).toHaveCount(3);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('signed out: the API answers 401', async ({ request }) => {
  expect((await request.get('/api/feed')).status()).toBe(401);
  expect((await request.post('/api/words/verdict', { data: {} })).status()).toBe(401);
});
