import { memo, type ReactNode, useCallback } from 'react'
import { useRenderLog } from 'react-render-log'
import AddPhotoAlternateOutlinedIcon from '@mui/icons-material/AddPhotoAlternateOutlined'
import CallMergeIcon from '@mui/icons-material/CallMerge'
import CallSplitIcon from '@mui/icons-material/CallSplit'
import DeleteOutlineOutlinedIcon from '@mui/icons-material/DeleteOutlineOutlined'
import FormatAlignCenterIcon from '@mui/icons-material/FormatAlignCenter'
import FormatAlignLeftIcon from '@mui/icons-material/FormatAlignLeft'
import FormatAlignRightIcon from '@mui/icons-material/FormatAlignRight'
import OpenInNewOutlinedIcon from '@mui/icons-material/OpenInNewOutlined'
import VerticalAlignBottomIcon from '@mui/icons-material/VerticalAlignBottom'
import VerticalAlignCenterIcon from '@mui/icons-material/VerticalAlignCenter'
import VerticalAlignTopIcon from '@mui/icons-material/VerticalAlignTop'
import Button from '@mui/material/Button'
import Divider from '@mui/material/Divider'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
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

import { DropdownMenu } from './dropdown-menu'
import { FillMenu } from './fill-menu'
import { FontMenu } from './font-menu'
import { useTableState } from './use-table-state'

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

/**
 * Actions for the table in table mode. Pressing one while typing first saves the text. Shown at the top
 * of the screen, so it never covers the table and stays in one place on a tablet. Everything acts on the
 * selection: a cell, a range, a row, a column.
 */
export const TableToolbar = memo(function TableToolbar({
  controller,
}: TableToolbarProps) {
  const { editing, model, selectedObject, selection, table } =
    useTableState(controller)
  const handleStyleChange = useCallback(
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
        justifyContent: 'center',
        p: 0.5,
      }}
    >
      {ALIGN_BUTTONS.map(styleButton)}
      <Divider flexItem orientation="vertical" />
      {VALIGN_BUTTONS.map(styleButton)}
      <Divider flexItem orientation="vertical" />
      <FontMenu current={current} onChange={handleStyleChange} />
      <FillMenu current={current.fill} onChange={handleStyleChange} />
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
