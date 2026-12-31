import jsQR from 'jsqr';
import { PNG } from 'pngjs';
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

test('the QR code on the TV leads to its own room', async ({ openRoom, openPhone }) => {
  const { tv, code } = await openRoom([]);
  const picture = PNG.sync.read(await tv.getByRole('img', { name: 'Scan to join' }).screenshot());
  const link = jsQR(new Uint8ClampedArray(picture.data), picture.width, picture.height)?.data;
  expect(link).toBe(`${new URL(tv.url()).origin}/?room=${code}`);
  const phone = await openPhone(link ?? '');
  await expect(phone.getByLabel('Room code')).toHaveValue(code);
});

test('a wrong code and a taken name each get a clear message', async ({ openRoom, openPhone }) => {
  const { code } = await openRoom(['Jo']);
  const phone = await openPhone('/');
  await phone.getByLabel('Room code').fill('KVAR');
  await phone.getByLabel('Your name').fill('jo');
  await phone.getByRole('button', { name: 'Join the show' }).click();
  await expect(phone.getByRole('alert')).toContainText('no show with that code');

  await phone.getByLabel('Room code').fill(code === 'BBBB' ? 'CCCC' : 'BBBB');
  await phone.getByLabel('Your name').fill('jo');
  await phone.getByRole('button', { name: 'Join the show' }).click();
  await expect(phone.getByRole('alert')).toContainText('no show with that code');

  await phone.getByLabel('Room code').fill(code);
  await phone.getByRole('button', { name: 'Join the show' }).click();
  await expect(phone.getByRole('alert')).toContainText('already has that name');
});

test('a phone that corrects the code from an old link keeps its place after a refresh', async ({
  openRoom,
  openPhone,
}) => {
  const { code } = await openRoom([]);
  const phone = await openPhone(`/?room=${code === 'BBBB' ? 'CCCC' : 'BBBB'}`);
  await phone.getByLabel('Room code').fill(code);
  await phone.getByLabel('Your name').fill('Jo');
  await phone.getByRole('button', { name: 'Join the show' }).click();
  await expect(phone.getByRole('heading', { name: 'You’re in, Jo' })).toBeVisible();
  await phone.reload();
  await expect(phone.getByRole('heading', { name: 'You’re in, Jo' })).toBeVisible();
});

test('names fit on the TV with eight players, and stay easy to read', async ({ openRoom }) => {
  const names = ['Jo', 'Christopher', 'Anne-Marie B', '一二三四五六七八九十甲乙', 'WWWWWWWWWWWW'];
  const { tv } = await openRoom([...names, 'Dan', 'Priya', 'Sam']);
  const labels = tv.getByRole('list', { name: 'Players' }).locator('.cast-name');
  await expect(labels).toHaveCount(8);
  const sizes = await labels.evaluateAll((all) =>
    all.map((label) => {
      const isClipped =
        label.scrollWidth > label.clientWidth || label.scrollHeight > label.clientHeight;
      return isClipped ? 0 : Number.parseFloat(getComputedStyle(label).fontSize);
    }),
  );
  expect(sizes[0]).toBe(32);
  // One long word shrinks a little, rather than leaving its last letter on a line of its own.
  expect(sizes[1]).toBeGreaterThanOrEqual(20);
  expect(sizes[2]).toBeGreaterThanOrEqual(24);
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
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
