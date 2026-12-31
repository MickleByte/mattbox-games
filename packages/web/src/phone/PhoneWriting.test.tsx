import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { PhoneWriting } from './PhoneWriting';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

const me = { id: 'jo', name: 'Jo', monster: 0, score: 0, connected: true, gone: false };
const screenWith = (change: { endsAt: number; isUpToDate: boolean }, onAnswer = vi.fn()) => (
  <PhoneWriting
    draftId="1"
    me={me}
    prompt="A bad name for a boat"
    corner=""
    onAnswer={onAnswer}
    {...change}
  />
);
const write = (value: string) =>
  fireEvent.change(screen.getByLabelText('Your answer'), { target: { value } });

test('a draft goes in when time runs out, but an empty box does not', () => {
  const onAnswer = vi.fn();
  const { rerender } = render(screenWith({ endsAt: Infinity, isUpToDate: true }, onAnswer));
  write('Sinky');
  expect(onAnswer).not.toHaveBeenCalled();
  rerender(screenWith({ endsAt: 0, isUpToDate: true }, onAnswer));
  expect(onAnswer.mock.calls).toEqual([['Sinky']]);
  cleanup();
  sessionStorage.clear();

  render(screenWith({ endsAt: 0, isUpToDate: true }, onAnswer));
  expect(onAnswer).toHaveBeenCalledTimes(1);
});

test('a draft that was cut off when time ran out goes in once we are back', () => {
  const onAnswer = vi.fn();
  const { rerender } = render(screenWith({ endsAt: Infinity, isUpToDate: true }, onAnswer));
  write('Sinky');
  rerender(screenWith({ endsAt: 0, isUpToDate: false }, onAnswer));
  expect(onAnswer).not.toHaveBeenCalled();
  rerender(screenWith({ endsAt: 0, isUpToDate: true }, onAnswer));
  expect(onAnswer.mock.calls).toEqual([['Sinky']]);
});
