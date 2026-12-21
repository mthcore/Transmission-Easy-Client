import { useEffect, useSyncExternalStore } from 'react';
import { SECTIONS, type SectionDef } from './sections';

/** Pages that were renamed since an address may have been kept */
const MOVED: Record<string, string> = {
  // What used to be one long page for the whole server is now four
  '/server': '/downloads',
};

interface Route {
  section: SectionDef;
  /** What follows a second `#`, with it: `#/speed#redirect` gives `#redirect` */
  anchor: string;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

const readHash = (): string => window.location.hash;

/** The page of the settings that the address asks for, or else the first one. */
export default function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, readHash);
  const second = hash.indexOf('#', 1);
  const path = second < 0 ? hash.slice(1) : hash.slice(1, second);
  const anchor = second < 0 ? '' : hash.slice(second);

  const wanted = MOVED[path] ?? path;
  const section = SECTIONS.find((entry) => entry.path === wanted) ?? (SECTIONS[0] as SectionDef);

  // An address that shows another page than its own would confuse the way back
  useEffect(() => {
    if (section.path !== path) window.location.replace('#' + section.path + anchor);
  }, [section, path, anchor]);

  return { section, anchor };
}
