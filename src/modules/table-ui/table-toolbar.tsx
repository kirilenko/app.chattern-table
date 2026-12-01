import { memo, type ReactNode, useCallback, useState } from 'react'
import { useRenderLog } from 'react-render-log'
import AddPhotoAlternateOutlinedIcon from '@mui/icons-material/AddPhotoAlternateOutlined'
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown'
import CallMergeIcon from '@mui/icons-material/CallMerge'
import CallSplitIcon from '@mui/icons-material/CallSplit'
import DeleteOutlineOutlinedIcon from '@mui/icons-material/DeleteOutlineOutlined'
import FormatAlignCenterIcon from '@mui/icons-material/FormatAlignCenter'
import FormatAlignLeftIcon from '@mui/icons-material/FormatAlignLeft'
import FormatAlignRightIcon from '@mui/icons-material/FormatAlignRight'
import FormatColorFillIcon from '@mui/icons-material/FormatColorFill'
import FormatColorResetIcon from '@mui/icons-material/FormatColorReset'
import OpenInNewOutlinedIcon from '@mui/icons-material/OpenInNewOutlined'
import VerticalAlignBottomIcon from '@mui/icons-material/VerticalAlignBottom'
import VerticalAlignCenterIcon from '@mui/icons-material/VerticalAlignCenter'
import VerticalAlignTopIcon from '@mui/icons-material/VerticalAlignTop'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Divider from '@mui/material/Divider'
import IconButton from '@mui/material/IconButton'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import Paper from '@mui/material/Paper'
import Popover from '@mui/material/Popover'
import Tooltip from '@mui/material/Tooltip'

import type { TableController } from '@/modules/fabric-table'
import {
  canDeleteLines,
  canMerge,
  canUnmerge,
  type CellStyle,
  getCell,
  rangeSize,
} from '@/modules/table-model'

import { FontMenu } from './font-menu'
import { useTableState } from './use-table-state'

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

type StyleButton = {
  icon: ReactNode
  label: string
  patch: Partial<CellStyle>
}

const ALIGN_BUTTONS: StyleButton[] = [
  {
    icon: <FormatAlignLeftIcon />,
    label: 'По левому краю',
    patch: { align: 'left' },
  },
  {
    icon: <FormatAlignCenterIcon />,
    label: 'По центру',
    patch: { align: 'center' },
  },
  {
    icon: <FormatAlignRightIcon />,
    label: 'По правому краю',
    patch: { align: 'right' },
  },
]

const VALIGN_BUTTONS: StyleButton[] = [
  {
    icon: <VerticalAlignTopIcon />,
    label: 'По верху',
    patch: { valign: 'top' },
  },
  {
    icon: <VerticalAlignCenterIcon />,
    label: 'По середине',
    patch: { valign: 'middle' },
  },
  {
    icon: <VerticalAlignBottomIcon />,
    label: 'По низу',
    patch: { valign: 'bottom' },
  },
]

export type TableToolbarProps = {
  controller: TableController | null
}

type MenuItemSpec = { disabled?: boolean; label: string; onClick: () => void }

const DropdownMenu = ({
  items,
  label,
}: {
  items: MenuItemSpec[]
  label: string
}) => {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return (
    <>
      <Button
        color="inherit"
        endIcon={<ArrowDropDownIcon />}
        onClick={(event) => setAnchor(event.currentTarget)}
        size="small"
        sx={{ textTransform: 'none' }}
      >
        {label}
      </Button>
      <Menu anchorEl={anchor} onClose={() => setAnchor(null)} open={!!anchor}>
        {items.map((item) => (
          <MenuItem
            disabled={item.disabled}
            key={item.label}
            onClick={() => {
              item.onClick()
              setAnchor(null)
            }}
          >
            {item.label}
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}

/**
 * Actions for the table in table mode. Pressing one while typing first saves the text. Shown at the top of the screen, so it never covers the table
 * and stays in one place on a tablet. Everything acts on the selection: a cell, a range, a row, a column.
 */
export const TableToolbar = memo(function TableToolbar({
  controller,
}: TableToolbarProps) {
  const { editing, model, selectedObject, selection, table } =
    useTableState(controller)
  const [fillAnchor, setFillAnchor] = useState<HTMLElement | null>(null)
  const handleFontChange = useCallback(
    (patch: Partial<CellStyle>) => controller?.setStyle(patch),
    [controller],
  )
  useRenderLog('TableToolbar', {
    details: { controller, editing, model, selectedObject, selection, table },
  })

  if (!controller || !table || !model || !selection) return null

  const { cursor, range } = selection
  const current = getCell(model, cursor)
  const size = rangeSize(range)

  const styleButton = ({ icon, label, patch }: StyleButton) => {
    const active = Object.entries(patch).every(
      ([key, value]) => current[key as keyof CellStyle] === value,
    )
    return (
      <Tooltip key={label} title={label}>
        <IconButton
          aria-label={label}
          aria-pressed={active}
          color={active ? 'primary' : 'default'}
          onClick={() => controller.setStyle(patch)}
          size="small"
        >
          {icon}
        </IconButton>
      </Tooltip>
    )
  }

  return (
    <Paper
      elevation={3}
      sx={{
        alignItems: 'center',
        display: 'flex',
        flexWrap: 'wrap',
        gap: 0.5,
        left: '50%',
        maxWidth: 'calc(100vw - 32px)',
        p: 0.5,
        position: 'absolute',
        top: 72,
        transform: 'translateX(-50%)',
        // `left: 50%` leaves half of the screen as the available width; without this the toolbar wraps early.
        width: 'max-content',
      }}
    >
      {ALIGN_BUTTONS.map(styleButton)}
      <Divider flexItem orientation="vertical" />
      {VALIGN_BUTTONS.map(styleButton)}
      <Divider flexItem orientation="vertical" />
      <FontMenu current={current} onChange={handleFontChange} />
      <Tooltip title="Заливка">
        <IconButton
          aria-label="Заливка"
          onClick={(event) => setFillAnchor(event.currentTarget)}
          size="small"
        >
          <FormatColorFillIcon sx={{ color: current.fill ?? undefined }} />
        </IconButton>
      </Tooltip>
      <Popover
        anchorEl={fillAnchor}
        anchorOrigin={{ horizontal: 'left', vertical: 'bottom' }}
        onClose={() => setFillAnchor(null)}
        open={!!fillAnchor}
        slotProps={{ paper: { sx: { display: 'flex', gap: 0.5, p: 1 } } }}
      >
        <Tooltip title="Без заливки">
          <IconButton
            aria-label="Без заливки"
            onClick={() => {
              controller.setStyle({ fill: null })
              setFillAnchor(null)
            }}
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
            onClick={() => {
              controller.setStyle({ fill })
              setFillAnchor(null)
            }}
            sx={{
              bgcolor: fill,
              border: 1,
              borderColor: current.fill === fill ? 'primary.main' : 'grey.300',
              borderRadius: 1,
              cursor: 'pointer',
              height: 28,
              width: 28,
            }}
          />
        ))}
      </Popover>
      {selectedObject && (
        <>
          <Tooltip title="Вынести на доску">
            <IconButton
              aria-label="Вынести на доску"
              color="primary"
              onClick={() => controller.moveSelectedObjectToBoard()}
              size="small"
            >
              <OpenInNewOutlinedIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title="Удалить объект (Delete)">
            <IconButton
              aria-label="Удалить объект"
              color="primary"
              onClick={() => controller.removeSelectedObject()}
              size="small"
            >
              <DeleteOutlineOutlinedIcon />
            </IconButton>
          </Tooltip>
        </>
      )}
      <Tooltip title="Картинка в клетку">
        <IconButton
          aria-label="Картинка в клетку"
          component="label"
          size="small"
        >
          <AddPhotoAlternateOutlinedIcon />
          <input
            accept="image/*"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) controller.insertImage(file)
              event.target.value = ''
            }}
            type="file"
          />
        </IconButton>
      </Tooltip>
      <Divider flexItem orientation="vertical" />
      <DropdownMenu
        items={[
          {
            label: 'Вставить строку выше',
            onClick: () => controller.insertRow('above'),
          },
          {
            label: 'Вставить строку ниже',
            onClick: () => controller.insertRow('below'),
          },
          {
            disabled: !canDeleteLines(model, 'row', size.rows),
            label:
              size.rows > 1
                ? `Удалить строки (${size.rows})`
                : 'Удалить строку',
            onClick: () => controller.deleteRows(),
          },
        ]}
        label="Строки"
      />
      <DropdownMenu
        items={[
          {
            label: 'Вставить столбец слева',
            onClick: () => controller.insertColumn('left'),
          },
          {
            label: 'Вставить столбец справа',
            onClick: () => controller.insertColumn('right'),
          },
          {
            disabled: !canDeleteLines(model, 'col', size.cols),
            label:
              size.cols > 1
                ? `Удалить столбцы (${size.cols})`
                : 'Удалить столбец',
            onClick: () => controller.deleteColumns(),
          },
        ]}
        label="Столбцы"
      />
      <Divider flexItem orientation="vertical" />
      <Tooltip title="Объединить ячейки">
        <span>
          <IconButton
            aria-label="Объединить ячейки"
            disabled={!canMerge(model, range)}
            onClick={() => controller.merge()}
            size="small"
          >
            <CallMergeIcon />
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title="Разъединить">
        <span>
          <IconButton
            aria-label="Разъединить"
            disabled={!canUnmerge(model, range)}
            onClick={() => controller.unmerge()}
            size="small"
          >
            <CallSplitIcon />
          </IconButton>
        </span>
      </Tooltip>
      <Divider flexItem orientation="vertical" />
      <Button
        onClick={() => controller.exit()}
        size="small"
        sx={{ textTransform: 'none' }}
        variant="contained"
      >
        Готово
      </Button>
    </Paper>
  )
})
