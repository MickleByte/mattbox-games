import type { Page } from '@playwright/test';
import { comeBack, expect, test } from './room';

async function leave(phone: Page) {
  await phone.getByRole('button', { name: 'Leave', exact: true }).click();
  await phone.getByRole('button', { name: 'Leave the room' }).click();
  await expect(phone.getByLabel('Room code')).toHaveValue('');
  await expect(phone.getByRole('button', { name: 'Rejoin' })).toBeHidden();
}

async function join(phone: Page, code: string, name: string) {
  await phone.getByLabel('Room code').fill(code);
  await phone.getByLabel('Your name').fill(name);
  await phone.getByRole('button', { name: 'Join the show' }).click();
}

test('a player leaves and joins again from the same browser', async ({ openRoom }) => {
  const { tv, phones, code } = await openRoom(['Jo', 'Dan', 'Priya', 'Theo']);
  const theo = phones[3];
  if (!theo) throw new Error('No Theo');

  await leave(theo);
  await expect(tv.getByText('3 of 8')).toBeVisible();
  await theo.reload();
  await join(theo, code, 'Teddy');
  await expect(theo.getByRole('heading', { name: 'You’re in, Teddy' })).toBeVisible();

  await tv.getByRole('button', { name: 'Start the show' }).click();
  await expect(tv.getByText('0 of 4')).toBeVisible();
  await theo.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(theo.getByText('keep your score')).toBeVisible();
  await theo.getByRole('button', { name: 'Stay' }).click();
  await leave(theo);
  await expect(tv.getByText('0 of 3')).toBeVisible();
  await join(theo, code, 'Teddy');
  await expect(theo.getByRole('button', { name: 'Leave', exact: true })).toBeVisible();
  await expect(tv.getByText('0 of 4')).toBeVisible();
});

test('the host closes a room and opens another, and so can a phone', async ({ openRoom }) => {
  const { tv, phones, code } = await openRoom(['Jo', 'Dan', 'Priya']);
  await tv.getByRole('button', { name: 'Start the show' }).click();
  await expect(tv.getByText('0 of 3')).toBeVisible();

  await tv.getByRole('button', { name: 'Host menu' }).click();
  await tv.getByRole('button', { name: 'Close the room' }).click();
  await expect(tv.getByText('Close the room?')).toBeVisible();
  await tv.getByRole('button', { name: 'Close the room' }).click();
  for (const phone of phones) {
    await expect(phone.getByText('This room has closed.')).toBeVisible();
    await expect(phone.getByRole('button', { name: 'Join the show' })).toBeVisible();
  }

  await tv.getByRole('button', { name: 'Hosting?' }).click();
  await expect(tv.getByTestId('room-code')).not.toHaveText(code);
  const [jo] = phones;
  if (!jo) throw new Error('No Jo');
  await jo.getByRole('button', { name: 'Hosting?' }).click();
  await expect(jo.getByTestId('room-code')).toBeVisible();
});

test('a screen that was replaced can go to another room', async ({ openRoom }) => {
  const { tv, phones, code } = await openRoom(['Jo']);
  const [jo] = phones;
  if (!jo) throw new Error('No Jo');
  const newTab = await comeBack(jo, code, 'Jo');
  await expect(newTab.getByRole('heading', { name: 'You’re in, Jo' })).toBeVisible();
  await jo.getByRole('button', { name: 'Join or host another room' }).click();
  await jo.getByRole('button', { name: 'Hosting?' }).click();
  await expect(jo.getByTestId('room-code')).not.toHaveText(code);
  await expect(tv.getByText('1 of 8')).toBeVisible();
  await expect(newTab.getByRole('heading', { name: 'You’re in, Jo' })).toBeVisible();
});

test('a refreshed phone that cannot get through can still leave', async ({ openRoom }) => {
  const { phones, code } = await openRoom(['Jo']);
  const [jo] = phones;
  if (!jo) throw new Error('No Jo');
  await jo.routeWebSocket(/.*/, (socket) => socket.close());
  await jo.reload();
  await expect(jo.getByText('Finding your seat…')).toBeVisible();
  await leave(jo);
  await jo.reload();
  await expect(jo.getByRole('button', { name: `Rejoin ${code}` })).toBeHidden();
  await expect(jo.getByRole('button', { name: 'Hosting?' })).toBeVisible();
});
