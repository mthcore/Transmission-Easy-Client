import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import enMessages from '../../_locales/en/messages.json';
import translateTorrentError from '../torrentError';

/**
 * The shared mock answers a getMessage with its key. Substitutions are the
 * point here, so this suite resolves them the way Chrome does, against the
 * real English table, and the inputs are the daemon's texts verbatim
 * (libtransmission torrent.cc, inout.cc, peer-msgs.cc, resume.cc,
 * announcer.cc, announcer-http.cc, announcer-udp.cc).
 */
type Entry = { message: string; placeholders?: Record<string, { content: string }> };
const table = enMessages as unknown as Record<string, Entry>;

function chromeGetMessage(key: string, substitutions?: string | string[]): string {
  const entry = table[key];
  if (!entry) return '';
  const values = substitutions === undefined ? [] : ([] as string[]).concat(substitutions);
  return entry.message.replace(/\$([a-z]+)\$/gi, (_whole, name: string) => {
    const content = entry.placeholders?.[name.toLowerCase()]?.content ?? '';
    return content.replace(/\$(\d)/g, (_m, n: string) => values[Number(n) - 1] ?? '');
  });
}

let spy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  spy = vi.spyOn(chrome.i18n, 'getMessage').mockImplementation(chromeGetMessage as never);
});
afterEach(() => spy.mockRestore());

describe('translateTorrentError — local errors', () => {
  it('recognises "no data found" in the wording of any release', () => {
    const older =
      'No data found! Ensure your drives are connected or use "Set Location". To re-download, remove the torrent and re-add it.';
    const newer =
      'No data found! Ensure your drives are connected or use "Set Location". To re-download, use "Verify Local Data" and start the torrent afterwards.';
    expect(translateTorrentError(older)).toContain('Force Re-Check');
    expect(translateTorrentError(newer)).toBe(translateTorrentError(older));
  });

  it('tells the paused variant apart', () => {
    expect(
      translateTorrentError(
        'Paused torrent as no data was found! Ensure your drives are connected or use "Set Location", then use "Verify Local Data" again. To re-download, start the torrent.'
      )
    ).toMatch(/^Paused because no data was found/);
  });

  it('keeps the piece number of a corrupt piece', () => {
    expect(translateTorrentError('Please Verify Local Data! Piece #1234 is corrupt.')).toBe(
      'Piece #1234 is corrupt: use "Force Re-Check".'
    );
  });

  it('keeps path and code of a failed save, translating only the system error', () => {
    expect(
      translateTorrentError("Couldn't save '/data/a b/file.mkv': No space left on device (28)")
    ).toBe("Couldn't save '/data/a b/file.mkv': No space left on device (28)");
    expect(spy).toHaveBeenCalledWith('torrentErrorNoSpace', undefined);
  });

  it('keeps both paths of a failed move', () => {
    expect(translateTorrentError("Couldn't move '/old' to '/new': Permission denied (13)")).toBe(
      "Couldn't move '/old' to '/new': Permission denied (13)"
    );
    expect(spy).toHaveBeenCalledWith('torrentErrorMove', [
      '/old',
      '/new',
      'Permission denied',
      '13',
    ]);
  });

  it('translates the bare system error a failed read or write leaves', () => {
    translateTorrentError('Input/output error');
    expect(spy).toHaveBeenCalledWith('torrentErrorIo', undefined);
  });

  it('translates a failed resume file save', () => {
    translateTorrentError('Unable to save resume file: Read-only file system');
    expect(spy).toHaveBeenCalledWith('torrentErrorResume', ['Read-only file system']);
  });
});

describe('translateTorrentError — tracker errors', () => {
  it('translates the messages libtransmission writes itself', () => {
    translateTorrentError('Tracker did not respond');
    expect(spy).toHaveBeenCalledWith('torrentErrorTrackerTimeout', undefined);
    translateTorrentError('Could not connect to tracker');
    expect(spy).toHaveBeenCalledWith('torrentErrorTrackerConnect', undefined);
  });

  it('keeps the protocol of a failed UDP tracker connection', () => {
    // What Transmission 4.1 shows for a UDP tracker that answered with an
    // error and no text, as seen on a real daemon
    expect(translateTorrentError('IPv4 connection failed')).toBe(
      'Could not connect to the tracker over IPv4'
    );
    expect(translateTorrentError('IPv6 connection failed')).toBe(
      'Could not connect to the tracker over IPv6'
    );
  });

  it('translates the unknown error a UDP tracker leaves without a text', () => {
    expect(translateTorrentError('Unknown error')).toBe('Unknown error');
    expect(spy).toHaveBeenCalledWith('torrentErrorUnknown', undefined);
  });

  it('keeps the status code and reason of an HTTP error', () => {
    expect(translateTorrentError('Tracker HTTP response 503 (Service Unavailable)')).toBe(
      'Tracker HTTP response 503 (Service Unavailable)'
    );
    expect(spy).toHaveBeenCalledWith('torrentErrorHttp', ['503', 'Service Unavailable']);
  });

  it('introduces an unregistered torrent but keeps what the tracker said', () => {
    expect(translateTorrentError('Unregistered torrent: trumped')).toBe(
      'Torrent not registered with the tracker: Unregistered torrent: trumped'
    );
  });

  it('shows any other tracker text exactly as received', () => {
    expect(translateTorrentError('You have reached your download limit')).toBe(
      'You have reached your download limit'
    );
  });
});

describe('translateTorrentError — what it must not do', () => {
  it('does not translate a system error inside a longer text', () => {
    expect(translateTorrentError('My tracker says: Permission denied, ask staff')).toBe(
      'My tracker says: Permission denied, ask staff'
    );
  });

  it('returns an empty string unchanged', () => {
    expect(translateTorrentError('')).toBe('');
  });

  it("falls back to the daemon's text when a translation is missing", () => {
    spy.mockReturnValue('');
    expect(translateTorrentError('Tracker did not respond')).toBe('Tracker did not respond');
  });
});
