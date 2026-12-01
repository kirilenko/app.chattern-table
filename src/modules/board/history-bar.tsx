import { memo, type ReactNode, useCallback, useSyncExternalStore } from 'react'
import { useRenderLog } from 'react-render-log'
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import FileUploadOutlinedIcon from '@mui/icons-material/FileUploadOutlined'
import RedoIcon from '@mui/icons-material/Redo'
import UndoIcon from '@mui/icons-material/Undo'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Tooltip from '@mui/material/Tooltip'

import type { BoardHistory, HistoryState } from './history'
import { downloadJson, pickJsonFile } from './json-file'

const NO_HISTORY: HistoryState = { canRedo: false, canUndo: false }

export type HistoryBarProps = {
  history: BoardHistory | null
}

const useHistoryState = (history: BoardHistory | null): HistoryState => {
  const subscribe = useCallback(
    (listener: () => void) => history?.subscribe(listener) ?? (() => {}),
    [history],
  )
  return useSyncExternalStore(subscribe, () => history?.state ?? NO_HISTORY)
}

const isMac =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const MOD = isMac ? '⌘' : 'Ctrl+'

type Button = {
  disabled?: boolean
  icon: ReactNode
  label: string
  onClick: () => void
}

/** Undo/redo and the board as a JSON file (the same JSON as `canvas.toJSON()`). */
export const HistoryBar = memo(function HistoryBar({
  history,
}: HistoryBarProps) {
  const { canRedo, canUndo } = useHistoryState(history)
  useRenderLog('HistoryBar', { details: { canRedo, canUndo, history } })
  if (!history) return null

  const buttons: Button[] = [
    {
      disabled: !canUndo,
      icon: <UndoIcon />,
      label: `Отменить (${MOD}Z)`,
      onClick: () => history.undo(),
    },
    {
      disabled: !canRedo,
      icon: <RedoIcon />,
      label: `Повторить (${MOD}Shift+Z)`,
      onClick: () => history.redo(),
    },
    {
      icon: <FileDownloadOutlinedIcon />,
      label: 'Скачать JSON',
      onClick: () => downloadJson(history.toJSON()),
    },
    {
      icon: <FileUploadOutlinedIcon />,
      label: 'Загрузить JSON',
      onClick: () => {
        void pickJsonFile().then((json) => {
          if (json) history.load(json)
        })
      },
    },
  ]

  return (
    <Paper
      elevation={3}
      sx={{
        display: 'flex',
        gap: 0.5,
        p: 0.5,
        position: 'absolute',
        right: 16,
        top: 16,
      }}
    >
      {buttons.map(({ disabled, icon, label, onClick }) => (
        <Tooltip key={label} title={label}>
          {/* A disabled button gets no pointer events; the span keeps the tooltip working. */}
          <span>
            <IconButton
              aria-label={label}
              disabled={disabled}
              onClick={onClick}
            >
              {icon}
            </IconButton>
          </span>
        </Tooltip>
      ))}
    </Paper>
  )
})
