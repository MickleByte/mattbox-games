import { RULES } from '@mattbox/game';
import { monsterArt } from '../Art';
import { stillIn, type ViewOf } from '../show';
import { useCountdown } from '../useCountdown';
import { Cast } from './Cast';
import { TvFrame } from './TvFrame';

type Props = { view: ViewOf<'answering'> | ViewOf<'final-answering'>; endsAt: number };

export function TvWriting({ view, endsAt }: Props) {
  const { phase, code } = view;
  const players = stillIn(view.players);
  const isFinal = phase.name === 'final-answering';
  const seconds = useCountdown(endsAt);
  return (
    <TvFrame
      title={isFinal ? phase.prompt : 'Write your answers'}
      corner={
        isFinal
          ? { label: 'Final', value: '×3' }
          : { label: 'Round', value: `${phase.round} of ${RULES.normalRounds}` }
      }
      code={code}
    >
      <img className="spotlight spotlight-middle" src="/art/spotlight.svg" alt="" />
      <p className="clock clock-huge" role="timer">
        {seconds}
      </p>
      <p className="writing-note">
        <strong>
          {isFinal ? 'One prompt for everyone. Triple points!' : 'Two prompts each, on your phone'}
        </strong>
        Bag on means you’re done: {phase.finished.length} of {players.length}
      </p>
      <Cast
        players={players}
        art={({ id, monster }) =>
          phase.finished.includes(id) ? 'bag-calm' : monsterArt(monster, 'calm')
        }
      />
    </TvFrame>
  );
}
