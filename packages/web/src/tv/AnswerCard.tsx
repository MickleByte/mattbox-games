import type { PublicPlayer } from '@mattbox/game';
import { Art, monsterArt } from '../Art';
import { Fit } from '../Fit';
import { playerById } from '../show';

type Props = {
  label: string;
  /** Holds the card back, so that two do not land at once. */
  delay?: number;
  text: string | null;
  /** Shown as small monsters on the card's edge, once votes are revealed. */
  voters?: PublicPlayer[];
};

export function AnswerCard({ label, text, delay, voters = [] }: Props) {
  return (
    <div
      className={`answer-card ${delay === undefined ? '' : 'drops-in'}`}
      style={{ animationDelay: `${delay ?? 0}ms` }}
    >
      <span className="badge">{label}</span>
      <Fit max={38} min={20} className={`answer-text ${text === null ? 'answer-missing' : ''}`}>
        <span>{text ?? 'No answer'}</span>
      </Fit>
      {voters.length > 0 && (
        <span className="voters">
          {voters.map(({ id, name, monster }, i) => (
            <Art
              key={id}
              name={monsterArt(monster, 'happy')}
              label={`${name}’s vote`}
              className="arrives"
              style={{ animationDelay: `${i * 90}ms` }}
            />
          ))}
        </span>
      )}
    </div>
  );
}

export const playersById = (players: PublicPlayer[], ids: string[]) =>
  ids.map((id) => playerById(players, id));
