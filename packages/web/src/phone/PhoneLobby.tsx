import type { PublicPlayer } from '@mattbox/game';
import { Art, monsterArt } from '../Art';
import { PhoneFrame } from './PhoneFrame';

type Props = { me: PublicPlayer; players: PublicPlayer[]; code: string };

export function PhoneLobby({ me, players, code }: Props) {
  return (
    <PhoneFrame title={`You’re in, ${me.name}`} me={me} corner={code}>
      <Art name={monsterArt(me.monster, 'happy')} className="phone-picture" />
      <p className="phone-note">This is you tonight. The show starts from the big screen.</p>
      <ul className="phone-players" aria-label="Players">
        {players.map(({ id, name, connected }) => (
          <li key={id} className={connected ? '' : 'away'}>
            {name}
            {!connected && ' (away)'}
          </li>
        ))}
      </ul>
    </PhoneFrame>
  );
}
