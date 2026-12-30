import { expect, test } from './room';

test('a TV and three phones all reach the backend', async ({ openRoom }) => {
  const { tv, phones } = await openRoom(3);
  for (const page of [tv, ...phones]) {
    await expect(page.getByRole('status')).toHaveText('The stage is ready.');
  }
});
