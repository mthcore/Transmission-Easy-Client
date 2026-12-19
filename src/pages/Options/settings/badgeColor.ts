/** '217,30,53,0.4' as stored -> '#d91e35' for a colour input */
export function badgeToHex(stored: string): string {
  const channels = stored.split(',').slice(0, 3);
  while (channels.length < 3) channels.push('0');
  const pairs = channels.map((channel) => {
    const value = Math.min(255, Math.max(0, parseInt(channel, 10) || 0));
    return value.toString(16).padStart(2, '0');
  });
  return `#${pairs.join('')}`;
}

/** Writes a picked colour back, keeping the stored alpha: the input only edits RGB */
export function hexToBadge(hex: string, stored: string): string {
  const alpha = parseFloat(stored.split(',')[3]);
  const channels = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
  return [...channels, Number.isFinite(alpha) ? alpha : 1].join(',');
}
