import type { BoardLink } from '@mattbox/game';
import { StoredSketch } from '../StoredSketch';

/** One part of a chain, on a sheet of paper. */
export function Paper({ link, label }: { link: BoardLink; label: string }) {
  return (
    <div className="paper">
      {'sketch' in link ? <StoredSketch id={link.sketch} label={label} /> : <p>{link.line}</p>}
    </div>
  );
}
