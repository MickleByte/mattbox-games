import { test as base, devices, type Page } from '@playwright/test';

export type Room = { tv: Page; phones: Page[] };

/** Opens one TV-sized host screen and as many separate phones as the test needs. */
export const test = base.extend<{ openRoom: (players: number) => Promise<Room> }>({
  openRoom: async ({ browser, baseURL }, use) => {
    const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
    const open = async (options: Parameters<typeof browser.newContext>[0]) => {
      const context = await browser.newContext({ ...options, ...(baseURL ? { baseURL } : {}) });
      contexts.push(context);
      const page = await context.newPage();
      await page.goto('/');
      return page;
    };

    await use(async (players) => {
      const phone = { ...devices['iPhone 15'] };
      Reflect.deleteProperty(phone, 'defaultBrowserType');
      const [tv, ...phones] = await Promise.all([
        open({ viewport: { width: 1280, height: 720 } }),
        ...Array.from({ length: players }, () => open(phone)),
      ]);
      return { tv, phones };
    });
    await Promise.all(contexts.map((context) => context.close()));
  },
});

export { expect } from '@playwright/test';
