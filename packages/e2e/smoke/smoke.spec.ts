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
  await page.getByRole('button', { name: 'Hosting?' }).click();
  // The first request to a new stack also starts the backend up.
  await expect(page.getByTestId('room-code')).toHaveText(/^[A-Z]{4}$/, { timeout: 15_000 });
  expect(problems).toEqual([]);
});
