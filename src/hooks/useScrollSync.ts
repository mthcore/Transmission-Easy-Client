import type { RefObject } from 'react';
import { useRef, useEffect, useCallback, type UIEvent } from 'react';

export function useScrollSync(
  headerRef: RefObject<HTMLElement | null>
): (e: UIEvent<HTMLElement>) => void {
  const scrollRafId = useRef<number | null>(null);

  const handleScroll = useCallback(
    (e: UIEvent<HTMLElement>) => {
      const scrollLeft = e.currentTarget.scrollLeft;
      if (scrollRafId.current) return;
      scrollRafId.current = requestAnimationFrame(() => {
        scrollRafId.current = null;
        const fixedHead = headerRef.current;
        if (!fixedHead) return;

        fixedHead.style.left = `${scrollLeft * -1}px`;
      });
    },
    [headerRef]
  );

  useEffect(() => {
    return () => {
      if (scrollRafId.current) {
        cancelAnimationFrame(scrollRafId.current);
      }
    };
  }, []);

  return handleScroll;
}
