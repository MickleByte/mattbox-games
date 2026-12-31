import type { PublicPlayer } from '@mattbox/game';
import { type ReactNode, useContext, useEffect, useState } from 'react';
import { Art, monsterArt } from '../Art';
import { Fit } from '../Fit';
import { ARROW_SECONDS, DRAW_SECONDS, prefersStill } from '../movement';
import { Drawings } from '../StoredSketch';
import { playerById, points, type ViewOf } from '../show';
import { sounds } from '../sound/sounds';
import { FAVOURITE_BEATS, msUntil, useBeats } from '../useBeats';
import { Board } from './Board';
import { Clock } from './Clock';
import { TvFrame } from './TvFrame';

const cornerFor = ({ number, of }: { number: number; of: number }) => ({
  label: 'Chain',
  value: `${number} of ${of}`,
});

/** One more step of a chain, each time its starter taps. Says nothing about who made what. */
export function TvUnrolling({ view }: { view: ViewOf<'unrolling'> }) {
  const { phase, players, code } = view;
  const { starter, prompt, links, left } = phase;
  const drawings = useContext(Drawings);
  const newest = links.at(-1);
  const isSketch = newest !== undefined && 'sketch' in newest;
  // A sketch goes up once its drawing is here, so that the arrow, the pen and the sound keep time.
  const isReady = newest !== undefined && (!isSketch || drawings[newest.sketch] !== undefined);
  const waiting = newest && !isReady ? 1 : 0;
  const shown = links.slice(0, links.length - waiting);
  useEffect(() => {
    if (!isReady) return;
    // Returned so that the sound stops if the starter taps again.
    if (isSketch && !prefersStill()) return sounds.play('scribble', ARROW_SECONDS + DRAW_SECONDS);
    return sounds.play('pop');
  }, [isReady, isSketch]);
  return (
    <TvFrame
      title={`${playerById(players, starter).name}’s chain`}
      corner={cornerFor(phase)}
      code={code}
    >
      <Board
        prompt={prompt}
        links={shown}
        left={left + waiting}
        ringed={shown.length - 1}
        newest={isReady ? shown.length - 1 : null}
      />
    </TvFrame>
  );
}

/** The whole chain, with a number on everything that its starter may pick. */
export function TvPicking({ view, endsAt }: { view: ViewOf<'picking'>; endsAt: number }) {
  const { phase, players, code } = view;
  const { starter, prompt, links, choices } = phase;
  const { name } = playerById(players, starter);
  const numberOf = (link: number) => choices.indexOf(link) + 1;
  useEffect(() => sounds.play('choose'), []);
  return (
    <TvFrame title={`${name}, which one’s your favourite?`} corner={cornerFor(phase)} code={code}>
      <Board
        prompt={prompt}
        links={links}
        faded={[...links.keys()].filter((link) => !choices.includes(link))}
        pin={(link) =>
          choices.includes(link) ? (
            <span
              className="badge badge-small board-number arrives"
              style={{ animationDelay: `${numberOf(link) * 90}ms` }}
            >
              {numberOf(link)}
            </span>
          ) : (
            <Credit>{name}’s own</Credit>
          )
        }
      />
      <Clock endsAt={endsAt} className="clock-side" />
    </TvFrame>
  );
}

type FavouriteProps = { view: ViewOf<'favourite'>; endsAt: number; onShown: () => void };

/** The same board, now with who made each part, and who got the points. */
export function TvFavourite({ view, endsAt, onShown }: FavouriteProps) {
  const { phase, players, code } = view;
  const { prompt, links, authors, pick } = phase;
  const [lengthMs] = useState(() => msUntil(endsAt));
  const beat = useBeats(FAVOURITE_BEATS, lengthMs);
  const hasPick = pick !== null;
  // With no favourite, there is nothing to build up to.
  const isShown = !hasPick || beat >= FAVOURITE_BEATS.length;
  useEffect(() => {
    if (isShown) onShown();
  }, [isShown, onShown]);
  useEffect(() => {
    // Returned so that the sound stops if the host skips ahead.
    if (!isShown) return sounds.play('drumRoll', ((FAVOURITE_BEATS[0] ?? 0) * lengthMs) / 1000);
    if (hasPick) return sounds.play('reveal');
  }, [isShown, hasPick, lengthMs]);

  const winner = hasPick ? playerById(players, authors[pick] ?? '') : null;
  let title = 'No favourite this time';
  if (winner) title = isShown ? `${winner.name} gets the points!` : 'And the favourite is…';
  return (
    <TvFrame title={title} corner={cornerFor(phase)} code={code}>
      <Board
        prompt={prompt}
        links={links}
        ringed={isShown ? pick : null}
        {...(isShown && {
          pin: (link: number) => (
            <Author player={playerById(players, authors[link] ?? '')} isWinner={link === pick} />
          ),
        })}
      />
      {isShown && winner && (
        <div className="favourite-winner arrives">
          <Art name={monsterArt(winner.monster, 'happy')} />
          <p>+{points(phase.points)}</p>
        </div>
      )}
    </TvFrame>
  );
}

/** Under a space on the board. The box stays the same size, and the words shrink to fit it. */
const Credit = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <Fit max={24} className="board-credit">
    <p className={`arrives ${className}`}>{children}</p>
  </Fit>
);

const Author = ({ player, isWinner }: { player: PublicPlayer; isWinner: boolean }) => (
  <Credit className={isWinner ? 'board-credit-winner' : ''}>
    <Art name={monsterArt(player.monster, isWinner ? 'happy' : 'calm')} />
    {player.name}
  </Credit>
);
