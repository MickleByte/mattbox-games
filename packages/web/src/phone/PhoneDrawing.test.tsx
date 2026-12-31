import { type Drawing, makeStroke, pointsOf } from '@mattbox/game';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { INKS } from '../Sketch';
import { PhoneDrawing } from './PhoneDrawing';

beforeEach(() => {
  // As a pad 500 pixels across would be, which makes a pixel two units of the grid.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(10, 100, 500, 500),
  );
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

const me = { id: 'jo', name: 'Jo', monster: 0, connected: true, gone: false };
const onDraw = vi.fn<(drawing: Drawing) => void>();
beforeEach(() => onDraw.mockReset());
const screenWith = ({ endsAt = Infinity, isUpToDate = true, draftId = 'a' } = {}) => (
  <PhoneDrawing
    draftId={draftId}
    me={me}
    prompt="A cat on a bike"
    onDraw={onDraw}
    {...{ endsAt, isUpToDate }}
  />
);

const pad = () => screen.getByRole('img', { name: 'Your drawing' });
const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const inks = () => [...pad().querySelectorAll('path')].map((path) => path.getAttribute('stroke'));
function dot(x = 260, y = 350) {
  fireEvent.pointerDown(pad(), { pointerId: 1, button: 0, clientX: x, clientY: y });
  fireEvent.pointerUp(pad(), { pointerId: 1, clientX: x, clientY: y });
}

test('sends what was drawn, where it was drawn', () => {
  render(screenWith());
  const send = screen.getByRole<HTMLButtonElement>('button', { name: 'Send it' });
  expect(send.disabled).toBe(true);
  dot(260, 350);
  fireEvent.click(send);
  expect(onDraw).toHaveBeenCalledTimes(1);
  const [drawing] = onDraw.mock.calls[0] as [Drawing];
  expect(drawing.map(pointsOf)).toEqual([[[500, 500]]]);
});

test('every colour, the rubber and undo', () => {
  render(screenWith());
  for (const name of ['black', 'red', 'orange', 'yellow', 'green', 'blue']) {
    tap(name);
    dot();
  }
  tap('Rubber');
  dot();
  // Picking a colour puts the rubber down.
  tap('red');
  dot();
  const { black, red, orange, yellow, green, blue, paper } = INKS;
  const all = [black, red, orange, yellow, green, blue, paper, red];
  expect(inks()).toEqual(all);
  tap('Undo');
  expect(inks()).toEqual(all.slice(0, -1));
});

test('three widths', () => {
  render(screenWith());
  for (const name of ['Thin pen', 'Medium pen', 'Thick pen']) {
    tap(name);
    dot();
  }
  const widths = [...pad().querySelectorAll('path')].map((path) =>
    Number(path.getAttribute('stroke-width')),
  );
  expect(new Set(widths).size).toBe(3);
  expect(widths).toEqual([...widths].sort((a, b) => a - b));
});

test('a sheet with nothing but rubbing out cannot be sent', () => {
  render(screenWith());
  tap('Rubber');
  dot();
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Send it' }).disabled).toBe(true);
});

test('a refresh brings the drawing back, but only for the same turn', () => {
  render(screenWith());
  dot();
  tap('blue');
  dot();
  cleanup();
  render(screenWith());
  expect(inks()).toEqual([INKS.black, INKS.blue]);
  cleanup();
  render(screenWith({ draftId: 'b' }));
  expect(inks()).toEqual([]);
});

test('a saved drawing that makes no sense is left out', () => {
  sessionStorage.setItem('mattbox-drawing', '{"id":"a","drawing":[["nonsense"]]}');
  render(screenWith());
  expect(inks()).toEqual([]);
});

test('what is there when time runs out goes in, even half a line', () => {
  const { rerender } = render(screenWith());
  dot();
  fireEvent.pointerDown(pad(), { pointerId: 1, button: 0, clientX: 20, clientY: 110 });
  rerender(screenWith({ endsAt: 0 }));
  expect(onDraw).toHaveBeenCalledTimes(1);
  expect(onDraw.mock.calls[0]?.[0]).toHaveLength(2);
});

test('a line that the browser cuts short ends where it was', () => {
  render(screenWith());
  fireEvent.pointerDown(pad(), { pointerId: 1, button: 0, clientX: 260, clientY: 350 });
  // It says 0, 0, which is not where the finger was.
  fireEvent.pointerCancel(pad(), { pointerId: 1 });
  fireEvent.click(screen.getByRole('button', { name: 'Send it' }));
  const [drawing] = onDraw.mock.calls[0] as [Drawing];
  expect(drawing.map(pointsOf)).toEqual([[[500, 500]]]);
});

test('a clean sheet does not go in', () => {
  render(screenWith({ endsAt: 0 }));
  expect(onDraw).not.toHaveBeenCalled();
});

test('a drawing that was cut off when time ran out goes in once we are back', () => {
  const { rerender } = render(screenWith());
  dot();
  rerender(screenWith({ endsAt: 0, isUpToDate: false }));
  expect(onDraw).not.toHaveBeenCalled();
  rerender(screenWith({ endsAt: 0 }));
  expect(onDraw).toHaveBeenCalledTimes(1);
});

test('says when the drawing is full', () => {
  // As many short lines as will fit, give or take one.
  const drawing: Drawing = [];
  while (JSON.stringify(drawing).length < 24 * 1024 - 100) drawing.push(makeStroke(0, 0, [[1, 1]]));
  sessionStorage.setItem('mattbox-drawing', JSON.stringify({ id: 'a', drawing }));
  render(screenWith());
  expect(screen.getByRole('status').textContent).toContain('all the ink');
  dot();
  expect(inks()).toHaveLength(drawing.length);
});

test('touching the pad does not move the page', () => {
  render(screenWith());
  // `fireEvent` returns false when something has prevented the default.
  expect(fireEvent.touchStart(pad())).toBe(false);
});
