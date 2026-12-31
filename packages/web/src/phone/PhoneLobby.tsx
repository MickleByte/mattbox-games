import type { PublicPlayer, RoomView } from '@mattbox/game';
import { Art, monsterArt } from '../Art';
import { GAME_INFO } from '../games';
import { PhoneFrame } from './PhoneFrame';

type Props = { me: PublicPlayer; view: RoomView };

export function PhoneLobby({ me, view: { code, game, players } }: Props) {
  return (
    <PhoneFrame title={`You’re in, ${me.name}`} me={me} corner={code}>
      <Art name={monsterArt(me.monster, 'happy')} className="phone-picture" />
      {/* Until every TV offers a choice, only the new game needs a mention. */}
      {game !== 'bagheads' && (
        <p className="phone-tonight">
          Tonight’s show <strong>{GAME_INFO[game].name}</strong>
        </p>
      )}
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
