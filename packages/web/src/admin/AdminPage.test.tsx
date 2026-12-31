import {
  type ClientMessage,
  type GameId,
  type Prompt,
  promptKey,
  type ServerMessage,
} from '@mattbox/game';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { AdminPage } from './AdminPage';
import { REPLY_WITHIN_MS, SAVED_WITHIN_MS } from './useAdmin';

class FakeSocket extends EventTarget {
  static OPEN = 1;
  static count = 0;
  static latest: FakeSocket;
  readyState = 1;
  sent: ClientMessage[] = [];
  constructor() {
    super();
    FakeSocket.latest = this;
    FakeSocket.count++;
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {}
}

const prompt = (text: string): Prompt => ({ text, kind: 'normal', enabled: true });
const BOOK = [prompt('One'), prompt('Two'), prompt('Three')];

const receive = (message: ServerMessage) =>
  act(async () => {
    FakeSocket.latest.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));
  });
const list = (
  version: number,
  prompts: Prompt[],
  saved: string | null = null,
  game: GameId = 'bagheads',
) => receive({ type: 'prompts', game, version, from: 0, total: prompts.length, prompts, saved });
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const click = (name: string) => fireEvent.click(button(name));
const texts = () => screen.queryAllByRole('listitem').map(({ textContent }) => textContent);
const addBox = () => screen.getAllByLabelText<HTMLInputElement>('Prompt')[0] as HTMLInputElement;

const editBox = () => screen.getAllByLabelText<HTMLInputElement>('Prompt')[1];

function lastSave() {
  const message = FakeSocket.latest.sent.at(-1);
  if (message?.type !== 'admin-save') throw new Error('Nothing saved');
  return message;
}

beforeEach(async () => {
  FakeSocket.count = 0;
  sessionStorage.setItem('mattbox-admin', 'token');
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('fetch', async () => Response.json({ wsUrl: 'ws://test' }));
  render(<AdminPage />);
  await vi.waitFor(() => expect(FakeSocket.count).toBe(1));
  await act(async () => {
    FakeSocket.latest.dispatchEvent(new Event('open'));
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

test('shows the list once every page is here, and ignores pages of an older one', async () => {
  const page = { type: 'prompts', game: 'bagheads', total: 3, saved: null } as const;
  await receive({ ...page, version: 2, from: 0, prompts: BOOK.slice(0, 2) });
  expect(texts()).toEqual([]);
  await receive({ ...page, version: 1, from: 0, prompts: [prompt('Old')] });
  await receive({ ...page, version: 2, from: 2, prompts: BOOK.slice(2) });
  expect(texts()).toHaveLength(3);
  expect(screen.queryByText('Old')).toBeNull();
});

test('a draft is only cleared once it has been added', async () => {
  await list(1, BOOK);
  fireEvent.change(addBox(), { target: { value: 'My draft' } });
  click('Switch off “Two”');
  expect(lastSave()).toMatchObject({ replaces: 'Two', change: { enabled: false } });
  await list(2, BOOK, lastSave().id);
  expect(addBox().value).toBe('My draft');

  click('Add prompt');
  expect(lastSave()).toMatchObject({ replaces: null, change: { text: 'My draft' } });
  await list(3, [prompt('My draft'), ...BOOK], lastSave().id);
  expect(addBox().value).toBe('');
});

test('an edit stays open until it is saved', async () => {
  await list(1, BOOK);
  click('Edit “Two”');
  const box = editBox();
  if (box) fireEvent.change(box, { target: { value: 'Second' } });
  click('Save');
  expect(lastSave()).toMatchObject({ replaces: 'Two', change: { text: 'Second', kind: 'normal' } });
  await list(2, BOOK, 'something else');
  expect(editBox()?.value).toBe('Second');
  await list(3, [prompt('Second')], lastSave().id);
  expect(editBox()).toBeUndefined();
});

test('nothing about a prompt can change while it is being saved', async () => {
  await list(1, BOOK);
  fireEvent.change(addBox(), { target: { value: 'First' } });
  click('Add prompt');
  expect(addBox().disabled).toBe(true);
  expect(button('Switch off “Two”').disabled).toBe(true);
  await receive({ type: 'refused', reason: 'bad-message', message: 'No.' });
  expect(addBox().disabled).toBe(false);
  expect(addBox().value).toBe('First');
  expect(screen.getByRole('alert').textContent).toBe('No.');
});

test('a save that gets no answer says so, keeps the draft and connects again', async () => {
  await list(1, BOOK);
  vi.useFakeTimers();
  fireEvent.change(addBox(), { target: { value: 'My draft' } });
  click('Add prompt');
  const quiet = FakeSocket.latest;
  await act(() => vi.advanceTimersByTimeAsync(REPLY_WITHIN_MS + 2000));
  expect(FakeSocket.latest).not.toBe(quiet);
  await act(async () => {
    FakeSocket.latest.dispatchEvent(new Event('open'));
  });
  expect(FakeSocket.latest.sent).toEqual([
    { type: 'admin-prompts', token: 'token', game: 'bagheads' },
  ]);
  await list(1, BOOK);
  expect(screen.getByRole('alert').textContent).toContain('Check whether that was saved');
  expect(addBox().value).toBe('My draft');
  expect(addBox().disabled).toBe(false);
});

test('a save counts even if a newer list overtakes the one that says so', async () => {
  await list(1, BOOK);
  fireEvent.change(addBox(), { target: { value: 'My draft' } });
  click('Add prompt');
  const answer = { type: 'prompts', game: 'bagheads', total: 3, saved: lastSave().id } as const;
  await receive({ ...answer, version: 2, from: 0, prompts: BOOK.slice(0, 2) });
  await list(3, BOOK);
  await receive({ ...answer, version: 2, from: 2, prompts: BOOK.slice(2) });
  expect(addBox().value).toBe('');
});

test('an edit stays open when its prompt changes, and when the login runs out', async () => {
  await list(1, BOOK);
  click('Edit “Two”');
  const box = editBox();
  if (box) fireEvent.change(box, { target: { value: 'Half a thought' } });
  await list(2, [prompt('Renamed elsewhere')]);
  expect(editBox()?.value).toBe('Half a thought');

  await receive({ type: 'refused', reason: 'admin-expired', message: 'Please log in again.' });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret' } });
  click('Log in');
  await receive({ type: 'admin', token: 'new' });
  await list(2, BOOK);
  expect(screen.queryByLabelText('Password')).toBeNull();
  expect(editBox()?.value).toBe('Half a thought');
});

test('an edit can be saved again after a rename whose answer got lost', async () => {
  await list(1, BOOK);
  click('Edit “Two”');
  const type = (value: string) => {
    const box = editBox();
    if (box) fireEvent.change(box, { target: { value } });
  };
  type('Second');
  click('Save');
  await receive({ type: 'refused', reason: 'bad-message', message: 'Lost.' });
  await list(2, [prompt('One'), prompt('Second'), prompt('Three')]);
  type('Third time lucky');
  click('Save');
  expect(lastSave()).toMatchObject({
    replaces: 'Second',
    change: { text: 'Third time lucky', kind: 'normal' },
  });
});

test('each game has a tab, which asks for the latest list and keeps what is half-typed', async () => {
  expect(FakeSocket.latest.sent).toEqual([
    { type: 'admin-prompts', token: 'token', game: 'bagheads' },
  ]);
  await list(1, BOOK);
  fireEvent.change(addBox(), { target: { value: 'My draft' } });

  click('Sketchy Lines');
  expect(FakeSocket.latest.sent.at(-1)).toEqual({
    type: 'admin-prompts',
    token: 'token',
    game: 'sketch',
  });
  await list(1, [prompt('A snail')], null, 'sketch');
  expect(texts()).toEqual([expect.stringContaining('A snail')]);
  // There is no final to pick for, and less room.
  expect(screen.queryByRole('combobox', { name: 'Used in' })).toBeNull();
  const box = screen.getByRole<HTMLInputElement>('textbox', { name: 'Prompt' });
  expect(box.maxLength).toBe(45);
  fireEvent.change(box, { target: { value: 'A cow' } });
  click('Add prompt');
  expect(lastSave()).toMatchObject({ game: 'sketch', replaces: null, change: { text: 'A cow' } });
  await list(2, [prompt('A cow'), prompt('A snail')], lastSave().id, 'sketch');
  expect(texts()).toHaveLength(2);

  click('Bagheads');
  // The one we have will do until then.
  expect(texts()).toHaveLength(BOOK.length);
  expect(FakeSocket.latest.sent.at(-1)).toMatchObject({ type: 'admin-prompts', game: 'bagheads' });
  await list(2, [prompt('From someone else'), ...BOOK]);
  expect(texts()).toHaveLength(BOOK.length + 1);
  expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Prompt' }).value).toBe('My draft');
});

test('a new connection asks for the game on screen', async () => {
  await list(1, BOOK);
  click('Sketchy Lines');
  await list(1, [prompt('A snail')], null, 'sketch');
  const first = FakeSocket.latest;
  await act(async () => {
    first.dispatchEvent(new Event('close'));
  });
  await vi.waitFor(() => expect(FakeSocket.latest).not.toBe(first), { timeout: 3000 });
  await act(async () => {
    FakeSocket.latest.dispatchEvent(new Event('open'));
  });
  expect(FakeSocket.latest.sent).toEqual([
    { type: 'admin-prompts', token: 'token', game: 'sketch' },
  ]);
});

test('a list from before the connection dropped is asked for again when it is opened', async () => {
  await list(1, BOOK);
  click('Sketchy Lines');
  await list(1, [prompt('A snail')], null, 'sketch');
  click('Bagheads');
  await list(1, BOOK);
  fireEvent.change(addBox(), { target: { value: 'Four' } });
  click('Add prompt');
  const first = FakeSocket.latest;
  await act(async () => {
    first.dispatchEvent(new Event('close'));
  });
  click('Sketchy Lines');
  await vi.waitFor(() => expect(FakeSocket.latest).not.toBe(first), { timeout: 3000 });
  await act(async () => {
    FakeSocket.latest.dispatchEvent(new Event('open'));
  });
  await list(1, [prompt('A snail')], null, 'sketch');
  expect(screen.getByRole('alert').textContent).toContain('Check whether that was saved');

  click('Bagheads');
  expect(FakeSocket.latest.sent).toEqual([
    { type: 'admin-prompts', token: 'token', game: 'sketch' },
    { type: 'admin-prompts', token: 'token', game: 'bagheads' },
  ]);
  await list(2, [prompt('Four'), ...BOOK]);
  expect(texts()).toHaveLength(4);
});

describe('ticking several', () => {
  const box = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name });
  const tick = (...names: string[]) => {
    for (const name of names) fireEvent.click(box(`Tick “${name}”`));
  };
  const search = (text: string) =>
    fireEvent.change(screen.getByLabelText('Search prompts'), { target: { value: text } });
  const bar = () => screen.queryByRole('region', { name: 'Ticked prompts' })?.textContent ?? '';
  const off = (text: string) => ({ ...prompt(text), enabled: false });

  function lastSwitch() {
    const message = FakeSocket.latest.sent.at(-1);
    if (message?.type !== 'admin-switch') throw new Error('Nothing switched');
    return message;
  }

  test('switches them in one save, and clears the ticks once that has worked', async () => {
    await list(1, BOOK);
    expect(bar()).toBe('');
    tick('One', 'Three');
    expect(bar()).toContain('2 ticked');
    click('Switch off');
    expect(lastSwitch()).toMatchObject({
      game: 'bagheads',
      keys: ['One', 'Three'].map(prompt).map(promptKey),
      enabled: false,
    });
    expect(button('Switch on').disabled).toBe(true);
    expect(bar()).toContain('2 ticked');
    await list(2, [off('One'), prompt('Two'), off('Three')], lastSwitch().id);
    expect(bar()).toBe('');
  });

  test('a set can be built from several searches, and says how many are not showing', async () => {
    await list(1, BOOK);
    search('One');
    tick('One');
    search('T');
    expect(bar()).toContain('1 ticked, 1 not showing');
    fireEvent.click(box('Tick all 2 showing'));
    expect(bar()).toContain('3 ticked, 1 not showing');
    fireEvent.click(box('Tick all 2 showing'));
    expect(bar()).toContain('1 ticked, 1 not showing');
    search('');
    expect(box('Tick all 3 showing').indeterminate).toBe(true);
    click('Clear');
    expect(bar()).toBe('');
  });

  test('says which were left out, because someone else had reworded them', async () => {
    await list(1, BOOK);
    tick('One', 'Two');
    click('Switch off');
    await list(3, [off('One'), prompt('Second'), prompt('Three')], lastSwitch().id);
    expect(bar()).toContain('0 ticked');
    expect(bar()).toContain('Left out, because of a change in the meantime: “Two”');
    click('Clear');
    expect(bar()).toBe('');
  });

  test('says which were left out, because someone else had changed them in another way', async () => {
    await list(1, BOOK);
    tick('One', 'Two', 'Three');
    click('Switch off');
    const now = [off('One'), { ...prompt('Two'), kind: 'final' as const }, off('Three')];
    await list(3, now, lastSwitch().id);
    expect(bar()).toContain('1 ticked');
    expect(bar()).toContain('Left out, because of a change in the meantime: “Two”');
    expect(box('Tick “Two”').checked).toBe(true);
    // Now that it is on screen as it is, it can be switched.
    click('Switch off');
    expect(bar()).not.toContain('Left out');
    expect(lastSwitch().keys).toEqual(now.slice(1, 2).map(promptKey));
    await list(4, [off('One'), { ...off('Two'), kind: 'final' }, off('Three')], lastSwitch().id);
    expect(bar()).toBe('');
  });

  test('a refusal keeps the ticks', async () => {
    await list(1, BOOK);
    tick('One', 'Two');
    click('Switch off');
    await receive({ type: 'refused', reason: 'prompts-needed', message: 'Too few.' });
    expect(screen.getByRole('alert').textContent).toBe('Too few.');
    expect(bar()).toContain('2 ticked');
    expect(button('Switch off').disabled).toBe(false);
  });

  test('a dropped connection keeps the ticks, and shows what was really saved', async () => {
    await list(1, BOOK);
    tick('One', 'Two');
    vi.useFakeTimers();
    click('Switch off');
    await act(() => vi.advanceTimersByTimeAsync(REPLY_WITHIN_MS + 2000));
    await act(async () => {
      FakeSocket.latest.dispatchEvent(new Event('open'));
    });
    await list(2, [off('One'), off('Two'), prompt('Three')]);
    expect(screen.getByRole('alert').textContent).toContain('Check whether that was saved');
    expect(bar()).toContain('2 ticked');
    expect(texts()[0]).toContain('Off');
  });

  test('an answer that stops half-way keeps the ticks, and says to check', async () => {
    await list(1, BOOK);
    tick('One', 'Two');
    vi.useFakeTimers();
    click('Switch off');
    const after = [off('One'), off('Two'), prompt('Three')];
    await receive({
      type: 'prompts',
      game: 'bagheads',
      version: 2,
      from: 0,
      total: 3,
      prompts: after.slice(0, 2),
      saved: lastSwitch().id,
    });
    await act(() => vi.advanceTimersByTimeAsync(REPLY_WITHIN_MS + 2000));
    expect(bar()).toContain('2 ticked');
    await act(async () => {
      FakeSocket.latest.dispatchEvent(new Event('open'));
    });
    await list(2, after);
    expect(screen.getByRole('alert').textContent).toContain('Check whether that was saved');
    expect(bar()).toContain('2 ticked');
    expect(texts()[0]).toContain('Off');
  });

  test('a tick follows its prompt through a change of wording here', async () => {
    await list(1, BOOK);
    tick('Two');
    click('Edit “Two”');
    const edit = editBox();
    if (edit) fireEvent.change(edit, { target: { value: 'Second' } });
    click('Save');
    await list(2, [prompt('One'), prompt('Second'), prompt('Three')], lastSave().id);
    expect(bar()).toContain('1 ticked');
    expect(bar()).not.toContain('Left out');
    expect(box('Tick “Second”').checked).toBe(true);
  });

  test.each(['open', 'cancelled'])(
    'a tick follows a rewording whose answer got lost, with the edit %s',
    async (edit) => {
      await list(1, BOOK);
      tick('Two');
      vi.useFakeTimers();
      click('Edit “Two”');
      const field = editBox();
      if (field) fireEvent.change(field, { target: { value: ' Second  ' } });
      click('Save');
      await act(() => vi.advanceTimersByTimeAsync(REPLY_WITHIN_MS + 2000));
      if (edit === 'cancelled') click('Cancel');
      await act(async () => {
        FakeSocket.latest.dispatchEvent(new Event('open'));
      });
      await list(2, [prompt('One'), prompt('Second'), prompt('Three')]);
      expect(bar()).toContain('1 ticked');
      expect(bar()).not.toContain('Left out');
      click('Switch off');
      expect(lastSwitch().keys).toEqual([promptKey(prompt('Second'))]);
    },
  );

  test('a tick stays put when its rewording was refused', async () => {
    await list(1, BOOK);
    tick('Two');
    click('Edit “Two”');
    const field = editBox();
    if (field) fireEvent.change(field, { target: { value: 'One' } });
    click('Save');
    await receive({ type: 'refused', reason: 'prompt-invalid', message: 'Already there.' });
    await list(2, [prompt('One'), prompt('Reworded elsewhere'), prompt('Three')]);
    expect(box('Tick “One”').checked).toBe(false);
    expect(bar()).toContain('Left out, because of a change in the meantime: “Two”');
  });

  test('a save that finishes after we have connected again still shows up', async () => {
    await list(1, BOOK);
    tick('One', 'Two');
    vi.useFakeTimers();
    click('Switch off');
    await act(async () => {
      FakeSocket.latest.dispatchEvent(new Event('close'));
    });
    await act(() => vi.advanceTimersByTimeAsync(2000));
    await act(async () => {
      FakeSocket.latest.dispatchEvent(new Event('open'));
    });
    const ask = { type: 'admin-prompts', token: 'token', game: 'bagheads' };
    // Too soon: the save has not happened yet.
    await list(1, BOOK);
    expect(FakeSocket.latest.sent).toEqual([ask]);
    await act(() => vi.advanceTimersByTimeAsync(SAVED_WITHIN_MS));
    expect(FakeSocket.latest.sent).toEqual([ask, ask]);
    await list(2, [off('One'), off('Two'), prompt('Three')]);
    expect(texts()[0]).toContain('Off');
    expect(bar()).toContain('2 ticked');
    expect(screen.getByRole('alert').textContent).toContain('Check whether that was saved');
    // Once is enough.
    await act(() => vi.advanceTimersByTimeAsync(SAVED_WITHIN_MS * 2));
    expect(FakeSocket.latest.sent).toHaveLength(2);
  });

  test('looking again waits for anything else that is being saved', async () => {
    await list(1, BOOK);
    tick('One');
    vi.useFakeTimers();
    click('Switch off');
    await act(async () => {
      FakeSocket.latest.dispatchEvent(new Event('close'));
    });
    await act(() => vi.advanceTimersByTimeAsync(2000));
    await act(async () => {
      FakeSocket.latest.dispatchEvent(new Event('open'));
    });
    await list(1, BOOK);
    await act(() => vi.advanceTimersByTimeAsync(SAVED_WITHIN_MS - 5000));
    click('Switch off “Three”');
    await act(() => vi.advanceTimersByTimeAsync(5000));
    const { id } = lastSave();
    await list(3, [off('One'), prompt('Two'), off('Three')], id);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(FakeSocket.latest.sent.at(-1)?.type).toBe('admin-prompts');
  });

  test('a new prompt with an old wording keeps its own tick', async () => {
    const reword = async (from: string, to: string, version: number, after: string[]) => {
      click(`Edit “${from}”`);
      const field = editBox();
      if (field) fireEvent.change(field, { target: { value: to } });
      click('Save');
      await list(version, after.map(prompt), lastSave().id);
    };
    await list(1, BOOK);
    await reword('Two', 'Second', 2, ['One', 'Second', 'Three']);
    await list(3, ['Two', 'One', 'Second', 'Three'].map(prompt));
    tick('Two');
    await reword('Two', 'New', 4, ['New', 'One', 'Second', 'Three']);
    expect(box('Tick “New”').checked).toBe(true);
    expect(box('Tick “Second”').checked).toBe(false);
  });
});
