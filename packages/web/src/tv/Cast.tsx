import type { PublicPlayer } from '@mattbox/game';
import { Art, type ArtName } from '../Art';
import { Fit } from '../Fit';

type Props = {
  players: PublicPlayer[];
  art: (player: PublicPlayer) => ArtName;
};

/** Everyone lined up along the front of the stage. */
export function Cast({ players, art }: Props) {
  return (
    <ul className="cast" aria-label="Players">
      {players.map((player) => (
        <li key={player.id} className={player.connected ? '' : 'away'}>
          {/* A new drawing, such as a bag, arrives with a bounce. */}
          <Art key={art(player)} name={art(player)} className="arrives" />
          <Fit max={32} wrapAt={24} min={24} className="cast-name">
            {player.name}
          </Fit>
          {!player.connected && <span className="cast-away">Away</span>}
        </li>
      ))}
    </ul>
  );
}
