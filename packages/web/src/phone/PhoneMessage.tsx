import type { BoardLink, PublicPlayer } from '@mattbox/game';
import { Art, type ArtName } from '../Art';
import { Paper } from './Paper';
import { PhoneFrame } from './PhoneFrame';

type Props = {
  me: PublicPlayer;
  corner: string;
  title: string;
  big?: string | undefined;
  /** Something that this player made. */
  made?: BoardLink | undefined;
  art: ArtName;
  note?: string;
};

/** Something to read while the action is on the TV. */
export function PhoneMessage({ me, corner, title, big, made, art, note }: Props) {
  return (
    <PhoneFrame title={title} me={me} corner={corner}>
      {big && <p className="phone-big">{big}</p>}
      {made && <Paper link={made} label="Your sketch" />}
      <Art name={art} className="phone-picture" />
      {note && <p className="phone-note">{note}</p>}
    </PhoneFrame>
  );
}
