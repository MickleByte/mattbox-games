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
      // While measuring, a word that is too long must overflow rather than quietly break.
      element.style.overflowWrap = 'normal';
      const overflows = () =>
        element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight;
      while (size > min && overflows()) element.style.fontSize = `${--size}px`;
      element.style.overflowWrap = 'anywhere';
    };
    fit();
    // Opening a keyboard can change the space without anything rendering.
    const observer = 'ResizeObserver' in window ? new ResizeObserver(fit) : null;
    if (box.current) observer?.observe(box.current);
    let mounted = true;
    // The first measurement may have used a fallback font.
    document.fonts?.ready.then(() => mounted && fit());
    return () => {
      mounted = false;
      observer?.disconnect();
    };
  });

  return (
    <div ref={box} style={{ ...style, overflow: 'hidden' }} {...rest}>
      {children}
    </div>
  );
}
