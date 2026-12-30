import { expect, test } from './room';

test('three players join and the TV starts the show', async ({ openRoom }) => {
  const { tv, phones } = await openRoom(['Jo', 'Dan', 'Priya']);
  await expect(tv.getByRole('list', { name: 'Players' }).getByRole('listitem')).toHaveText([
    'Jo',
    'Dan',
    'Priya',
  ]);
  await tv.getByRole('button', { name: 'Start the show' }).click();
  for (const screen of [tv, ...phones]) {
    await expect(screen.getByRole('timer')).toBeVisible();
  }
});

test('titles on a phone are big', async ({ openRoom }) => {
  const { phones } = await openRoom(['Jo']);
  for (const phone of phones) {
    await expect(phone.getByText('You’re in, Jo')).toHaveCSS('font-size', '40px');
  }
});

test('a wrong code and a taken name each get a clear message', async ({ openRoom, openPhone }) => {
  const { code } = await openRoom(['Jo']);
  const phone = await openPhone('/');
  await phone.getByLabel('Room code').fill(code === 'BBBB' ? 'CCCC' : 'BBBB');
  await phone.getByLabel('Your name').fill('jo');
  await phone.getByRole('button', { name: 'Join the show' }).click();
  await expect(phone.getByRole('alert')).toContainText('no show with that code');

  await phone.getByLabel('Room code').fill(code);
  await phone.getByRole('button', { name: 'Join the show' }).click();
  await expect(phone.getByRole('alert')).toContainText('already has that name');
});

test('a refreshed phone and TV both keep their place', async ({ openRoom }) => {
  const { tv, phones } = await openRoom(['Jo', 'Dan', 'Priya']);
  await tv.getByRole('button', { name: 'Start the show' }).click();
  const [jo] = phones;
  if (!jo) throw new Error('No Jo');
  await expect(jo.getByRole('timer')).toBeVisible();

  for (const screen of [jo, tv]) {
    await screen.reload();
    await expect(screen.getByRole('timer')).toBeVisible();
  }
  await expect(jo.getByText('Jo', { exact: true })).toBeVisible();
});

test('hosting and joining work when tapped before a slow connection is ready', async ({
  page: tv,
  context,
}) => {
  await context.route('**/config.json', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await tv.goto('/');
  await tv.getByRole('button', { name: 'Hosting?' }).click();
  const code = await tv.getByTestId('room-code').innerText();
  const phone = await context.newPage();
  await phone.goto(`/?room=${code}`);
  await phone.getByLabel('Your name').fill('Jo');
  await phone.getByRole('button', { name: 'Join the show' }).click();
  await expect(phone.getByRole('heading', { name: 'You’re in, Jo' })).toBeVisible();
});
