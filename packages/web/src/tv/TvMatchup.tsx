import type { RevealedAnswer } from '@mattbox/game';
import { useEffect, useState } from 'react';
import { monsterArt } from '../Art';
import { playerById, points, type ViewOf } from '../show';
import { sounds } from '../sound/sounds';
import { useSoundOnRise } from '../sound/useSound';
import { msUntil, REVEAL_BEATS, useBeats } from '../useBeats';
import { AnswerCard, playersById } from './AnswerCard';
import { Clock } from './Clock';
import { Prop } from './Prop';
import { TvFrame } from './TvFrame';

const LEFT = 380;
const RIGHT = 900;

const cornerFor = ({ round, number, of }: { round: number; number: number; of: number }) => ({
  label: `Round ${round}`,
  value: `${number} of ${of}`,
});

function Spotlights() {
  return (
    <>
      <img className="spotlight spotlight-left" src="/art/spotlight.svg" alt="" />
      <img className="spotlight spotlight-right" src="/art/spotlight.svg" alt="" />
    </>
  );
}

/** Two people with bags on. Identical in every way, so nothing hints at who wrote what. */
function Bagged({ x }: { x: number }) {
  return (
    <div>
      <Prop name="tux" x={x} y={470} />
      <Prop name="bag-calm" x={x} y={440} scale={0.95} className="fidgets" />
      <span className="mic" style={{ left: x - 15 }} />
    </div>
  );
}

export function TvVoting({ view, endsAt }: { view: ViewOf<'voting'>; endsAt: number }) {
  const { phase, code } = view;
  useSoundOnRise('vote', phase.votes?.in ?? 0);
  return (
    <TvFrame title={phase.prompt} corner={cornerFor(phase)} code={code}>
      <Spotlights />
      <Bagged x={LEFT} />
      <Bagged x={RIGHT} />
      <div className="answer-cards">
        <AnswerCard label="A" text={phase.answers[0]} delay={200} />
        <AnswerCard label="B" text={phase.answers[1]} delay={900} />
      </div>
      <div className="centre centre-vote">
        <Clock endsAt={endsAt} />
        {phase.votes && (
          <p>
            {phase.votes.in} of {phase.votes.needed} votes in
          </p>
        )}
      </div>
      <p className="pill pill-vote">Vote on your phone</p>
    </TvFrame>
  );
}

type RevealProps = { view: ViewOf<'reveal'>; endsAt: number; onShown: () => void };

export function TvReveal({ view, endsAt, onShown }: RevealProps) {
  const { phase, players, code } = view;
  const [a, b] = phase.answers;
  const best = Math.max(a.points, b.points);
  const [lengthMs] = useState(() => msUntil(endsAt));
  const beat = useBeats(REVEAL_BEATS, lengthMs);
  const showsVotes = beat >= 1;
  const showsAuthors = beat >= REVEAL_BEATS.length;
  const isSweep = a.sweep || b.sweep;
  useEffect(() => {
    if (showsAuthors) onShown();
  }, [showsAuthors, onShown]);
  useEffect(() => {
    // Returned so that the sound stops if the host skips ahead.
    if (showsAuthors) return sounds.play(isSweep ? 'sweep' : 'reveal');
    return sounds.play('drumRoll', ((REVEAL_BEATS.at(-1) ?? 0) * lengthMs) / 1000);
  }, [showsAuthors, isSweep, lengthMs]);

  const isContest = a.text !== null && b.text !== null;
  const wins = (answer: RevealedAnswer) => answer.points > 0 && answer.points === best;
  const sides = [
    { ...a, x: LEFT },
    { ...b, x: RIGHT },
  ];
  return (
    <TvFrame title={phase.prompt} corner={cornerFor(phase)} code={code}>
      <Spotlights />
      {sides.map((side) => {
        if (!showsAuthors) return <Bagged key={side.author} x={side.x} />;
        const player = playerById(players, side.author);
        const mood = wins(side) ? 'happy' : 'sad';
        return (
          <div key={side.author}>
            <Prop
              name={monsterArt(player.monster, mood)}
              x={side.x}
              y={wins(side) ? 488 : 470}
              scale={0.95}
              className="pops-up"
            />
            <Prop name={wins(side) ? 'tux-cheer' : 'tux'} x={side.x} y={wins(side) ? 490 : 476} />
            <Prop
              name="bag-flat"
              x={side.x + 172}
              y={600}
              scale={0.5}
              turn={-100}
              className="flung"
            />
            <p
              data-testid="points"
              className={`pill pill-points arrives ${wins(side) ? '' : 'pill-white'}`}
              style={{ left: side.x - 220 }}
            >
              {player.name} +{points(side.points)}
            </p>
          </div>
        );
      })}
      <div className="answer-cards">
        <AnswerCard
          label="A"
          text={a.text}
          voters={showsVotes ? playersById(players, a.voters) : []}
        />
        <AnswerCard
          label="B"
          text={b.text}
          voters={showsVotes ? playersById(players, b.voters) : []}
        />
      </div>
      <div className="centre centre-result">
        {!showsVotes && <p>{isContest ? 'The votes are in…' : 'Well, well…'}</p>}
        {showsVotes && !isContest && <p>Wins by turning up</p>}
        {showsVotes && isContest && (
          <>
            <p className="tally arrives">
              {a.voters.length}–{b.voters.length}
            </p>
            <p>{isSweep ? 'Clean sweep!' : 'votes'}</p>
          </>
        )}
      </div>
    </TvFrame>
  );
}
