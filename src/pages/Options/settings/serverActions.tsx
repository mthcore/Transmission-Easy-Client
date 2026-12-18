import React, { useState, type ReactNode } from 'react';
import { observer } from 'mobx-react';
import useRootStore from '../../../hooks/useRootStore';
import { useDraft } from './draftContext';
import { NumberField, SwitchField, TextField } from './fields';
import { getLocale, getMessage } from '../../../tools/i18n';
import type { IClientStore } from '../../../stores/ClientStore';

const msg = (key: string): string => getMessage(key);

const describe = (err: Error): string => `${err.name}: ${err.message || msg('unexpectedError')}`;

interface PortResult {
  /** Empty when the daemon is too old to say which one it used */
  protocol: '' | 'IPv4' | 'IPv6';
  open?: boolean;
  /** Why the test did not run; unset when it did */
  error?: string;
}

/** One protocol at a time: the daemon alone would pick one and not say which */
async function testPort(client: IClientStore): Promise<PortResult[]> {
  const run = async (protocol: PortResult['protocol']): Promise<PortResult> => {
    try {
      const open = await client.portTest(
        (protocol.toLowerCase() || undefined) as 'ipv4' | 'ipv6' | undefined
      );
      return { protocol, open };
    } catch (err) {
      return { protocol, error: describe(err as Error) };
    }
  };
  const both = client.settings?.features.portTestIpProtocol;
  return Promise.all(both ? [run('IPv4'), run('IPv6')] : [run('')]);
}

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
  const [results, setResults] = useState<PortResult[]>([]);
  const unsaved = draft.isChanged('peerPort');

  const test = async () => {
    if (!client) return;
    setTesting(true);
    setResults([]);
    setResults(await testPort(client));
    setTesting(false);
  };
  // With nothing to compare, the reason says more than a pair of refusals. A
  // server without IPv6 fails that test every time: then it is only a remark
  const failed = results.length > 0 && results.every((result) => result.error);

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
      <span role="status" className="port-results">
        {!unsaved &&
          (failed ? (
            <span className="status bad">{results[0].error}</span>
          ) : (
            results.map(({ protocol, open, error }) => (
              // A failed check is not a closed port: saying so sent users
              // debugging their router for a request that never ran
              <span
                key={protocol}
                className={`status ${error ? '' : open ? 'ok' : 'bad'}`}
                title={error}
              >
                {protocol && `${protocol}: `}
                {error
                  ? msg('portNotTested')
                  : open
                    ? `✓ ${msg('portOpen')}`
                    : `✗ ${msg('portClosed')}`}
              </span>
            ))
          ))}
      </span>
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
