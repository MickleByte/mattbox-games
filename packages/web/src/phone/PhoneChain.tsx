import type { PublicPlayer } from '@mattbox/game';
import { StoredSketch } from '../StoredSketch';
import type { ViewOf } from '../show';
import { PhoneFrame } from './PhoneFrame';

type Props = { me: PublicPlayer; view: ViewOf<'unrolling'>; onNext: () => void };

/** For the player whose chain is on the TV. They decide when everyone sees the next step. */
export function PhoneChain({ me, view, onNext }: Props) {
  const { prompt, links, left } = view.phase;
  const total = links.length + left;
  const newest = links.at(-1);
  const isLine = newest && 'line' in newest;
  return (
    <PhoneFrame title="Your chain, your show" me={me} corner={`${links.length} of ${total}`}>
      <div className="chain-newest">
        {newest && 'sketch' in newest ? (
          <StoredSketch id={newest.sketch} label="On the big screen now" />
        ) : (
          <p>{isLine ? newest.line : prompt}</p>
        )}
      </div>
      <p className="phone-note">
        {links.length > 1 || !newest ? 'On the big screen now.' : `It started as “${prompt}”.`}
      </p>
      <div className="phone-end">
        <p className="dots" aria-hidden="true">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={i < links.length ? 'dot-on' : ''} />
          ))}
        </p>
        <button type="button" className="button-gold" onClick={onNext}>
          {left > 0 ? 'Show the next one' : 'Finish the chain'}
        </button>
      </div>
    </PhoneFrame>
  );
}
