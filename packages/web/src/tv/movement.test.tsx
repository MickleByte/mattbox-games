import {
  type BoardLink,
  type Drawing,
  PAPER,
  type PhaseView,
  type PublicPlayer,
  type RoomView,
} from '@mattbox/game';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ARROW_SECONDS, DRAW_SECONDS } from '../movement';
import { INKS } from '../Sketch';
import { Drawings } from '../StoredSketch';
import { sounds } from '../sound/sounds';
import { Board } from './Board';
import { TvShow } from './TvShow';

const setStill = (matches: boolean) => vi.stubGlobal('matchMedia', () => ({ matches }));
beforeEach(() => setStill(false));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** A long line and then a short one. */
const DRAWING: Drawing = [
  [0, 1, 'AAAABBBBCCCC'],
  [1, 1, 'DDDD'],
];
const SKETCH: BoardLink = { sketch: 'd0' };
const LINE: BoardLink = { line: 'Angry waiter' };

describe('the newest part of a chain', () => {
  const board = (links: BoardLink[], newest: number | null) =>
    render(
      <Drawings value={{ d0: DRAWING }}>
        <Board prompt="A penguin" links={links} {...{ newest }} />
      </Drawings>,
    ).container;
  const drawing = (within: Element) => [
    ...within.querySelectorAll<SVGPathElement>('.sketch g path'),
  ];
  /** The lines that uncover it. */
  const pen = (within: Element) => [
    ...within.querySelectorAll<SVGPathElement>('.sketch mask .draws'),
  ];

  test('draws itself one line after another, once the arrow is there', () => {
    const container = board([SKETCH], 0);
    expect(container.querySelectorAll('.board-arrow.draws')).toHaveLength(1);
    const [long, short] = pen(container).map(({ style }) => ({
      from: Number.parseFloat(style.animationDelay),
      seconds: Number.parseFloat(style.animationDuration),
    }));
    if (!long || !short) throw new Error('Missing lines');
    expect(long.from).toBeCloseTo(ARROW_SECONDS);
    expect(long.seconds).toBeGreaterThan(short.seconds);
    expect(short.from).toBeCloseTo(long.from + long.seconds);
    expect(short.from + short.seconds).toBeCloseTo(ARROW_SECONDS + DRAW_SECONDS);
    expect(ARROW_SECONDS + DRAW_SECONDS).toBeCloseTo(2);
  });

  test('never shows what was rubbed out', () => {
    // Something is written, rubbed out and drawn over.
    const drawing: Drawing = [
      [0, 1, 'AAAABBBB'],
      [PAPER, 2, 'AAAABBBB'],
      [1, 1, 'CCCCDDDD'],
    ];
    const { container } = render(
      <Drawings value={{ d0: drawing }}>
        <Board prompt="A penguin" links={[SKETCH]} newest={0} />
      </Drawings>,
    );
    const sketch = container.querySelector('.sketch');
    const finished = [...(sketch?.querySelectorAll('g path') ?? [])];
    // All of it is there from the start, rubbed out parts and all. Only the pen moves.
    expect(finished.map((path) => path.getAttribute('stroke'))).toEqual([
      INKS.black,
      INKS.paper,
      INKS.red,
    ]);
    expect(finished.filter((path) => path.matches('.draws'))).toEqual([]);
    expect(sketch?.querySelector('g')?.getAttribute('mask')).toBe(
      `url(#${sketch?.querySelector('mask')?.id})`,
    );
    expect(sketch ? pen(sketch) : []).toHaveLength(2);
    // It covers the whole sheet. Left out, the corner is not at 0, and two edges are cut off.
    const mask = sketch?.querySelector('mask');
    const area = ['x', 'y', 'width', 'height'].map((name) => mask?.getAttribute(name)).join(' ');
    expect(area).toBe(sketch?.getAttribute('viewBox'));
  });

  test('is the only part that moves', () => {
    const container = board([SKETCH, LINE], 1);
    expect(container.querySelectorAll('.board-arrow')).toHaveLength(2);
    expect(container.querySelectorAll('.draws')).toHaveLength(1);
    expect(drawing(container)).toHaveLength(2);
    expect(container.querySelector('.arrives')?.textContent).toBe('Angry waiter');
  });

  test('is there at once for someone who wants less movement', () => {
    setStill(true);
    const container = board([SKETCH], 0);
    expect(drawing(container)).toHaveLength(2);
    expect(container.querySelectorAll('.draws, .arrives')).toHaveLength(0);
    for (const path of container.querySelectorAll('path')) {
      expect(path.getAttribute('style')).toBeNull();
    }
  });
});

describe('sound', () => {
  const players: PublicPlayer[] = ['Jo', 'Dan', 'Priya'].map((name, monster) => ({
    id: name,
    name,
    monster,
    connected: true,
    gone: false,
  }));
  const clock = { remainingMs: 1000, movesOnInMs: 3000 };
  const chain = { number: 1, of: 3, starter: 'Jo', prompt: 'A penguin', left: 0 };
  const turn = { ...clock, turn: 1, of: 3, yours: null };

  type Sent = Record<string, Drawing>;
  function hear(phase: PhaseView, drawings: Sent = { d0: DRAWING }) {
    const play = vi.spyOn(sounds, 'play');
    const music = vi.spyOn(sounds, 'music');
    const view: RoomView = {
      code: 'KVTR',
      game: 'sketch',
      you: { role: 'host' },
      step: 3,
      hostConnected: true,
      players,
      phase,
    };
    const endsAt = performance.now() + 60_000;
    const show = (sent: Sent) => (
      <Drawings value={sent}>
        <TvShow {...{ view, endsAt }} isUpToDate send={() => {}} />
      </Drawings>
    );
    const { rerender, container } = render(show(drawings));
    return {
      effects: () => play.mock.calls.map(([name]) => name),
      tune: () => music.mock.lastCall?.[0],
      update: (sent: Sent) => rerender(show(sent)),
      container,
    };
  }

  test.each<[string, PhaseView, string[], string | null]>([
    ['sketching', { name: 'sketching', ...turn }, [], 'sketching'],
    ['writing', { name: 'captioning', ...turn }, [], 'sketching'],
    [
      'a sketch going up',
      { name: 'unrolling', ...clock, ...chain, links: [SKETCH] },
      ['scribble'],
      'gallery',
    ],
    [
      'a line going up',
      { name: 'unrolling', ...clock, ...chain, links: [SKETCH, LINE] },
      ['pop'],
      'gallery',
    ],
    [
      'the choice',
      { name: 'picking', ...clock, ...chain, links: [SKETCH, LINE], choices: [1] },
      ['choose'],
      'gallery',
    ],
    [
      'the wait for the favourite',
      {
        name: 'favourite',
        ...clock,
        ...chain,
        links: [SKETCH, LINE],
        authors: ['Jo', 'Dan'],
        pick: 1,
        points: 1000,
      },
      ['drumRoll'],
      null,
    ],
  ])('%s', (_, phase, effects, tune) => {
    const heard = hear(phase);
    expect(heard.effects()).toEqual(effects);
    expect(heard.tune()).toBe(tune);
  });

  test('a sketch that does not move is not scribbled', () => {
    setStill(true);
    const { effects } = hear({ name: 'unrolling', ...clock, ...chain, links: [SKETCH] });
    expect(effects()).toEqual(['pop']);
  });

  test('a sketch waits for its drawing, and then moves and sounds together', () => {
    const links = [SKETCH, LINE, { sketch: 'd2' }];
    const phase = { name: 'unrolling', ...clock, ...chain, links, left: 1 } as const;
    const { effects, update, container } = hear({ ...phase, links }, { d0: DRAWING });
    const spaces = () => [...container.querySelectorAll('.board-space')];
    expect(effects()).toEqual([]);
    expect(container.querySelectorAll('.draws, .arrives')).toHaveLength(0);
    expect(spaces().map(({ textContent }) => textContent)).toEqual([
      'A penguin',
      '',
      'Angry waiter',
      'Loading…',
      '?',
    ]);

    update({ d0: DRAWING, d2: DRAWING });
    expect(effects()).toEqual(['scribble']);
    expect(container.querySelectorAll('.board-arrow.draws')).toHaveLength(1);
    expect(spaces()[3]?.querySelectorAll('.sketch .draws')).toHaveLength(DRAWING.length);
    expect(spaces()[4]?.textContent).toBe('?');
  });

  test.each<[string, PhaseView, string[]]>([
    [
      'the next step',
      { name: 'unrolling', ...clock, ...chain, links: [SKETCH, LINE] },
      ['pop', 'scribble'],
    ],
    [
      'the choice',
      { name: 'picking', ...clock, ...chain, links: [SKETCH, LINE], choices: [1] },
      ['choose', 'scribble'],
    ],
  ])('a sketch that is late for its step still has its moment in %s', (_, phase, expected) => {
    const { effects, update, container } = hear(phase, {});
    expect(container.querySelectorAll('.board-arrow')).toHaveLength(1);
    expect(container.textContent).toContain('Loading…');
    update({ d0: DRAWING });
    expect(effects()).toEqual(expected);
    const [first] = container.querySelectorAll('.board-arrow');
    expect(first?.matches('.draws')).toBe(true);
    expect(container.querySelectorAll('.sketch .draws')).toHaveLength(DRAWING.length);
  });

  test('a chain with nothing in it yet opens quietly', () => {
    const { effects } = hear({ name: 'unrolling', ...clock, ...chain, links: [], left: 2 });
    expect(effects()).toEqual([]);
  });
});
