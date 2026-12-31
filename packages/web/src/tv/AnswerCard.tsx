import type { PublicPlayer } from '@mattbox/game';
import { Art, monsterArt } from '../Art';
import { Fit } from '../Fit';
import { playerById } from '../show';

type Props = {
  label: string;
  text: string | null;
  /** Shown as small monsters on the card's edge, once votes are revealed. */
  voters?: PublicPlayer[];
};

export function AnswerCard({ label, text, voters = [] }: Props) {
  return (
    <div className="answer-card">
      <span className="badge">{label}</span>
      <Fit max={38} min={20} className={`answer-text ${text === null ? 'answer-missing' : ''}`}>
        <span>{text ?? 'No answer'}</span>
      </Fit>
      {voters.length > 0 && (
        <span className="voters">
          {voters.map(({ id, name, monster }) => (
            <Art key={id} name={monsterArt(monster, 'happy')} label={`${name}’s vote`} />
          ))}
        </span>
      )}
    </div>
  );
}

export const playersById = (players: PublicPlayer[], ids: string[]) =>
  ids.map((id) => playerById(players, id));
