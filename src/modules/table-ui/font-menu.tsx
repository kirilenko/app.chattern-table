import { memo, type ReactNode, useState } from 'react'
import { useRenderLog } from 'react-render-log'
import FormatBoldIcon from '@mui/icons-material/FormatBold'
import FormatColorResetIcon from '@mui/icons-material/FormatColorReset'
import FormatItalicIcon from '@mui/icons-material/FormatItalic'
import FormatUnderlinedIcon from '@mui/icons-material/FormatUnderlined'
import TextFormatIcon from '@mui/icons-material/TextFormat'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Popover from '@mui/material/Popover'
import Tooltip from '@mui/material/Tooltip'

import type { CellStyle } from '@/modules/table-model'

/** Matches the table's default font size (FONT_SIZE in fabric-table). */
const DEFAULT_SIZE = 16
const SIZES = [12, 14, 16, 20, 24, 32]

/** Text colors that stay readable on white and on the soft fills. */
const COLORS = [
  '#dc2626',
  '#ea580c',
  '#ca8a04',
  '#16a34a',
  '#2563eb',
  '#7c3aed',
  '#db2777',
  '#6b7280',
]

type Toggle = {
  icon: ReactNode
  key: 'bold' | 'italic' | 'underline'
  label: string
}

const TOGGLES: Toggle[] = [
  { icon: <FormatBoldIcon />, key: 'bold', label: 'Жирный' },
  { icon: <FormatItalicIcon />, key: 'italic', label: 'Курсив' },
  { icon: <FormatUnderlinedIcon />, key: 'underline', label: 'Подчёркнутый' },
]

export type FontMenuProps = {
  /** Style of the cursor cell: shows which options are on. */
  current: CellStyle
  onChange: (patch: Partial<CellStyle>) => void
}

/**
 * Font of the selection, the whole cell text (single characters are out of scope). Stays open after
 * a choice: setting bold and a color is usually done together.
 */
export const FontMenu = memo(function FontMenu({
  current,
  onChange,
}: FontMenuProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  useRenderLog('FontMenu', { details: { anchor, current, onChange } })
  const size = current.fontSize ?? DEFAULT_SIZE

  return (
    <>
      <Tooltip title="Шрифт">
        <IconButton
          aria-label="Шрифт"
          onClick={(event) => setAnchor(event.currentTarget)}
          size="small"
        >
          <TextFormatIcon sx={{ color: current.color ?? undefined }} />
        </IconButton>
      </Tooltip>
      <Popover
        anchorEl={anchor}
        anchorOrigin={{ horizontal: 'left', vertical: 'bottom' }}
        onClose={() => setAnchor(null)}
        open={!!anchor}
        slotProps={{
          paper: {
            sx: { display: 'flex', flexDirection: 'column', gap: 1, p: 1 },
          },
        }}
      >
        <Box sx={{ display: 'flex', gap: 0.5 }}>
          {TOGGLES.map(({ icon, key, label }) => {
            const active = !!current[key]
            return (
              <Tooltip key={key} title={label}>
                <IconButton
                  aria-label={label}
                  aria-pressed={active}
                  color={active ? 'primary' : 'default'}
                  onClick={() => onChange({ [key]: !active })}
                  size="small"
                >
                  {icon}
                </IconButton>
              </Tooltip>
            )
          })}
        </Box>
        <Box sx={{ display: 'flex', gap: 0.5 }}>
          {SIZES.map((value) => (
            <Button
              aria-label={`Размер ${value}`}
              aria-pressed={value === size}
              key={value}
              onClick={() =>
                onChange({
                  fontSize: value === DEFAULT_SIZE ? undefined : value,
                })
              }
              size="small"
              sx={{ minWidth: 36, px: 0.5 }}
              variant={value === size ? 'contained' : 'text'}
            >
              {value}
            </Button>
          ))}
        </Box>
        <Box sx={{ alignItems: 'center', display: 'flex', gap: 0.5 }}>
          <Tooltip title="Цвет по умолчанию">
            <IconButton
              aria-label="Цвет по умолчанию"
              onClick={() => onChange({ color: null })}
              size="small"
            >
              <FormatColorResetIcon />
            </IconButton>
          </Tooltip>
          {COLORS.map((color) => (
            <Box
              aria-label={`Цвет текста ${color}`}
              component="button"
              key={color}
              onClick={() => onChange({ color })}
              sx={{
                bgcolor: color,
                border: 2,
                borderColor:
                  current.color === color ? 'grey.900' : 'transparent',
                borderRadius: '50%',
                cursor: 'pointer',
                height: 24,
                width: 24,
              }}
            />
          ))}
        </Box>
      </Popover>
    </>
  )
})
