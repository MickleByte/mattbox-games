import { RULES } from '@mattbox/game';
import { useEffect } from 'react';
import { Art, monsterArt } from '../Art';
import { Fit } from '../Fit';
import { playerById, points, type ViewOf } from '../show';
import { sounds } from '../sound/sounds';
import { TvFrame } from './TvFrame';

/** One per monster, matching its drawing. */
const COLOURS = [
  '#ff6fa8',
  '#ff7a2e',
  '#ffce3a',
  '#8b5cf0',
  '#58c96b',
  '#5bb8ff',
  '#f0443e',
  '#d9c79c',
];

export function TvScoreboard({ view }: { view: ViewOf<'scoreboard'> }) {
  const { phase, players, code } = view;
  useEffect(() => sounds.play('scores'), []);
  const best = Math.max(1, ...phase.standings.map(({ score }) => score));
  const isLastRound = phase.round === RULES.normalRounds;
  return (
    <TvFrame
      title={`Scores after round ${phase.round}`}
      corner={{ label: 'Round', value: `${phase.round} of ${RULES.normalRounds}` }}
      code={code}
    >
      <ol className="scores" data-testid="scores">
        {phase.standings.map(({ id, score, rank }) => {
          const { name, monster } = playerById(players, id);
          return (
            <li key={id}>
              <span className="score-rank">{rank}</span>
              <Art name={monsterArt(monster, rank <= 3 ? 'happy' : 'calm')} />
              <Fit max={34} min={18} className="score-name">
                {name}
              </Fit>
              <span className="score-track">
                <span
                  className="score-bar"
                  style={{ width: `${(score / best) * 100}%`, background: COLOURS[monster] }}
                />
              </span>
              <span className="score-points">{points(score)}</span>
            </li>
          );
        })}
      </ol>
      <p className="scores-next">
        {isLastRound ? 'Next, the final. It’s worth triple' : 'Round 2 is worth double'}
      </p>
    </TvFrame>
  );
}
