import type { ISettingsStore } from '../stores/ClientStore';

/** The limits of the footer: one per direction, each with its temporary twin */
export type SpeedType = 'download' | 'upload';

type Values = Pick<
  ISettingsStore,
  'downloadSpeedLimit' | 'uploadSpeedLimit' | 'altDownloadSpeedLimit' | 'altUploadSpeedLimit'
>;
type Setter = (speed: number) => Promise<unknown>;
type Setters = Record<
  | 'setDownloadSpeedLimit'
  | 'setUploadSpeedLimit'
  | 'setAltDownloadSpeedLimit'
  | 'setAltUploadSpeedLimit',
  Setter
>;

/** kB/s, as every limit of the daemon */
export const SPEED_PRESETS = [50, 100, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000];

export function getSpeedLimit(settings: Values, type: SpeedType, isAlt: boolean): number {
  if (type === 'download') {
    return isAlt ? settings.altDownloadSpeedLimit : settings.downloadSpeedLimit;
  }
  return isAlt ? settings.altUploadSpeedLimit : settings.uploadSpeedLimit;
}

export function setSpeedLimit(client: Setters, type: SpeedType, isAlt: boolean, speed: number) {
  if (type === 'download') {
    return isAlt ? client.setAltDownloadSpeedLimit(speed) : client.setDownloadSpeedLimit(speed);
  }
  return isAlt ? client.setAltUploadSpeedLimit(speed) : client.setUploadSpeedLimit(speed);
}

/**
 * The speeds to choose from, with the current one in its place. Never 0: to the
 * daemon that is not "no limit" but a limit that stalls every transfer.
 */
export function getSpeedChoices(current: number): number[] {
  if (!(current > 0) || SPEED_PRESETS.includes(current)) return SPEED_PRESETS;
  return [...SPEED_PRESETS, current].sort((a, b) => a - b);
}
