import { type ComponentProps, useLayoutEffect, useRef } from 'react';

type Props = ComponentProps<'div'> & { max: number; min?: number; wrapAt?: number };

/**
 * Text at `max` px, shrunk until it fits its box. The box needs a fixed width and height. Text that
 * is still too wide at `wrapAt` px gets `data-wrapped`, for the stylesheet to give it more lines.
 */
export function Fit({ max, min = 14, wrapAt, style, children, ...rest }: Props) {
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
      const shrinkTo = (smallest: number) => {
        while (size > smallest && overflows()) element.style.fontSize = `${--size}px`;
      };
      element.toggleAttribute('data-wrapped', false);
      shrinkTo(wrapAt ?? min);
      if (wrapAt && overflows()) {
        element.toggleAttribute('data-wrapped', true);
        size = max;
        element.style.fontSize = `${size}px`;
        shrinkTo(min);
      }
      // Widths are rounded, so a word that fits may be a hair too wide. It must not break for that.
      if (overflows()) element.style.overflowWrap = 'anywhere';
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
