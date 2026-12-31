import type { BoardLink } from '@mattbox/game';
import { type ReactNode, useContext, useEffect, useState } from 'react';
import { Fit } from '../Fit';
import { ARROW_SECONDS, DRAW_SECONDS, prefersStill } from '../movement';
import { Sketch } from '../Sketch';
import { Drawings } from '../StoredSketch';
import { sounds } from '../sound/sounds';

const WIDTH = 262;
const HEIGHT = 222;
const GAP = 48;
const TOPS = [164, 446];
const MIDDLE = 640;

export type Spot = { x: number; y: number };

/** Where each space goes: up to three in a row, except that four look better as two and two. */
export function spotsFor(count: number): Spot[] {
  const perRow = count === 4 ? 2 : 3;
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, count - row * perRow);
    const left = MIDDLE - (inRow * (WIDTH + GAP) - GAP) / 2;
    return { x: left + (i % perRow) * (WIDTH + GAP), y: TOPS[row] ?? 0 };
  });
}

/** Drawn by hand, in keeping with the rest. */
function arrowTo(from: Spot, to: Spot): string {
  if (from.y === to.y) {
    const [x, y] = [to.x - 38, to.y + HEIGHT / 2];
    return `M${x} ${y + 2}C${x + 8} ${y - 3} ${x + 16} ${y + 4} ${x + 25} ${y}M${x + 14} ${y - 11}C${x + 18} ${y - 6} ${x + 22} ${y - 3} ${x + 26} ${y}C${x + 21} ${y + 4} ${x + 17} ${y + 8} ${x + 13} ${y + 12}`;
  }
  // Down from the end of one row, and back along to the start of the next.
  const [a, b, y] = [from.x + WIDTH / 2, to.x + WIDTH / 2, from.y + HEIGHT];
  const third = (a - b) / 3;
  return `M${a} ${y + 2}C${a + 3} ${y + 26} ${a + 1} ${y + 36} ${a - 15} ${y + 38}C${a - third} ${y + 43} ${b + third} ${y + 33} ${b + 17} ${y + 38}C${b + 1} ${y + 39} ${b - 1} ${y + 42} ${b} ${y + 50}M${b - 11} ${y + 40}C${b - 7} ${y + 45} ${b - 4} ${y + 48} ${b} ${y + 52}C${b + 4} ${y + 47} ${b + 8} ${y + 44} ${b + 12} ${y + 39}`;
}

type Props = {
  prompt: string;
  links: BoardLink[];
  /** How many spaces to leave for links that are still to come. */
  left?: number;
  /** The link to put a gold ring round. */
  ringed?: number | null;
  /** The link that has only just been added. */
  newest?: number | null;
  /** The links that stand back, along with the prompt. */
  faded?: number[] | null;
  /** Something to pin on each link. */
  pin?: (index: number) => ReactNode;
};

/**
 * A whole chain in order: the prompt, then what each player made of it. A sketch only goes up once
 * its drawing is here, however late, so that its arrow, its lines and its sound keep time.
 */
export function Board(props: Props) {
  const { prompt, links, left = 0, ringed = null, newest = null, faded = null, pin } = props;
  const drawings = useContext(Drawings);
  const isHere = (link: BoardLink) => !('sketch' in link) || drawings[link.sketch] !== undefined;
  const [moves] = useState(() => !prefersStill());
  /** The links that were up already when this scene began. */
  const [old] = useState(() => links.map((link, i) => i !== newest && isHere(link)));
  const arrives = (i: number) => !old[i] && moves;
  const spots = spotsFor(1 + links.length + left);
  const [start, ...rest] = spots;
  const at = ({ x, y }: Spot) => ({ left: x, top: y });
  if (!start) return null;
  return (
    <>
      <svg className="tv-layer" viewBox="0 0 1280 720" aria-hidden="true">
        {links.map(
          (link, i) =>
            isHere(link) && (
              <path
                key={i}
                className={`board-arrow ${arrives(i) ? 'draws' : ''}`}
                d={arrowTo(spots[i] ?? start, spots[i + 1] ?? start)}
                {...(arrives(i) && {
                  pathLength: 1,
                  style: { animationDuration: `${ARROW_SECONDS}s` },
                })}
              />
            ),
        )}
      </svg>
      <ol className="board" aria-label="The chain so far">
        <li className={`board-space board-start ${faded ? 'board-faded' : ''}`} style={at(start)}>
          <Words size={31}>{prompt}</Words>
        </li>
        {rest.map((spot, i) => {
          const link = links[i];
          const key = `${spot.x} ${spot.y}`;
          if (!link || !isHere(link)) {
            return (
              <li key={key} className="board-space board-empty" style={at(spot)}>
                {link ? (
                  <span className="board-loading">Loading…</span>
                ) : (
                  <span aria-hidden="true">?</span>
                )}
              </li>
            );
          }
          const classes = [
            'board-space',
            ringed === i ? 'board-ringed' : '',
            arrives(i) ? 'arrives' : '',
            faded?.includes(i) ? 'board-faded' : '',
          ];
          return (
            <li
              key={key}
              className={classes.join(' ')}
              style={{
                ...at(spot),
                ...(arrives(i) && { animationDelay: `${ARROW_SECONDS * 0.75}s` }),
              }}
            >
              {!old[i] && <ArrivalSound isDrawn={'sketch' in link && moves} />}
              {'sketch' in link ? (
                <Sketch
                  drawing={drawings[link.sketch] ?? []}
                  label={`Sketch, step ${i + 1}`}
                  draws={arrives(i)}
                />
              ) : (
                <Words size={33}>{link.line}</Words>
              )}
            </li>
          );
        })}
      </ol>
      {/* Outside the spaces, so that fading one does not fade what is pinned to it. */}
      <p className="board-tag board-tag-top" style={at(start)}>
        <span>It started as</span>
      </p>
      {pin &&
        links.map((_, i) => {
          const spot = spots[i + 1] ?? start;
          return (
            <div key={`${spot.x} ${spot.y}`} className="board-pin" style={at(spot)}>
              {pin(i)}
            </div>
          );
        })}
    </>
  );
}

function ArrivalSound({ isDrawn }: { isDrawn: boolean }) {
  useEffect(() => {
    // Returned so that the sound stops if the starter taps again.
    if (isDrawn) return sounds.play('scribble', ARROW_SECONDS + DRAW_SECONDS);
    return sounds.play('pop');
  }, [isDrawn]);
  return null;
}

const Words = ({ size, children }: { size: number; children: string }) => (
  <Fit max={size} min={20} className="board-words">
    <span>{children}</span>
  </Fit>
);
