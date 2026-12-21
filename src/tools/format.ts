import { filesize } from 'filesize';
import { getMessageList } from './i18n';

const UNITS = ['B', 'kB', 'MB', 'GB', 'TB', 'PB', 'EB'];
const sizeList = () => getMessageList('sizeList', UNITS);
const sizePsList = () =>
  getMessageList(
    'sizePsList',
    UNITS.map((unit) => `${unit}/s`)
  );

/**
 * The unit the daemon's own speed limits are expressed in. Taken from the
 * localised unit list rather than hard-coded, so a field labelled with it
 * matches the speeds displayed everywhere else.
 */
export const kilobytesPerSecond = (): string => sizePsList()[1];
export const megabytesPerSecond = (): string => sizePsList()[2];

export const formatBytes = (bytes: number): string => {
  return filesize(bytes, { fullform: true, fullforms: sizeList() }) as string;
};

export const formatSpeed = (bytes: number): string => {
  return filesize(bytes, { fullform: true, fullforms: sizePsList() }) as string;
};

export function speedToStr(speed: number): string {
  if (!Number.isFinite(speed)) {
    return '';
  }
  return formatSpeed(speed);
}
