import { expect, test } from '@playwright/test';

test('the page loads and the backend answers', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('requestfailed', (request) => problems.push(`failed: ${request.url()}`));
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${response.status()}: ${response.url()}`);
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Mattbox' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('The stage is ready.');
  expect(problems).toEqual([]);
});
