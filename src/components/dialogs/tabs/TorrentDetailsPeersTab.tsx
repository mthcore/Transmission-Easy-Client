import type { MouseEvent } from 'react';
import React from 'react';
import { speedToStr } from '../../../tools/format';
import { getMessage } from '../../../tools/i18n';
import type { PeerData, PeersFromData } from '../../../bg/TorrentService';

interface ResizeHandleProps {
  onMouseDown: (e: MouseEvent<HTMLDivElement>) => void;
  onClick: (e: MouseEvent<HTMLDivElement>) => void;
}

interface TorrentDetailsPeersTabProps {
  peers: PeerData[];
  loading: boolean;
  /** Null until the details have loaded */
  peersFrom: PeersFromData | null;
  widths: Record<string, number>;
  getResizeProps: (key: string) => ResizeHandleProps;
}

const SOURCES: [keyof PeersFromData, string][] = [
  ['fromTracker', 'DT_PEERS_FROM_TRACKER'],
  ['fromDht', 'DT_PEERS_FROM_DHT'],
  ['fromPex', 'DT_PEERS_FROM_PEX'],
  ['fromLpd', 'DT_PEERS_FROM_LPD'],
  ['fromLtep', 'DT_PEERS_FROM_LTEP'],
  ['fromIncoming', 'DT_PEERS_FROM_INCOMING'],
  ['fromCache', 'DT_PEERS_FROM_CACHE'],
];

const TorrentDetailsPeersTab = ({
  peers,
  loading,
  peersFrom,
  widths,
  getResizeProps,
}: TorrentDetailsPeersTabProps) => {
  const columns: { key: string; label: string; numeric?: boolean }[] = [
    { key: 'ip', label: getMessage('PRS_COL_IP') },
    { key: 'client', label: getMessage('PRS_COL_CLIENT') },
    { key: 'pct', label: '%', numeric: true },
    { key: 'dl', label: getMessage('OV_COL_DOWNSPD'), numeric: true },
    { key: 'ul', label: getMessage('OV_COL_UPSPD'), numeric: true },
    { key: 'flags', label: getMessage('peerFlags') },
  ];
  const sources = SOURCES.filter(([key]) => (peersFrom?.[key] ?? 0) > 0)
    .map(([key, label]) => `${getMessage(label)} ${peersFrom?.[key]}`)
    .join(', ');

  return (
    <>
      {peers.length > 0 ? (
        <table className="peer-list-table">
          <colgroup>
            {columns.map(({ key }) => (
              <col key={key} style={{ width: widths[key] }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {columns.map(({ key, label, numeric }) => (
                <th key={key} scope="col" className={numeric ? 'numeric' : undefined}>
                  <div title={label}>{label}</div>
                  <div className="resize-el" {...getResizeProps(key)} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {/* address alone collides for two peers behind one NAT (the
                RPC's address field is the bare IP), mixing their rows up */}
            {peers.map((peer, index) => (
              <tr key={`${peer.address}-${index}`}>
                <td title={peer.address}>{peer.address}</td>
                <td title={peer.client}>{peer.client}</td>
                <td className="numeric">{(peer.progress * 100).toFixed(0)}%</td>
                <td className="numeric">
                  {peer.downloadSpeed ? speedToStr(peer.downloadSpeed) : '-'}
                </td>
                <td className="numeric">{peer.uploadSpeed ? speedToStr(peer.uploadSpeed) : '-'}</td>
                <td title={peer.flags}>{peer.flags}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="props-note">{loading ? getMessage('loading') : '-'}</p>
      )}
      {sources && (
        <p className="props-note">
          {getMessage('DT_PEERS_FROM')}: {sources}
        </p>
      )}
    </>
  );
};

export default TorrentDetailsPeersTab;
