import type { PublicPlayer } from '@mattbox/game';
import { Art, monsterArt } from '../Art';
import { PhoneFrame } from './PhoneFrame';

export function PhoneLobby({ me, code }: { me: PublicPlayer; code: string }) {
  return (
    <PhoneFrame title={`You’re in, ${me.name}`} me={me} corner={code}>
      <Art name={monsterArt(me.monster, 'happy')} className="phone-picture" />
      <p className="phone-note">This is you tonight. The show starts from the big screen.</p>
    </PhoneFrame>
  );
}
