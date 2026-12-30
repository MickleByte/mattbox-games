import { expect, test } from '@playwright/test';

test('the page loads and the backend opens a room', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('requestfailed', (request) => problems.push(`failed: ${request.url()}`));
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${response.status()}: ${response.url()}`);
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Mattbox' })).toBeVisible();
  // Going online proves the socket works. A room code proves Lambda and DynamoDB do too.
  await expect(async () => {
    await page.getByRole('button', { name: 'Hosting?' }).click({ timeout: 1000 });
    await expect(page.getByTestId('room-code')).toHaveText(/^[A-Z]{4}$/, { timeout: 3000 });
  }).toPass();
  expect(problems).toEqual([]);
});
