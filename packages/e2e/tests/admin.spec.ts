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

test('add, edit and switch off something to draw', async ({ page }) => {
  const text = `Test drawing ${Date.now()}`;
  await page.goto('/?admin');
  await expect(page.getByText('Connecting…')).toBeHidden();
  await page.getByLabel('Password').fill(getPassword());
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('button', { name: 'Sketchy Lines' }).click();
  await expect(page.getByRole('heading', { name: 'Add something to draw' })).toBeVisible();

  await page.getByRole('textbox', { name: 'Prompt' }).fill(text);
  await page.getByRole('button', { name: 'Add prompt' }).click();
  await page.getByRole('searchbox', { name: 'Search prompts' }).fill(text);
  const row = page.getByRole('listitem');
  await expect(row).toHaveCount(1);

  await row.getByRole('button', { name: 'Edit' }).click();
  const form = page.getByRole('region', { name: 'Edit a prompt' });
  await form.getByRole('textbox', { name: 'Prompt' }).fill(`${text} edited`);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(row).toContainText(`${text} edited`);

  await row.getByRole('button', { name: 'Switch off' }).click();
  await expect(row.getByRole('button', { name: 'Switch on' })).toBeVisible();

  // Bagheads never hears of it.
  await page.getByRole('button', { name: 'Bagheads' }).click();
  await page.getByRole('searchbox', { name: 'Search prompts' }).fill(text);
  await expect(row).toHaveCount(0);
});

for (const game of ['Bagheads', 'Sketchy Lines']) {
  test(`switch several off and on again in ${game}`, async ({ page }) => {
    const text = `Test set ${Date.now()}`;
    await page.goto('/?admin');
    await expect(page.getByText('Connecting…')).toBeHidden();
    await page.getByLabel('Password').fill(getPassword());
    await page.getByRole('button', { name: 'Log in' }).click();
    await page.getByRole('button', { name: game }).click();

    const search = page.getByRole('searchbox', { name: 'Search prompts' });
    const row = page.getByRole('listitem');
    await search.fill(text);
    for (const [i, name] of ['a', 'b', 'c'].entries()) {
      await page.getByRole('textbox', { name: 'Prompt' }).fill(`${text} ${name}`);
      await page.getByRole('button', { name: 'Add prompt' }).click();
      await expect(row).toHaveCount(i + 1);
    }

    const bar = page.getByRole('region', { name: 'Ticked prompts' });
    // From the keyboard, and from two searches.
    await search.fill(`${text} a`);
    await page.getByRole('checkbox', { name: `Tick “${text} a”` }).press('Space');
    await search.fill(`${text} b`);
    await page.getByRole('checkbox', { name: 'Tick all 1 showing' }).press('Space');
    await expect(bar).toContainText('2 ticked, 1 not showing');
    await bar.getByRole('button', { name: 'Switch off' }).click();
    await expect(bar).toBeHidden();

    await page.reload();
    await page.getByRole('button', { name: game }).click();
    await search.fill(text);
    await expect(row.getByRole('button', { name: 'Switch on' })).toHaveCount(2);
    await expect(row.getByRole('button', { name: 'Switch off' })).toHaveCount(1);

    await page.getByRole('checkbox', { name: 'Tick all 3 showing' }).check();
    await bar.getByRole('button', { name: 'Switch on' }).click();
    await expect(row.getByRole('button', { name: 'Switch off' })).toHaveCount(3);
    // Nothing is left on for real games to be dealt.
    await page.getByRole('checkbox', { name: 'Tick all 3 showing' }).check();
    await bar.getByRole('button', { name: 'Switch off' }).click();
    await expect(row.getByRole('button', { name: 'Switch on' })).toHaveCount(3);
  });
}
