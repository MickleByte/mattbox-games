import type { PublicPlayer } from '@mattbox/game';
import type { ReactNode } from 'react';
import { Art, monsterArt } from '../Art';

type Props = {
  title: string;
  /** Who is holding this phone, once they have joined. */
  me?: PublicPlayer | undefined;
  corner?: string;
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
          </header>
        )}
        <h1 className={`marquee ${title.length > 24 ? 'marquee-small' : ''}`}>{title}</h1>
        {children}
      </div>
    </main>
  );
}
