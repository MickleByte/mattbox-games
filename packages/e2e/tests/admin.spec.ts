import { expect, test } from './room';

const password = process.env.ADMIN_PASSWORD ?? (process.env.BASE_URL ? '' : 'mattbox');

// It changes the prompts, so it never runs on prod, which passes no password.
test.skip(!password, 'No admin password for this site');

test('log in, then add, edit and switch off a prompt', async ({ page }) => {
  const text = `Test prompt ${Date.now()}`;
  await page.goto('/?admin');
  await expect(page.getByText('Connecting…')).toBeHidden();
  await page.getByLabel('Password').fill('wrong');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('alert')).toHaveText('That’s not the password.');
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();

  await page.getByLabel('Prompt', { exact: true }).fill(text);
  await page.getByRole('button', { name: 'Add prompt' }).click();
  await page.getByLabel('Search prompts').fill(text);
  const row = page.getByRole('listitem');
  await expect(row).toHaveCount(1);

  await row.getByRole('button', { name: 'Edit' }).click();
  await row.getByLabel('Prompt').fill(`${text} edited`);
  await row.getByLabel('Used in').selectOption('final');
  await row.getByRole('button', { name: 'Save' }).click();
  await expect(row).toContainText(`${text} edited`);
  await expect(row).toContainText('Final');

  await row.getByRole('button', { name: 'Switch off' }).click();
  await expect(row.getByRole('button', { name: 'Switch on' })).toBeVisible();

  // Still logged in, and still there.
  await page.reload();
  await page.getByLabel('Show', { exact: true }).selectOption('off');
  await page.getByLabel('Search prompts').fill(text);
  await expect(row).toContainText(`${text} edited`);
});
