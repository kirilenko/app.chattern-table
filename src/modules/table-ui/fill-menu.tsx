import { memo, useState } from 'react'
import { useRenderLog } from 'react-render-log'
import FormatColorFillIcon from '@mui/icons-material/FormatColorFill'
import FormatColorResetIcon from '@mui/icons-material/FormatColorReset'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Popover from '@mui/material/Popover'
import Tooltip from '@mui/material/Tooltip'

import type { CellStyle } from '@/modules/table-model'

/** Soft fills that keep black text readable; `null` removes the fill. */
const FILLS = [
  '#fef3c7',
  '#dcfce7',
  '#dbeafe',
  '#fce7f3',
  '#ede9fe',
  '#f3f4f6',
  '#fee2e2',
  '#ccfbf1',
]

export type FillMenuProps = {
  /** Fill of the cursor cell: shown on the button and marked in the list. */
  current: CellStyle['fill']
  onChange: (patch: Partial<CellStyle>) => void
}

/** Fill of the selection; closes after a choice (one color at a time). */
export const FillMenu = memo(function FillMenu({
  current,
  onChange,
}: FillMenuProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  useRenderLog('FillMenu', { details: { anchor, current, onChange } })
  const choose = (fill: string | null) => {
    onChange({ fill })
    setAnchor(null)
  }

  return (
    <>
      <Tooltip title="Заливка">
        <IconButton
          aria-label="Заливка"
          onClick={(event) => setAnchor(event.currentTarget)}
          size="small"
        >
          <FormatColorFillIcon sx={{ color: current ?? undefined }} />
        </IconButton>
      </Tooltip>
      <Popover
        anchorEl={anchor}
        anchorOrigin={{ horizontal: 'left', vertical: 'bottom' }}
        onClose={() => setAnchor(null)}
        open={!!anchor}
        slotProps={{ paper: { sx: { display: 'flex', gap: 0.5, p: 1 } } }}
      >
        <Tooltip title="Без заливки">
          <IconButton
            aria-label="Без заливки"
            onClick={() => choose(null)}
            size="small"
          >
            <FormatColorResetIcon />
          </IconButton>
        </Tooltip>
        {FILLS.map((fill) => (
          <Box
            aria-label={`Заливка ${fill}`}
            component="button"
            key={fill}
            onClick={() => choose(fill)}
            sx={{
              bgcolor: fill,
              border: 1,
              borderColor: current === fill ? 'primary.main' : 'grey.300',
              borderRadius: 1,
              cursor: 'pointer',
              height: 28,
              width: 28,
            }}
          />
        ))}
      </Popover>
    </>
  )
})
