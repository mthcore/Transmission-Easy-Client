import React from 'react';
import { observer } from 'mobx-react';
import useRootStore from '../hooks/useRootStore';
import report from '../tools/reportAction';
import Icon from '../pages/Options/settings/icons';
import { LANGUAGES, getMessage, isShipped } from '../tools/i18n';

/** Applies at once, without a save: the page itself is the preview */
const LanguageSelect = observer(() => {
  const config = useRootStore().config;
  if (!config) return null;
  return (
    <label className="language">
      <Icon name="globe" size={16} />
      <select
        aria-label={getMessage('language')}
        value={isShipped(config.language) ? config.language : ''}
        onChange={(e) => report(config.setOptions({ language: e.currentTarget.value }))}
      >
        <option value="">{getMessage('languageBrowser')}</option>
        {Object.entries(LANGUAGES).map(([code, name]) => (
          <option key={code} value={code} lang={code.replace('_', '-')}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
});

export default LanguageSelect;
