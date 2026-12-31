import { expect, test } from './room';

test.skip(process.env.STAGE === 'prod', 'It changes the prompts, so it never runs on prod');
// A trace would keep a copy of the password.
test.use({ trace: 'off' });

function getPassword(): string {
  const { ADMIN_PASSWORD, BASE_URL } = process.env;
  if (!ADMIN_PASSWORD && BASE_URL) throw new Error('Set ADMIN_PASSWORD to that of this site');
  return ADMIN_PASSWORD || 'mattbox';
}

test('log in, then add, edit and switch off a prompt', async ({ page }) => {
  const password = getPassword();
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
  const form = page.getByRole('region', { name: 'Edit a prompt' });
  await form.getByLabel('Prompt').fill(`${text} edited`);
  await form.getByLabel('Used in').selectOption('final');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(row).toContainText(`${text} edited`);
  await expect(row).toContainText('Final');

  await row.getByRole('button', { name: 'Switch off' }).click();
  await expect(row.getByRole('button', { name: 'Switch on' })).toBeVisible();

  // Still logged in, and still there.
  await page.reload();
  await page.getByLabel('Show', { exact: true }).selectOption('off');
  await page.getByLabel('Search prompts').fill(text);
  await expect(row).toContainText(`${text} edited`);

  await row.getByRole('button', { name: 'Switch on' }).click();
  await expect(row).toHaveCount(0);
  await page.getByLabel('Show', { exact: true }).selectOption('final');
  await expect(row.getByRole('button', { name: 'Switch off' })).toBeVisible();
});
