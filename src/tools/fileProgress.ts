/**
 * Truncated like the progress of a torrent: rounding made 99.96% read as a
 * finished '100%' while bytes were still missing.
 */
export function fileProgress(downloaded: number, size: number): number {
  if (size === 0) return 100;
  const percent = (downloaded * 100) / size;
  return percent >= 100 ? 100 : Math.trunc(percent * 10) / 10;
}

export function fileProgressStr(progress: number): string {
  return progress < 100 ? `${progress.toFixed(1)}%` : '100%';
}
