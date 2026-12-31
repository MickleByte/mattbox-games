import {
  COLOURS,
  type Drawing,
  GRID,
  hasInk,
  PAPER,
  type Point,
  type PublicPlayer,
  parseDrawing,
  WIDTHS,
} from '@mattbox/game';
import { type PointerEvent, type ReactNode, useEffect, useReducer, useRef, useState } from 'react';
import { INKS, Line, Sketch } from '../Sketch';
import { read, write } from '../storage';
import { useCountdown } from '../useCountdown';
import { PhoneFrame } from './PhoneFrame';
import { drawingOn, isFull, padReducer } from './pad';

type Draft = { id: string; drawing: Drawing };
const DRAFT_KEY = 'mattbox-drawing';

function savedDraft(id: string): Drawing {
  const draft = read<Draft>(() => sessionStorage, DRAFT_KEY);
  return (draft?.id === id && parseDrawing(draft.drawing)) || [];
}

const PENS = ['Thin pen', 'Medium pen', 'Thick pen'] as const;
const WIDEST = WIDTHS.length - 1;

type Props = {
  /** Tells this drawing from every other, so that a refresh brings it back. */
  draftId: string;
  me: PublicPlayer;
  prompt: string;
  endsAt: number;
  isUpToDate: boolean;
  onDraw: (drawing: Drawing) => void;
};

/** Give this a `key` per turn, so that each one starts with a clean sheet. */
export function PhoneDrawing({ draftId, me, prompt, endsAt, isUpToDate, onDraw }: Props) {
  const [pad, act] = useReducer(padReducer, null, () => ({
    strokes: savedDraft(draftId),
    line: null,
  }));
  const [colour, setColour] = useState(0);
  const [width, setWidth] = useState(1);
  const [isRubbing, setRubbing] = useState(false);
  const { strokes, line } = pad;
  useEffect(
    () => write(() => sessionStorage, DRAFT_KEY, { id: draftId, drawing: strokes }),
    [draftId, strokes],
  );
  const seconds = useCountdown(endsAt);
  const isUp = seconds === 0;

  // Whatever is on the pad when time runs out goes in, even half a line. If we are cut off just
  // then, it goes in when we are back.
  const send = useRef(() => {});
  send.current = () => {
    const drawing = drawingOn(pad);
    if (hasInk(drawing)) onDraw(drawing);
  };
  useEffect(() => {
    if (isUp && isUpToDate) send.current();
  }, [isUp, isUpToDate]);

  const surface = useRef<SVGSVGElement>(null);
  useEffect(() => {
    // React's own touch events cannot do this, and Safari needs it to leave the page alone.
    const stay = (event: TouchEvent) => event.preventDefault();
    const element = surface.current;
    element?.addEventListener('touchstart', stay, { passive: false });
    return () => element?.removeEventListener('touchstart', stay);
  }, []);

  const pointAt = ({ clientX, clientY, currentTarget }: PointerEvent): Point => {
    const { left, top, width, height } = currentTarget.getBoundingClientRect();
    return [((clientX - left) / width) * GRID, ((clientY - top) / height) * GRID];
  };
  const down = (event: PointerEvent) => {
    if (event.button !== 0) return;
    // So that a line which runs off the edge carries on when it comes back.
    event.currentTarget.setPointerCapture?.(event.pointerId);
    act({
      type: 'down',
      pointer: event.pointerId,
      point: pointAt(event),
      at: event.timeStamp,
      colour: isRubbing ? PAPER : colour,
      width: isRubbing ? WIDEST : width,
    });
  };
  const move = (event: PointerEvent) =>
    act({
      type: 'move',
      pointer: event.pointerId,
      point: pointAt(event),
      at: event.timeStamp,
    });
  const up = (event: PointerEvent) =>
    act({ type: 'up', pointer: event.pointerId, point: pointAt(event) });
  // When the browser takes a touch away, it does not say where it was.
  const cancel = (event: PointerEvent) => act({ type: 'up', pointer: event.pointerId });

  return (
    <PhoneFrame title={prompt} me={me} corner={<Seconds>{seconds}</Seconds>}>
      <div className="pad">
        <Sketch
          ref={surface}
          drawing={strokes}
          label="Your drawing"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={cancel}
        >
          {line && <Line {...line} />}
        </Sketch>
        {isFull(pad) && (
          <p className="pad-full" role="status">
            That’s all the ink you’ve got. Undo something to draw more.
          </p>
        )}
      </div>
      <div className="inks">
        {COLOURS.filter((name) => name !== 'paper').map((name, i) => (
          <button
            key={name}
            type="button"
            aria-label={name}
            aria-pressed={!isRubbing && i === colour}
            style={{ background: INKS[name] }}
            onClick={() => {
              setColour(i);
              setRubbing(false);
            }}
          />
        ))}
      </div>
      <div className="pens">
        {PENS.map((label, i) => (
          <Tool
            key={label}
            label={label}
            isOn={!isRubbing && i === width}
            onClick={() => {
              setWidth(i);
              setRubbing(false);
            }}
          >
            <circle cx="12" cy="12" r={[2.4, 5, 8.5][i]} fill="currentColor" stroke="none" />
          </Tool>
        ))}
        <Tool label="Rubber" isOn={isRubbing} onClick={() => setRubbing(true)}>
          <path d="M4 15 13 6a2.4 2.4 0 0 1 3.4 0l2.6 2.6a2.4 2.4 0 0 1 0 3.4L12 19H8zM9 10l6 6M6 21h14" />
        </Tool>
        <Tool label="Undo" onClick={() => act({ type: 'undo' })}>
          <path d="M8 5 4 9l4 4M4 9h9a6 6 0 0 1 0 12H9" />
        </Tool>
      </div>
      <button
        type="button"
        className="button-gold"
        disabled={!hasInk(strokes)}
        onClick={() => send.current()}
      >
        Send it
      </button>
    </PhoneFrame>
  );
}

const Seconds = ({ children }: { children: ReactNode }) => (
  <span className="phone-clock" role="timer">
    {children}
  </span>
);

type ToolProps = { label: string; isOn?: boolean; onClick: () => void; children: ReactNode };

const Tool = ({ label, isOn, onClick, children }: ToolProps) => (
  <button type="button" aria-label={label} aria-pressed={isOn} onClick={onClick}>
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  </button>
);
