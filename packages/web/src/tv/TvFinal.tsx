import type { ReactNode } from 'react';
import { Art, monsterArt } from '../Art';
import { Fit } from '../Fit';
import { playerById, points, type ViewOf } from '../show';
import { useCountdown } from '../useCountdown';
import { TvFrame } from './TvFrame';

const CORNER = { label: 'Final', value: '×3' };

/** Up to four across, in two rows. */
function Grid({ count, children }: { count: number; children: ReactNode }) {
  const isOneRow = count <= 3;
  const columns = isOneRow ? Math.max(1, count) : Math.ceil(count / 2);
  return (
    <ul
      className={`final-grid ${isOneRow ? 'final-grid-roomy' : ''}`}
      style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}
    >
      {children}
    </ul>
  );
}

export function TvFinalVoting({ view, endsAt }: { view: ViewOf<'final-voting'>; endsAt: number }) {
  const { phase, code } = view;
  const seconds = useCountdown(endsAt);
  return (
    <TvFrame title={phase.prompt} corner={CORNER} code={code}>
      <Grid count={phase.answers.length}>
        {phase.answers.map((text, i) => (
          <li key={i}>
            <Art name="bag-calm" />
            <div className="final-card">
              <span className="badge badge-small">{i + 1}</span>
              <Fit max={30} min={18} className="answer-text">
                <span>{text}</span>
              </Fit>
            </div>
          </li>
        ))}
      </Grid>
      <div className="final-footer">
        <span>Pick your favourite</span>
        <span className="clock" role="timer">
          {seconds}
        </span>
        <span>
          {phase.votes.in} of {phase.votes.needed} votes in
        </span>
      </div>
    </TvFrame>
  );
}

export function TvFinalReveal({ view }: { view: ViewOf<'final-reveal'> }) {
  const { phase, players, code } = view;
  const best = Math.max(1, ...phase.answers.map((answer) => answer.points));
  return (
    <TvFrame title={phase.prompt} corner={CORNER} code={code}>
      <Grid count={phase.answers.length}>
        {phase.answers.map((answer) => {
          const player = playerById(players, answer.author);
          const isBest = answer.points === best;
          return (
            <li key={answer.author}>
              <Art name={monsterArt(player.monster, isBest ? 'happy' : 'calm')} />
              <div className={`final-card ${isBest ? 'final-card-best' : ''}`}>
                <Fit max={26} min={16} className="answer-text">
                  <span>{answer.text}</span>
                </Fit>
              </div>
              <p className={`final-points ${isBest ? 'final-points-best' : ''}`}>
                {player.name} +{points(answer.points)}
              </p>
            </li>
          );
        })}
      </Grid>
      <div className="final-footer final-footer-centre">
        {phase.answers.length === 0 ? 'Nobody wrote a thing. Shameful.' : 'Adding up the scores…'}
      </div>
    </TvFrame>
  );
}
