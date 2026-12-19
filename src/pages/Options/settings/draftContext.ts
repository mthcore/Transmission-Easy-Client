import { createContext, useContext } from 'react';
import type SettingsDraft from './SettingsDraft';

export const DraftContext = createContext<SettingsDraft | undefined>(undefined);

export function useDraft(): SettingsDraft {
  const draft = useContext(DraftContext);
  if (!draft) throw new Error('useDraft must be used within DraftContext.Provider');
  return draft;
}

export interface RowIds {
  /** Goes on the row's main control, so its label names it and toggles it */
  control: string;
  label: string;
  /** The description, or the error that replaces it */
  hint: string;
}

export const RowContext = createContext<RowIds | undefined>(undefined);

export function useRow(): RowIds {
  const ids = useContext(RowContext);
  if (!ids) throw new Error('useRow must be used within a settings row');
  return ids;
}
