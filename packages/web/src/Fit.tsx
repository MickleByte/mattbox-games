import { type ComponentProps, useLayoutEffect, useRef } from 'react';

type Props = ComponentProps<'div'> & { max: number; min?: number };

/** Text at `max` px, shrunk until it fits its box. The box needs a fixed width and height. */
export function Fit({ max, min = 14, style, children, ...rest }: Props) {
  const box = useRef<HTMLDivElement>(null);

  // Runs after every render because the text, or the space for it, may have changed.
  useLayoutEffect(() => {
    const fit = () => {
      const element = box.current;
      if (!element) return;
      let size = max;
      element.style.fontSize = `${size}px`;
      const overflows = () =>
        element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight;
      while (size > min && overflows()) element.style.fontSize = `${--size}px`;
    };
    fit();
    let mounted = true;
    // The first measurement may have used a fallback font.
    document.fonts?.ready.then(() => mounted && fit());
    return () => {
      mounted = false;
    };
  });

  return (
    <div ref={box} style={{ ...style, overflow: 'hidden' }} {...rest}>
      {children}
    </div>
  );
}
