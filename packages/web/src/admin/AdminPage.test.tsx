import type { ClientMessage, Prompt, ServerMessage } from '@mattbox/game';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { AdminPage } from './AdminPage';

class FakeSocket extends EventTarget {
  static OPEN = 1;
  static latest: FakeSocket;
  readyState = 1;
  sent: ClientMessage[] = [];
  constructor() {
    super();
    FakeSocket.latest = this;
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
const list = (version: number, prompts: Prompt[], saved: string | null = null) =>
  receive({ type: 'prompts', version, from: 0, total: prompts.length, prompts, saved });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const texts = () => screen.queryAllByRole('listitem').map(({ textContent }) => textContent);
const addBox = () => screen.getAllByLabelText<HTMLInputElement>('Prompt')[0] as HTMLInputElement;

function lastSave() {
  const message = FakeSocket.latest.sent.at(-1);
  if (message?.type !== 'admin-save') throw new Error('Nothing saved');
  return message;
}

beforeEach(async () => {
  sessionStorage.setItem('mattbox-admin', 'token');
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('fetch', async () => Response.json({ wsUrl: 'ws://test' }));
  render(<AdminPage />);
  await vi.waitFor(() => expect(FakeSocket.latest).toBeDefined());
  await act(async () => {
    FakeSocket.latest.dispatchEvent(new Event('open'));
  });
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

test('shows the list once every page is here, and ignores pages of an older one', async () => {
  const page = { type: 'prompts', total: 3, saved: null } as const;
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

test('an edit sends only what changed, and stays open until that is saved', async () => {
  await list(1, BOOK);
  click('Edit “Two”');
  const editBox = () => screen.getAllByLabelText<HTMLInputElement>('Prompt')[1];
  const box = editBox();
  if (box) fireEvent.change(box, { target: { value: 'Second' } });
  click('Save');
  expect(lastSave()).toMatchObject({ replaces: 'Two', change: { text: 'Second' } });
  await list(2, BOOK, 'something else');
  expect(editBox()?.value).toBe('Second');
  await list(3, [prompt('Second')], lastSave().id);
  expect(editBox()).toBeUndefined();
});

test('what is typed while an earlier prompt is being added stays', async () => {
  await list(1, BOOK);
  fireEvent.change(addBox(), { target: { value: 'First' } });
  click('Add prompt');
  fireEvent.change(addBox(), { target: { value: 'Next idea' } });
  await list(2, [prompt('First'), ...BOOK], lastSave().id);
  expect(addBox().value).toBe('Next idea');
});

test('a save counts even if a newer list overtakes the one that says so', async () => {
  await list(1, BOOK);
  fireEvent.change(addBox(), { target: { value: 'My draft' } });
  click('Add prompt');
  const answer = { type: 'prompts', total: 3, saved: lastSave().id } as const;
  await receive({ ...answer, version: 2, from: 0, prompts: BOOK.slice(0, 2) });
  await list(3, BOOK);
  await receive({ ...answer, version: 2, from: 2, prompts: BOOK.slice(2) });
  expect(addBox().value).toBe('');
});
