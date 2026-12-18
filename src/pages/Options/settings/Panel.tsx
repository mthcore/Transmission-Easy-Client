import React, { useId, useMemo, type ReactNode } from 'react';
import { observer } from 'mobx-react';
import { RowContext, useDraft } from './draftContext';
import Icon, { type IconName } from './icons';
import type { PanelDef, RowDef } from './sections';
import { getMessage } from '../../../tools/i18n';

const msg = (key: string): string => getMessage(key);

interface PanelFrameProps {
  title: string;
  hint?: string;
  icon: IconName;
  children: ReactNode;
}

/** The white panel with its round icon and title, whatever it holds */
export const PanelFrame = ({ title, hint, icon, children }: PanelFrameProps) => (
  <section className="panel">
    <header>
      <span className="disc">
        <Icon name={icon} />
      </span>
      <div>
        <h2>{msg(title)}</h2>
        {hint && <p className="hint">{msg(hint)}</p>}
      </div>
    </header>
    {children}
  </section>
);

const Row = observer(({ row }: { row: RowDef }) => {
  const draft = useDraft();
  const id = useId();
  const ids = useMemo(
    () => ({ control: `${id}control`, label: `${id}label`, hint: `${id}hint` }),
    [id]
  );
  const problem = row.keys.map((key) => draft.problem(key)).find(Boolean);

  return (
    <RowContext.Provider value={ids}>
      <div className={row.dependent ? 'row dependent' : 'row'}>
        <div className="text">
          {row.grouped ? (
            <span id={ids.label}>{msg(row.label)}</span>
          ) : (
            <label id={ids.label} htmlFor={ids.control}>
              {msg(row.label)}
            </label>
          )}
          {row.keys.some((key) => draft.isChanged(key)) && (
            <span className="changed"> {msg('settingChanged')}</span>
          )}
          {problem ? (
            <div id={ids.hint} role="alert" className="hint problem">
              {problem}
            </div>
          ) : (
            row.hint && (
              <div id={ids.hint} className="hint">
                {msg(row.hint)}
              </div>
            )
          )}
        </div>
        <div className="control">{row.control}</div>
      </div>
      {row.warning && (
        <p role="status" className="warning">
          <Icon name="warning" />
          <span>{msg(row.warning)}</span>
        </p>
      )}
    </RowContext.Provider>
  );
});

const Panel = observer(({ panel }: { panel: PanelDef }) => (
  <PanelFrame title={panel.title} hint={panel.hint} icon={panel.icon}>
    {panel.rows
      ?.filter((row) => !row.hidden)
      .map((row) => (
        <Row key={row.label} row={row} />
      ))}
    {panel.body}
  </PanelFrame>
));

export default Panel;
