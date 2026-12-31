import { test as base, devices, expect, type Page } from '@playwright/test';

export type Room = { tv: Page; phones: Page[]; code: string };

/** Opens a room on a TV-sized screen, and joins it from one separate phone per name. */
export const test = base.extend<{
  openRoom: (names: string[], options?: { query?: string }) => Promise<Room>;
  openPhone: (path: string) => Promise<Page>;
}>({
  openPhone: async ({ browser, baseURL }, use) => {
    const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
    const { defaultBrowserType: _, ...phone } = devices['iPhone 15'];
    await use(async (path) => {
      const context = await browser.newContext({ ...phone, ...(baseURL ? { baseURL } : {}) });
      contexts.push(context);
      const page = await context.newPage();
      await page.goto(path);
      return page;
    });
    await Promise.all(contexts.map((context) => context.close()));
  },

  openRoom: async ({ page: tv, openPhone }, use) => {
    await use(async (names, { query = '' } = {}) => {
      await tv.setViewportSize({ width: 1280, height: 720 });
      await tv.goto(`/${query}`);
      await tv.getByRole('button', { name: 'Hosting?' }).click();
      const code = await tv.getByTestId('room-code').innerText();

      // One at a time, so that players always line up in the same order.
      const phones: Page[] = [];
      for (const name of names) {
        const phone = await openPhone(`/?room=${code}`);
        await phone.getByLabel('Your name').fill(name);
        await phone.getByRole('button', { name: 'Join the show' }).click();
        await expect(phone.getByRole('heading', { name: `You’re in, ${name}` })).toBeVisible();
        phones.push(phone);
      }
      return { tv, phones, code };
    });
  },
});

/** Opens the game again in the same browser, like someone who closed the tab by mistake. */
export async function comeBack(old: Page, code: string, name: string): Promise<Page> {
  const phone = await old.context().newPage();
  await phone.goto(`/?room=${code}`);
  await phone.getByRole('button', { name: `Rejoin ${code} as ${name}` }).click();
  return phone;
}

export { expect };
