/**
 * Strips trailing separators: '/data/x' and '/data/x/' passed the duplicate
 * check as different folders, then collapsed to one entry in the context menu.
 *
 * A root keeps its separator. '/' is all there is of it, and 'C:' alone means
 * the current directory on that drive, which is another place than 'C:\'.
 */
export default function normalizeFolderPath(input: string): string {
  const path = input.trim();
  if (/^[a-zA-Z]:[\\/]$/.test(path)) return path;
  return path.replace(/[/\\]+$/, '') || path;
}
