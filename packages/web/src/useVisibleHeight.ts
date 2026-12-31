import { type RefObject, useLayoutEffect } from 'react';

/**
 * Tells an element's styles how much of the page can be seen, in `--visible-height`. A phone's
 * keyboard covers the page without making it any smaller, so `dvh` does not know about it.
 */
export function useVisibleHeight(element: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const { visualViewport } = window;
    if (!visualViewport) return;
    const update = () =>
      element.current?.style.setProperty('--visible-height', `${visualViewport.height}px`);
    update();
    visualViewport.addEventListener('resize', update);
    return () => visualViewport.removeEventListener('resize', update);
  }, [element]);
}
