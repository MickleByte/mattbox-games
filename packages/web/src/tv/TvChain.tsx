import { playerById, type ViewOf } from '../show';
import { Board } from './Board';
import { TvFrame } from './TvFrame';

export const chainCorner = ({ number, of }: { number: number; of: number }) => ({
  label: 'Chain',
  value: `${number} of ${of}`,
});

/** One more step of a chain, each time its starter taps. Says nothing about who made what. */
export function TvUnrolling({ view }: { view: ViewOf<'unrolling'> }) {
  const { phase, players, code } = view;
  const { starter, prompt, links, left } = phase;
  return (
    <TvFrame
      title={`${playerById(players, starter).name}’s chain`}
      corner={chainCorner(phase)}
      code={code}
    >
      <Board prompt={prompt} links={links} left={left} ringed={links.length - 1} />
    </TvFrame>
  );
}
