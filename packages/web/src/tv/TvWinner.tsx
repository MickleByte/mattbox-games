import { monsterArt } from '../Art';
import { namesOf, playerById, points, type ViewOf } from '../show';
import { Prop } from './Prop';
import { TvFrame } from './TvFrame';

/** Centre, left, right: the best place on stage goes to the best score. */
const SPOTS = [
  { x: 640, y: 400, scale: 1.2 },
  { x: 330, y: 470, scale: 0.78 },
  { x: 950, y: 470, scale: 0.78 },
];

const CONFETTI_COLOURS = ['#ffce3a', '#ff6fa8', '#5bb8ff', '#58c96b', '#fff'];
/** Scattered by simple arithmetic, so it stays put when the screen redraws. */
const CONFETTI = Array.from({ length: 46 }, (_, i) => ({
  left: 190 + ((i * 197) % 890),
  top: 165 + ((i * 113) % 415),
  rotate: `${((i * 67) % 120) - 60}deg`,
  background: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
}));

export function TvWinner({
  view,
  onPlayAgain,
}: {
  view: ViewOf<'winner'>;
  onPlayAgain: () => void;
}) {
  const { phase, players, code } = view;
  const winners = phase.standings.filter(({ rank }) => rank === 1).map(({ id }) => id);
  const podium = SPOTS.flatMap((spot, i) => {
    const standing = phase.standings[i];
    return standing ? [{ ...spot, ...standing, ...playerById(players, standing.id) }] : [];
  });
  return (
    <TvFrame
      title={
        winners.length > 1
          ? `${namesOf(players, winners)} share the night`
          : `${namesOf(players, winners)} wins the night`
      }
      corner={{ label: 'Final', value: 'scores' }}
      code={code}
    >
      <img className="spotlight spotlight-middle" src="/art/spotlight.svg" alt="" />
      {CONFETTI.map((style) => (
        <span key={`${style.left} ${style.top}`} className="confetti" style={style} />
      ))}
      {podium.reverse().map(({ id, name, monster, score, rank, x, y, scale }) => {
        const isWinner = rank === 1;
        const isCentre = x === 640;
        return (
          <div key={id}>
            <Prop
              name={monsterArt(monster, isWinner ? 'happy' : 'calm')}
              x={x}
              y={y}
              scale={scale}
            />
            <Prop name={isWinner ? 'tux-cheer' : 'tux'} x={x} y={y + 5} scale={scale * 1.03} />
            <p
              className={`pill pill-podium ${isWinner ? '' : 'pill-white'} ${isCentre ? 'pill-champion' : ''}`}
              style={{ left: x - 170 }}
            >
              {isCentre ? points(score) : `${name} ${points(score)}`}
            </p>
          </div>
        );
      })}
      <button type="button" className="button-red play-again" onClick={onPlayAgain}>
        Play again
      </button>
    </TvFrame>
  );
}
