import { useCallback, useSyncExternalStore } from 'react'

import type {
  TableController,
  TableControllerState,
} from '@/modules/fabric-table'

const NO_TABLE: TableControllerState = {
  editing: false,
  model: null,
  selectedObject: null,
  selection: null,
  table: null,
}

/** Re-renders on every table-mode change (selection, model, editing) of the given controller. */
export const useTableState = (
  controller: TableController | null,
): TableControllerState => {
  const subscribe = useCallback(
    (listener: () => void) => controller?.subscribe(listener) ?? (() => {}),
    [controller],
  )
  return useSyncExternalStore(subscribe, () => controller?.state ?? NO_TABLE)
}
