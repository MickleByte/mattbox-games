import { monsterArt } from '../Art';
import { stillIn, type ViewOf } from '../show';
import { useSoundOnRise } from '../sound/useSound';
import { Cast } from './Cast';
import { Clock } from './Clock';
import { TvFrame } from './TvFrame';

type Props = { view: ViewOf<'sketching'> | ViewOf<'captioning'>; endsAt: number };

/** Everyone sketches, or says what they see, at once. */
export function TvMaking({ view, endsAt }: Props) {
  const { phase, code } = view;
  const { finished, turn, of } = phase;
  const players = stillIn(view.players);
  useSoundOnRise('vote', finished.length);
  return (
    <TvFrame
      title={phase.name === 'sketching' ? 'Draw what your phone says' : 'Say what you see'}
      corner={{ label: 'Step', value: `${turn} of ${of}` }}
      code={code}
    >
      <img className="spotlight spotlight-middle" src="/art/spotlight.svg" alt="" />
      <Clock endsAt={endsAt} className="clock-huge" />
      <p className="writing-note">
        <strong>
          {turn < of ? 'Then it gets passed on. No peeking!' : 'Last step. Then we find out…'}
        </strong>
        Finished: {finished.length} of {players.length}
      </p>
      <Cast
        players={players}
        art={({ id, monster }) => monsterArt(monster, finished.includes(id) ? 'happy' : 'calm')}
        tag={({ id }) => (finished.includes(id) ? 'Done' : null)}
      />
    </TvFrame>
  );
}
