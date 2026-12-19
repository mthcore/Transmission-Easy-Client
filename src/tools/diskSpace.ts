export type DiskSpaceLevel = 'low' | 'critical';

/** In percent of the disk; 0 turns a level off */
export interface DiskSpaceLimits {
  diskLowPercent: number;
  diskCriticalPercent: number;
}

/**
 * How short of space a disk is. Undefined as well when the server does not give
 * its size, before Transmission 4.0: there is nothing to judge by then.
 */
export function diskSpaceLevel(
  available: number,
  total: number | undefined,
  { diskLowPercent, diskCriticalPercent }: DiskSpaceLimits
): DiskSpaceLevel | undefined {
  if (!total) return undefined;
  const percent = (available / total) * 100;
  if (percent < diskCriticalPercent) return 'critical';
  return percent < diskLowPercent ? 'low' : undefined;
}
