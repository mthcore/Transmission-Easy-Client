import React, { useCallback } from 'react';
import { observer } from 'mobx-react';
import SelectList from './SelectList';
import useRootStore from '../hooks/useRootStore';
import { getMessage } from '../tools/i18n';

const LabelSelect = observer(() => {
  const rootStore = useRootStore();
  const config = rootStore?.config;

  const handleChange = useCallback(
    (value: string) => {
      const selectedLabel = JSON.parse(value) as { label: string; custom: boolean };
      config?.setSelectedLabel(selectedLabel.label, selectedLabel.custom);
    },
    [config]
  );

  if (!config) return null;

  const selectedLabel = config.selectedLabel;

  // The filters list is rebuilt from labels present on CURRENT torrents, but
  // selectedLabel is persisted: with the last matching torrent gone, the list
  // filtered down to nothing while the dropdown rendered blank. Keep the ghost
  // label visible as an entry so the user can see — and leave — the filter.
  // (`custom: false` is a user label; `custom: true` are the built-in
  // categories.) The built-ins were assumed always present, but a persisted
  // selection from another build — or one dropped from customLabels — left
  // the control without a value and blank, the exact symptom this exists to
  // prevent. Match on both flags instead.
  const filters = rootStore.torrentList.filters.slice();
  if (!filters.some((f) => f.custom === selectedLabel.custom && f.label === selectedLabel.label)) {
    filters.push({ label: selectedLabel.label, custom: selectedLabel.custom });
  }

  const options = filters.map(({ label, custom: isCustom }) => {
    const id = JSON.stringify({ label, custom: isCustom });

    let text: string;
    if (isCustom) {
      // Falling back to the raw label matters for the ghost entry above: a
      // built-in persisted by another build has no translation here, and an
      // untranslated entry rendered as an empty line — the very blankness this
      // whole mechanism exists to prevent.
      const key = label === 'SEEDING' ? 'OV_FL_' + label : 'OV_CAT_' + label;
      text = getMessage(key) || label;
    } else {
      text = label;
    }

    return {
      value: id,
      text,
      icon: isCustom ? <span className="image" data-image={label} /> : null,
    };
  });

  return (
    <li className="select">
      <SelectList
        value={selectedLabel.id}
        options={options}
        onChange={handleChange}
        aria-label={getMessage('OV_CAT_ALL')}
      />
    </li>
  );
});

export default LabelSelect;
