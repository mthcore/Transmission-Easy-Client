import React, { useState, type ReactNode } from 'react';
import { observer } from 'mobx-react';
import useRootStore from '../../../hooks/useRootStore';
import { useDraft } from './draftContext';
import { NumberField, SwitchField, TextField } from './fields';
import { getLocale, getMessage } from '../../../tools/i18n';

const msg = (key: string): string => getMessage(key);

const describe = (err: Error): string => `${err.name}: ${err.message || msg('unexpectedError')}`;

interface StatusProps {
  ok?: ReactNode;
  error?: string;
}

const Status = ({ ok, error }: StatusProps) => (
  <span role="status" className={error ? 'status bad' : 'status ok'}>
    {error || ok}
  </span>
);

/**
 * Both actions below make the daemon use what it has stored, not what is on
 * screen. They wait for the field beside them to be saved: testing a port the
 * server does not listen on yet would report it as closed.
 */
export const PeerPortField = observer(() => {
  const client = useRootStore().client;
  const draft = useDraft();
  const [testing, setTesting] = useState(false);
  const [open, setOpen] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const unsaved = draft.isChanged('peerPort');

  const test = async () => {
    if (!client) return;
    setTesting(true);
    setOpen(null);
    setError('');
    try {
      setOpen(await client.portTest());
    } catch (err) {
      // A failed check is not a closed port: saying so sent users debugging
      // their router for a request that never ran
      setError(describe(err as Error));
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      <NumberField
        name="peerPort"
        end={
          <button
            type="button"
            className="end"
            disabled={testing || unsaved}
            title={unsaved ? msg('saveFirst') : undefined}
            onClick={test}
          >
            {msg(testing ? 'portTesting' : 'portTest')}
          </button>
        }
      />
      {open === false && !unsaved ? (
        <Status error={`✗ ${msg('portClosed')}`} />
      ) : (
        <Status ok={open && !unsaved && `✓ ${msg('portOpen')}`} error={error} />
      )}
    </>
  );
});

export const BlocklistField = observer(() => {
  const client = useRootStore().client;
  const draft = useDraft();
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState('');
  const unsaved = draft.isChanged('blocklistUrl') || draft.isChanged('blocklistEnabled');

  const update = async () => {
    if (!client) return;
    setUpdating(true);
    setError('');
    try {
      await client.blocklistUpdate();
    } catch (err) {
      setError(describe(err as Error));
    } finally {
      setUpdating(false);
    }
  };

  return (
    <>
      <SwitchField name="blocklistEnabled" />
      {draft.value('blocklistEnabled') && (
        <>
          <TextField
            name="blocklistUrl"
            label={msg('blocklistUrl')}
            placeholder="https://…"
            end={
              <button
                type="button"
                className="end"
                disabled={updating || unsaved}
                title={unsaved ? msg('saveFirst') : undefined}
                onClick={update}
              >
                {updating ? '…' : msg('update')}
              </button>
            }
          />
          <Status
            ok={`${msg('blocklistRules')}: ${(draft.settings?.blocklistSize ?? 0).toLocaleString(getLocale())}`}
            error={error}
          />
        </>
      )}
    </>
  );
});
