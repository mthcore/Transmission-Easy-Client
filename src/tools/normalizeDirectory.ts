/**
 * Compare-ready form of a daemon path: without trailing separators, so
 * "/data/films/" and "/data/films" are one destination. A bare root keeps its
 * separator, and nothing else is touched: paths are the daemon's (often a
 * Docker container's), and only it knows whether they are case-sensitive.
 */
const normalizeDirectory = (path: string): string => path.replace(/[/\\]+$/, '') || path;

export default normalizeDirectory;
