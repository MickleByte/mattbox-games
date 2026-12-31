import type { BoardLink, Drawing } from '@mattbox/game';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { Drawings } from '../StoredSketch';
import { Board, spotsFor } from './Board';

afterEach(cleanup);

const PROMPT = 'A penguin’s first day at the gym';
/** A sketch, a line, a sketch, and so on. */
const linksOf = (count: number): BoardLink[] =>
  Array.from({ length: count }, (_, i) =>
    i % 2 === 0 ? { sketch: `d${i}` } : { line: `Line ${i}` },
  );
/** Every sketch in a chain, already here. */
const ALL: Record<string, Drawing> = { d0: [], d2: [], d4: [] };
const spaces = () => screen.getAllByRole('listitem');

describe.each([3, 4, 5])('a chain of %i steps', (steps) => {
  test.each(Array.from({ length: steps }, (_, i) => i + 1))('with %i shown', (shown) => {
    const links = linksOf(shown);
    render(
      <Drawings value={ALL}>
        <Board prompt={PROMPT} links={links} left={steps - shown} ringed={shown - 1} />
      </Drawings>,
    );
    expect(spaces()).toHaveLength(steps + 1);
    const texts = spaces().map(({ textContent }) => textContent);
    const expected = links.map((link) => ('line' in link ? link.line : ''));
    const empty = Array.from({ length: steps - shown }, () => '?');
    expect(texts).toEqual([PROMPT, ...expected, ...empty]);
    // Only the newest has the ring.
    expect(spaces().map((space) => space.className.includes('board-ringed'))).toEqual(
      spaces().map((_, i) => i === shown),
    );
  });
});

test.each([2, 3, 4, 5, 6])('%i spaces fit on the stage without touching', (count) => {
  const spots = spotsFor(count);
  expect(spots).toHaveLength(count);
  for (const { x, y } of spots) {
    // Between the curtains, and below the sign.
    expect(x).toBeGreaterThanOrEqual(180);
    expect(x + 262).toBeLessThanOrEqual(1100);
    expect(y).toBeGreaterThanOrEqual(150);
    expect(y + 222).toBeLessThanOrEqual(680);
  }
  for (const [i, a] of spots.entries()) {
    for (const b of spots.slice(i + 1)) {
      expect(Math.abs(a.x - b.x) >= 262 + 40 || Math.abs(a.y - b.y) >= 222 + 40).toBe(true);
    }
  }
  // Read like a page: along each row, then down.
  const inOrder = [...spots].sort((a, b) => a.y - b.y || a.x - b.x);
  expect(inOrder).toEqual(spots);
});

test('an arrow leads to everything that is shown, and to nothing else', () => {
  const { container } = render(
    <Drawings value={ALL}>
      <Board prompt={PROMPT} links={linksOf(4)} left={1} />
    </Drawings>,
  );
  const path = [...container.querySelectorAll('.board-arrow')]
    .map((arrow) => arrow.getAttribute('d'))
    .join('');
  // Each arrow is a line and a head.
  expect(path.match(/M/g)).toHaveLength(4 * 2);
});

test('a chain with nothing in it yet is just the prompt', () => {
  render(<Board prompt={PROMPT} links={[]} left={2} ringed={-1} />);
  expect(spaces().map(({ textContent }) => textContent)).toEqual([PROMPT, '?', '?']);
});

test('a sketch is drawn once it gets here', () => {
  const drawing: Drawing = [[1, 1, 'AAAA']];
  render(
    <Drawings value={{ d0: drawing }}>
      <Board prompt={PROMPT} links={linksOf(3)} />
    </Drawings>,
  );
  const [first, ...others] = screen.getAllByRole('img');
  expect(first?.querySelectorAll('path')).toHaveLength(1);
  expect(others).toHaveLength(0);
  expect(spaces().map(({ textContent }) => textContent)).toEqual([
    PROMPT,
    '',
    'Line 1',
    'Loading…',
  ]);
});
