/**
 * Whether what the daemon now reports was already known, so that nothing is
 * redrawn or sent to the pages for a torrent or a file that did not move.
 */
function hasSameValues(known: object, report: object): boolean {
  const before = known as Record<string, unknown>;
  const after = report as Record<string, unknown>;
  return Object.keys(after).every((key) => {
    const a = before[key];
    const b = after[key];
    if (Array.isArray(a) && Array.isArray(b)) {
      return a.length === b.length && a.every((item, i) => item === b[i]);
    }
    return a === b;
  });
}

export default hasSameValues;
