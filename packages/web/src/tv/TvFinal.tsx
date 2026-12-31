import { type ReactNode, useEffect, useState } from 'react';
import { Art, monsterArt } from '../Art';
import { Fit } from '../Fit';
import { playerById, points, type ViewOf } from '../show';
import { sounds } from '../sound/sounds';
import { useSoundOnRise } from '../sound/useSound';
import { FINAL_REVEAL_BEATS, msUntil, useBeats } from '../useBeats';
import { Clock } from './Clock';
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
  useSoundOnRise('vote', phase.votes.in);
  return (
    <TvFrame title={phase.prompt} corner={CORNER} code={code}>
      <Grid count={phase.answers.length}>
        {phase.answers.map((text, i) => (
          <li key={i} className="drops-in" style={{ animationDelay: `${i * 150}ms` }}>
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
        <Clock endsAt={endsAt} />
        <span>
          {phase.votes.in} of {phase.votes.needed} votes in
        </span>
      </div>
    </TvFrame>
  );
}

type RevealProps = { view: ViewOf<'final-reveal'>; endsAt: number; onShown: () => void };

export function TvFinalReveal({ view, endsAt, onShown }: RevealProps) {
  const { phase, players, code } = view;
  const [lengthMs] = useState(() => msUntil(endsAt));
  const beat = useBeats(FINAL_REVEAL_BEATS, lengthMs);
  const showsAuthors = beat >= 1;
  const showsPoints = beat >= FINAL_REVEAL_BEATS.length;
  useEffect(() => {
    if (showsPoints) onShown();
  }, [showsPoints, onShown]);
  useEffect(() => {
    // Returned so that the sound stops if the host skips ahead.
    if (showsPoints) return sounds.play('sweep');
    return sounds.play('drumRoll', ((FINAL_REVEAL_BEATS.at(-1) ?? 0) * lengthMs) / 1000);
  }, [showsPoints, lengthMs]);

  const best = Math.max(1, ...phase.answers.map((answer) => answer.points));
  return (
    <TvFrame title={phase.prompt} corner={CORNER} code={code}>
      <Grid count={phase.answers.length}>
        {phase.answers.map((answer) => {
          const player = playerById(players, answer.author);
          const isBest = showsPoints && answer.points === best;
          const art = monsterArt(player.monster, isBest ? 'happy' : 'calm');
          return (
            <li key={answer.author}>
              <Art
                key={showsAuthors ? 'monster' : 'bag'}
                name={showsAuthors ? art : 'bag-calm'}
                className={showsAuthors ? 'pops-up' : ''}
              />
              <div className={`final-card ${isBest ? 'final-card-best' : ''}`}>
                <Fit max={26} min={16} className="answer-text">
                  <span>{answer.text}</span>
                </Fit>
              </div>
              <p className={`final-points ${isBest ? 'final-points-best' : ''}`}>
                {showsAuthors && player.name}
                {showsPoints && ` +${points(answer.points)}`}
              </p>
            </li>
          );
        })}
      </Grid>
      <div className="final-footer final-footer-centre">
        {phase.answers.length === 0 && 'Nobody wrote a thing. Shameful.'}
        {phase.answers.length > 0 && (showsPoints ? 'Adding up the scores…' : 'The votes are in…')}
      </div>
    </TvFrame>
  );
}
