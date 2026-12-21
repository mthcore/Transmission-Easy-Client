import { getMessage } from './i18n';

/**
 * Translate the errorString of a torrent into the UI language.
 *
 * The daemon writes these in English, whatever the language of the
 * extension. Only texts libtransmission is known to put there are matched,
 * and only as complete strings or complete templates: paths, piece numbers,
 * error codes and anything a tracker wrote stay exactly as received, and a
 * text nothing here recognises is shown verbatim.
 *
 * Sources (libtransmission): torrent.cc and inout.cc for local errors,
 * peer-msgs.cc for a corrupt piece, resume.cc, announcer.cc,
 * announcer-http.cc and announcer-udp.cc for tracker errors.
 */

/** strerror() texts, as the daemon passes them on (Linux/glibc wording) */
const systemErrors: Record<string, string> = {
  'permission denied': 'torrentErrorPermission',
  'no such file or directory': 'torrentErrorNoSuchFile',
  'no space left on device': 'torrentErrorNoSpace',
  'read-only file system': 'torrentErrorReadOnly',
  'input/output error': 'torrentErrorIo',
  'too many open files': 'torrentErrorTooManyFiles',
  'file too large': 'torrentErrorFileTooLarge',
  'disk quota exceeded': 'torrentErrorQuota',
};

/** Phrases announcer.cc itself treats as "the tracker does not know it" */
const unregisteredPhrases = ['unregistered torrent', 'torrent not registered'];

const own = (table: Record<string, string>, key: string): string | undefined =>
  Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;

/** A message, or the daemon's own text when the translation is missing */
function message(key: string, substitutions: string[] | undefined, original: string): string {
  return getMessage(key, substitutions) || original;
}

function translateSystemError(text: string): string {
  const key = own(systemErrors, text.toLowerCase());
  return key ? message(key, undefined, text) : text;
}

type Rule = [RegExp, (match: RegExpExecArray, text: string) => string];

const rules: Rule[] = [
  // The wording after the first sentence changed between releases
  [/^No data found!/, (_m, text) => message('torrentErrorNoData', undefined, text)],
  [
    /^Paused torrent as no data was found!/,
    (_m, text) => message('torrentErrorNoDataPaused', undefined, text),
  ],
  [
    /^Please Verify Local Data! Piece #(\d+) is corrupt\.$/,
    (m, text) => message('torrentErrorCorruptPiece', [m[1]], text),
  ],
  [
    /^Couldn't save '(.+)': (.+) \((-?\d+)\)$/,
    (m, text) => message('torrentErrorSave', [m[1], translateSystemError(m[2]), m[3]], text),
  ],
  [
    /^Couldn't move '(.+)' to '(.+)': (.+) \((-?\d+)\)$/,
    (m, text) => message('torrentErrorMove', [m[1], m[2], translateSystemError(m[3]), m[4]], text),
  ],
  [
    /^Couldn't use metainfo from '(.+)' for '(.+)': (.+) \((-?\d+)\)$/,
    (m, text) =>
      message('torrentErrorMetainfo', [m[1], m[2], translateSystemError(m[3]), m[4]], text),
  ],
  [
    /^Unable to save resume file: (.+)$/,
    (m, text) => message('torrentErrorResume', [translateSystemError(m[1])], text),
  ],
  [
    /^Tracker did not respond$/,
    (_m, text) => message('torrentErrorTrackerTimeout', undefined, text),
  ],
  [
    /^Could not connect to tracker$/,
    (_m, text) => message('torrentErrorTrackerConnect', undefined, text),
  ],
  [
    // A UDP tracker that answered with an error but no text of its own
    /^(IPv4|IPv6) connection failed$/,
    (m, text) => message('torrentErrorTrackerProtocol', [m[1]], text),
  ],
  [/^Unknown error$/, (_m, text) => message('torrentErrorUnknown', undefined, text)],
  [
    /^Tracker HTTP response (\d{3}) \((.*)\)$/,
    (m, text) => message('torrentErrorHttp', [m[1], m[2]], text),
  ],
];

export default function translateTorrentError(errorString: string): string {
  const text = errorString.trim();
  if (!text) return errorString;

  for (const [pattern, translate] of rules) {
    const match = pattern.exec(text);
    if (match) return translate(match, text);
  }

  // Whatever else the tracker said is its own text: kept whole, only
  // introduced, so a tracker-specific reason ("trumped", "deleted") survives
  const lower = text.toLowerCase();
  if (unregisteredPhrases.some((phrase) => lower.includes(phrase))) {
    return message('torrentErrorUnregistered', [text], text);
  }

  // A bare strerror() is what inout.cc sets when a read or write fails
  return translateSystemError(text);
}
