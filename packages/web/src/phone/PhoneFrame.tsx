import type { PublicPlayer } from '@mattbox/game';
import type { ReactNode } from 'react';
import { Art, monsterArt } from '../Art';
import { Fit } from '../Fit';
import { LeaveButton } from './LeaveRoom';

type Props = {
  title?: string;
  /** Who is holding this phone, once they have joined. */
  me?: PublicPlayer | undefined;
  corner?: ReactNode;
  children: ReactNode;
};

export function PhoneFrame({ title, me, corner, children }: Props) {
  return (
    <main className="phone">
      <img className="awning" src="/art/awning.svg" alt="" />
      <div className="phone-body">
        {me && (
          <header className="phone-bar">
            <Art name={monsterArt(me.monster, 'calm')} />
            <span className="phone-name">{me.name}</span>
            <span>{corner}</span>
            <LeaveButton />
          </header>
        )}
        {title && (
          <h1 className="marquee">
            <Fit max={title.length > 24 ? 30 : 40} className="marquee-text">
              {title}
            </Fit>
          </h1>
        )}
        {children}
      </div>
    </main>
  );
}
