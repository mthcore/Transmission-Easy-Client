/**
 * Turn a comma-separated label field into the list Transmission expects.
 *
 * Deduplicated: Transmission rejects the WHOLE request with "labels cannot be
 * duplicated", so one repeated label dropped them all. Blank entries (a
 * trailing comma, two in a row) are dropped rather than sent as "".
 */
const parseLabels = (value: string): string[] =>
  Array.from(
    new Set(
      value
        .split(',')
        .map((label) => label.trim())
        .filter(Boolean)
    )
  );

export default parseLabels;
