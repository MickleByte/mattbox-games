import { type GameId, RULES } from '@mattbox/game';
import type { ReactNode } from 'react';
import { Art } from '../Art';
import { GAME_INFO } from '../games';
import { Prop } from './Prop';
import { TvFrame } from './TvFrame';

const POSTERS: Record<GameId, ReactNode> = {
  bagheads: (
    <>
      {[108, 308].map((x) => (
        <span key={x}>
          <Prop name="bag-calm" x={x} y={96} scale={0.62} />
          <Prop name="tux" x={x} y={101} scale={0.64} />
        </span>
      ))}
      <span className="poster-or">or</span>
    </>
  ),
  sketch: (['doodle-a', 'doodle-b', 'doodle-c'] as const).map((name) => (
    <Art key={name} name={name} className="poster-doodle" />
  )),
};

type Props = {
  code: string;
  corner: { label: string; value: string };
  current: GameId;
  /** The one that the host has tapped, if any. */
  picked: GameId | null;
  onChoose: (game: GameId) => void;
};

/** What the host picks tonight's game from. */
export function TvGames({ code, corner, current, picked, onChoose }: Props) {
  return (
    <TvFrame title="What’s on tonight?" corner={corner} code={code}>
      <ul className="posters">
        {(['bagheads', 'sketch'] as const).map((game) => {
          const { name, line } = GAME_INFO[game];
          const isOn = game === current;
          const label = game === picked ? 'One moment…' : 'Play this one';
          return (
            <li key={game} className={isOn ? 'poster poster-on' : 'poster'}>
              <div className="poster-picture">{POSTERS[game]}</div>
              <h2 id={`poster-${game}`}>{name}</h2>
              <p>{line}</p>
              <button
                type="button"
                aria-describedby={`poster-${game}`}
                onClick={() => onChoose(game)}
              >
                {isOn ? 'On tonight' : label}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="posters-note">
        Both take {RULES.minPlayers} to {RULES.maxPlayers} players. Your room code stays the same.
      </p>
    </TvFrame>
  );
}
