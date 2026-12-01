import { type MouseEvent, useState } from 'react'
import { useRenderLog } from 'react-render-log'
import TableChartOutlinedIcon from '@mui/icons-material/TableChartOutlined'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Popover from '@mui/material/Popover'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'

const MAX_ROWS = 8
const MAX_COLS = 10
const CELL = 22
const GAP = 3

export type TablePickerProps = {
  onPick: (rows: number, cols: number) => void
}

type Size = { cols: number; rows: number }

/** Size under the pointer, 1-based; the grid cell at the pointer is included. */
const sizeAt = (event: MouseEvent<HTMLElement>): Size => {
  const rect = event.currentTarget.getBoundingClientRect()
  const step = CELL + GAP
  const clamp = (value: number, max: number) =>
    Math.min(max, Math.max(1, Math.floor(value / step) + 1))
  return {
    cols: clamp(event.clientX - rect.left, MAX_COLS),
    rows: clamp(event.clientY - rect.top, MAX_ROWS),
  }
}

/** "Insert table" button: hover (or drag a finger) over the grid to choose the size, click to create. */
export const TablePicker = ({ onPick }: TablePickerProps) => {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [size, setSize] = useState<Size>({ cols: 3, rows: 3 })
  useRenderLog('TablePicker', { details: { anchor, onPick, size } })

  const close = () => setAnchor(null)
  // Keep the same object while the pointer stays over the same grid cell: no re-render.
  const updateSize = (next: Size) =>
    setSize((prev) =>
      prev.rows === next.rows && prev.cols === next.cols ? prev : next,
    )

  return (
    <>
      <Tooltip title="Таблица">
        <IconButton
          aria-label="Таблица"
          onClick={(event) => setAnchor(event.currentTarget)}
        >
          <TableChartOutlinedIcon />
        </IconButton>
      </Tooltip>
      <Popover
        anchorEl={anchor}
        anchorOrigin={{ horizontal: 'left', vertical: 'bottom' }}
        onClose={close}
        open={!!anchor}
        slotProps={{ paper: { sx: { p: 1.5 } } }}
      >
        <Typography sx={{ mb: 1 }} variant="body2">
          Таблица {size.rows} × {size.cols}
        </Typography>
        <Box
          aria-label={`Вставить таблицу ${size.rows} на ${size.cols}`}
          onClick={(event) => {
            // The size under the click itself: a tap on a tablet sends no pointer moves before it.
            const picked = sizeAt(event)
            onPick(picked.rows, picked.cols)
            close()
          }}
          onPointerDown={(event) => updateSize(sizeAt(event))}
          onPointerMove={(event) => updateSize(sizeAt(event))}
          role="button"
          sx={{
            cursor: 'pointer',
            display: 'grid',
            gap: `${GAP}px`,
            gridTemplateColumns: `repeat(${MAX_COLS}, ${CELL}px)`,
            touchAction: 'none',
          }}
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              onPick(size.rows, size.cols)
              close()
            }
          }}
        >
          {Array.from({ length: MAX_ROWS * MAX_COLS }, (_, index) => {
            const row = Math.floor(index / MAX_COLS) + 1
            const col = (index % MAX_COLS) + 1
            const active = row <= size.rows && col <= size.cols
            return (
              <Box
                key={index}
                sx={{
                  bgcolor: active ? 'primary.light' : 'grey.100',
                  border: 1,
                  borderColor: active ? 'primary.main' : 'grey.300',
                  borderRadius: 0.5,
                  height: CELL,
                  width: CELL,
                }}
              />
            )
          })}
        </Box>
      </Popover>
    </>
  )
}
