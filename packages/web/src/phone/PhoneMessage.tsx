import type { PublicPlayer } from '@mattbox/game';
import { Art, type ArtName } from '../Art';
import { PhoneFrame } from './PhoneFrame';

type Props = {
  me: PublicPlayer;
  corner: string;
  title: string;
  big?: string | undefined;
  art: ArtName;
  note: string;
};

/** Something to read while the action is on the TV. */
export function PhoneMessage({ me, corner, title, big, art, note }: Props) {
  return (
    <PhoneFrame title={title} me={me} corner={corner}>
      {big && <p className="phone-big">{big}</p>}
      <Art name={art} className="phone-picture" />
      <p className="phone-note">{note}</p>
    </PhoneFrame>
  );
}
