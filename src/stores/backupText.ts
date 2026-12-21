import { storageGet } from '../tools/chromeStorage';
import { migrateConfig } from '../tools/loadConfig';
import { BACKUP_EXCLUDE_KEYS, sanitizeRestoreConfig } from './backupSanitize';

interface StorageData {
  configVersion?: number;
  [key: string]: unknown;
}

/** What is in storage, without the local-only keys a backup must not carry */
export async function readBackup(): Promise<string> {
  const raw: StorageData = await storageGet(null);
  for (const key of Object.keys(raw)) {
    // Background bookkeeping is '_'-prefixed and can be large: the
    // completion-notify record holds every torrent hash on the server
    if (BACKUP_EXCLUDE_KEYS.includes(key) || key.startsWith('_')) delete raw[key];
  }
  return JSON.stringify(raw, null, 2);
}

/** A backup as typed, pasted or kept online, down to the keys that may enter storage */
export function parseBackup(text: string) {
  const parsed = JSON.parse(text);
  // Older backups may still hold the local-only keys
  for (const key of BACKUP_EXCLUDE_KEYS) delete parsed[key];
  const config: StorageData = { configVersion: 1, ...parsed };
  if (config.configVersion !== 2) {
    config.configVersion = 2;
    migrateConfig(config as Record<string, unknown>, config as Record<string, unknown>);
  }
  return sanitizeRestoreConfig(config as Record<string, unknown>);
}
