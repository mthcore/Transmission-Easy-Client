type BadgeColor = [number, number, number, number];

/**
 * '217,30,53,0.4' as stored -> what the browser takes. A value missing its
 * alpha, or mangled in a backup, would make the browser throw: whatever does
 * not read as a number counts as 0, a missing alpha as opaque.
 */
export function badgeColorOf(stored: string): BadgeColor {
  const parts = stored.split(',');
  const [red, green, blue] = [0, 1, 2].map((index) => {
    const value = Math.round(Number.parseFloat(parts[index]));
    return Number.isFinite(value) ? Math.min(255, Math.max(0, value)) : 0;
  });
  const alpha = Number.parseFloat(parts[3]);
  // At least a little, so that the badge is always visible
  const opacity = Number.isFinite(alpha) ? Math.min(1, Math.max(alpha, 0.1)) : 1;
  return [red, green, blue, Math.round(255 * opacity)];
}
