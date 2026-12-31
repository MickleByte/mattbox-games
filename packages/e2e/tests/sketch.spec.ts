import { expect, test } from './room';
import { drawLine, lines, pad, sendDrawing, sendLine, startSketch } from './sketch';

test('three players sketch, write and sketch again, and one refreshes part-way', async ({
  openRoom,
}) => {
  const { tv, phones } = await openRoom(['Jo', 'Dan', 'Priya'], { query: '?try=sketch' });
  const [jo, dan, priya] = phones;
  if (!jo || !dan || !priya) throw new Error('Missing players');
  await startSketch(tv);

  await expect(tv.getByRole('heading', { name: 'Draw what your phone says' })).toBeVisible();
  await expect(tv.getByText('1 of 3', { exact: true })).toBeVisible();
  const prompts = await Promise.all(
    phones.map((phone) => phone.getByRole('heading', { level: 1 }).innerText()),
  );
  expect(new Set(prompts).size).toBe(3);

  // Half a drawing, then a refresh. It is all still there, and there is time to add to it.
  await drawLine(jo, 0.2);
  await jo.getByRole('button', { name: 'red' }).click();
  await drawLine(jo, 0.4);
  await jo.reload();
  await expect(lines(pad(jo))).toHaveCount(2);
  await sendDrawing(jo, 0.6);
  await expect(jo.getByRole('heading', { name: 'Lovely. Passing it on' })).toBeVisible();
  await jo.reload();
  await expect(jo.getByRole('heading', { name: 'Lovely. Passing it on' })).toBeVisible();
  await sendDrawing(dan);
  await sendDrawing(priya);

  await expect(tv.getByRole('heading', { name: 'Say what you see' })).toBeVisible();
  const passed = phones.map((phone) =>
    phone.getByRole('img', { name: 'The sketch you were passed' }),
  );
  for (const sketch of passed) await expect(lines(sketch)).not.toHaveCount(0);
  // Jo's has three lines, and somebody else has it.
  const counts = await Promise.all(passed.map((sketch) => lines(sketch).count()));
  expect([...counts].sort()).toEqual([1, 1, 3]);
  expect(counts[0]).toBe(1);

  const texts = ['Written by Jo', 'Written by Dan', 'Written by Priya'];
  await Promise.all(phones.map((phone, i) => sendLine(phone, texts[i] ?? '')));

  await expect(tv.getByText('3 of 3', { exact: true })).toBeVisible();
  for (const [i, phone] of phones.entries()) {
    const heading = phone.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText(/^Written by/);
    await expect(heading).not.toHaveText(texts[i] ?? '');
    await expect(lines(pad(phone))).toHaveCount(0);
  }
  await Promise.all(phones.map((phone) => sendDrawing(phone)));
  await expect(tv.getByText('3 of 3', { exact: true })).toBeHidden();
});

test('what is on a phone when time runs out goes in', async ({ openRoom }) => {
  const { tv, phones } = await openRoom(['Jo', 'Dan', 'Priya'], {
    query: '?try=sketch&sketch=8&caption=8',
  });
  await startSketch(tv);
  await expect(pad(phones[0] ?? tv)).toBeVisible();
  // Drawn, but never sent.
  for (const phone of phones) await drawLine(phone);
  const written = phones.map((phone) => phone.getByLabel('What’s going on here?'));
  for (const box of written) await expect(box).toBeVisible();
  for (const box of written) await box.fill('Never sent');
  for (const phone of phones) {
    await expect(phone.getByRole('heading', { name: 'Never sent' })).toBeVisible();
  }
});

test('the pad and the picture leave room for “Send it” on a small phone', async ({ openRoom }) => {
  const { tv, phones } = await openRoom(['Jo', 'Dan', 'Priya'], { query: '?try=sketch' });
  const [jo] = phones;
  if (!jo) throw new Error('No Jo');
  await jo.setViewportSize({ width: 375, height: 667 });
  await startSketch(tv);
  const send = jo.getByRole('button', { name: 'Send it' });
  await expect(send).toBeInViewport({ ratio: 1 });
  await expect(pad(jo)).toBeInViewport({ ratio: 1 });
  // With Safari's bars showing.
  await jo.setViewportSize({ width: 375, height: 553 });
  await expect(send).toBeInViewport({ ratio: 1 });
  await expect(pad(jo)).toBeInViewport({ ratio: 1 });

  await Promise.all(phones.map((phone) => sendDrawing(phone)));
  const picture = jo.getByRole('img', { name: 'The sketch you were passed' });
  await expect(picture).toBeVisible();
  // Less than an iPhone SE has left once its keyboard and address bar are showing.
  await jo.setViewportSize({ width: 375, height: 320 });
  await jo.getByLabel('What’s going on here?').focus();
  await expect(picture).toBeInViewport({ ratio: 1 });
  await expect(send).toBeInViewport({ ratio: 1 });

  // A real keyboard covers the page and leaves its size alone. Only the visual viewport shrinks.
  const setVisible = (height: number) =>
    jo.evaluate((visible) => {
      const viewport = window.visualViewport as VisualViewport;
      Object.defineProperty(viewport, 'height', { value: visible, configurable: true });
      viewport.dispatchEvent(new Event('resize'));
    }, height);
  const bottomOf = async (item: typeof send) => {
    const box = await item.boundingBox();
    return box ? box.y + box.height : Number.NaN;
  };
  await jo.setViewportSize({ width: 375, height: 667 });
  for (const visible of [320, 360, 400]) {
    await setVisible(visible);
    await expect.poll(() => bottomOf(send)).toBeLessThanOrEqual(visible);
    expect(await bottomOf(picture)).toBeLessThan(await bottomOf(send));
  }
  // It makes use of the room when there is some.
  const { width = 0 } = (await picture.boundingBox()) ?? {};
  expect(width).toBeGreaterThan(180);
});
