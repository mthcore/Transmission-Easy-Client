/**
 * A seed time limit: stop a finished torrent of a tracker once it has seeded
 * for `hours`. Transmission has ratio and idle limits but none on time, which
 * is what private trackers usually ask for.
 */
export interface SeedTimeRule {
  /** Tracker host, lower case; also covers its subdomains */
  tracker: string;
  hours: number;
  enabled: boolean;
}
