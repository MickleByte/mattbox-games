import { type ReactNode, useEffect, useState } from 'react';
import { Fit } from '../Fit';

const WIDTH = 1280;
const HEIGHT = 720;

const measure = () => Math.min(window.innerWidth / WIDTH, window.innerHeight / HEIGHT);

function useScale(): number {
  const [scale, setScale] = useState(measure);
  useEffect(() => {
    const update = () => setScale(measure());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return scale;
}

type Props = {
  title: string;
  corner: { label: string; value: string };
  code: string;
  children: ReactNode;
};

/** The stage: laid out at 1280x720, then scaled to fill whatever screen it is on. */
export function TvFrame({ title, corner, code, children }: Props) {
  const scale = useScale();
  return (
    <main className="tv" style={{ width: WIDTH * scale, height: HEIGHT * scale }}>
      <div className="tv-stage" style={{ transform: `scale(${scale})` }}>
        {children}
        <img className="tv-layer" src="/art/curtains.svg" alt="" />
        <h1 className="tv-sign">
          <Fit max={50} min={24} className="tv-sign-text">
            {title}
          </Fit>
        </h1>
        <p className="tv-corner tv-corner-left">
          {corner.label} <strong>{corner.value}</strong>
        </p>
        <p className="tv-corner tv-corner-right">
          Room <strong>{code}</strong>
        </p>
      </div>
    </main>
  );
}
