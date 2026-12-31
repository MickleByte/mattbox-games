import { type RefObject, useLayoutEffect } from 'react';

/** Smaller than any keyboard, and bigger than a browser's own bars. */
const KEYBOARD_PX = 120;

/**
 * Tells an element's styles how much of the page can be seen, in `--visible-height`. A phone's
 * keyboard covers the page without making it any smaller, so `dvh` does not know about it.
 *
 * Android's Back button closes the keyboard and leaves the text box focused. That is undone here,
 * because what the styles hide to make room for a keyboard depends on the focus.
 */
export function useVisibleHeight(element: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const { visualViewport } = window;
    if (!visualViewport) return;
    let lowest = Number.POSITIVE_INFINITY;
    const update = () => {
      element.current?.style.setProperty('--visible-height', `${visualViewport.height}px`);
      // Zooming in shows less of the page too.
      const height = visualViewport.height * visualViewport.scale;
      lowest = Math.min(lowest, height);
      if (height < lowest + KEYBOARD_PX) return;
      lowest = height;
      const { activeElement } = document;
      if (activeElement instanceof HTMLTextAreaElement && element.current?.contains(activeElement))
        activeElement.blur();
    };
    update();
    visualViewport.addEventListener('resize', update);
    return () => visualViewport.removeEventListener('resize', update);
  }, [element]);
}
