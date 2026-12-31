import type { PublicPlayer } from '@mattbox/game';
import { Fit } from '../Fit';
import { StoredSketch } from '../StoredSketch';
import type { ViewOf } from '../show';
import { useCountdown } from '../useCountdown';
import { PhoneFrame } from './PhoneFrame';

type Props = {
  me: PublicPlayer;
  view: ViewOf<'picking'>;
  endsAt: number;
  onPick: (choice: number) => void;
};

/** Everything that other people added, in order, with the same numbers as on the TV. */
export function PhonePicking({ me, view, endsAt, onPick }: Props) {
  const { prompt, links, choices } = view.phase;
  const seconds = useCountdown(endsAt);
  const clock = (
    <span className="phone-clock" role="timer">
      {seconds}
    </span>
  );
  return (
    <PhoneFrame title="Pick your favourite" me={me} corner={clock}>
      <p className="picks-note">It started as “{prompt}”.</p>
      <div className="picks">
        {choices.map((choice, i) => {
          const link = links[choice];
          if (!link) return null;
          return (
            <button key={choice} type="button" onClick={() => onPick(choice)}>
              <span className="choice-badge">{i + 1}</span>
              {'sketch' in link ? (
                <StoredSketch id={link.sketch} label="Sketch" />
              ) : (
                <Fit max={22} className="picks-line">
                  <span>{link.line}</span>
                </Fit>
              )}
            </button>
          );
        })}
      </div>
      <p className="picks-note">Whoever made it gets 1,000 points.</p>
    </PhoneFrame>
  );
}
