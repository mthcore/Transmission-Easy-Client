import { useEffect } from 'react';
import { reaction } from 'mobx';
import { loadLanguage } from '../tools/i18n';

/** Follows the language of the config, whichever page or backup changed it */
export function useLanguage(config: { language: string } | null | undefined): void {
  useEffect(() => {
    if (!config) return;
    return reaction(
      () => config.language,
      (language) => void loadLanguage(language ?? ''),
      { fireImmediately: true }
    );
  }, [config]);
}
