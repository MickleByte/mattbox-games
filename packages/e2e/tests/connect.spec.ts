import { devices } from '@playwright/test';
import { expect, test } from './room';

test('a TV and three phones all reach the backend', async ({ openRoom }) => {
  const { tv, phones } = await openRoom(3);
  expect(phones).toHaveLength(3);
  const pages = [tv, ...phones];
  expect(new Set(pages.map((page) => page.context())).size).toBe(4);
  expect(tv.viewportSize()).toEqual({ width: 1280, height: 720 });
  for (const phone of phones) {
    expect(phone.viewportSize()).toEqual(devices['iPhone 15'].viewport);
  }
  for (const page of pages) {
    await expect(page.getByRole('status')).toHaveText('The stage is ready.');
  }
});
