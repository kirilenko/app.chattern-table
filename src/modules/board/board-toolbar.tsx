import type { ReactElement, ReactNode } from 'react'
import CircleOutlinedIcon from '@mui/icons-material/CircleOutlined'
import CreateIcon from '@mui/icons-material/Create'
import CropSquareIcon from '@mui/icons-material/CropSquare'
import NearMeOutlinedIcon from '@mui/icons-material/NearMeOutlined'
import TitleIcon from '@mui/icons-material/Title'
import Divider from '@mui/material/Divider'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Tooltip from '@mui/material/Tooltip'

import type { BoardShape, BoardTool } from './tools'

export type BoardToolbarProps = {
  /** Extra controls from other modules (e.g. "insert table"), rendered after the board's own tools.
   * An element, not any ReactNode, so `children && …` cannot leak a `0` or `''` into the toolbar. */
  children?: ReactElement
  onAddShape: (shape: BoardShape) => void
  onToolChange: (tool: BoardTool) => void
  tool: BoardTool
}

const SHAPES: { icon: ReactNode; label: string; shape: BoardShape }[] = [
  { icon: <CropSquareIcon />, label: 'Прямоугольник', shape: 'rect' },
  { icon: <CircleOutlinedIcon />, label: 'Эллипс', shape: 'ellipse' },
  { icon: <TitleIcon />, label: 'Текст', shape: 'text' },
]

export const BoardToolbar = ({
  children,
  onAddShape,
  onToolChange,
  tool,
}: BoardToolbarProps) => (
  <Paper
    elevation={3}
    sx={{
      alignItems: 'center',
      display: 'flex',
      gap: 0.5,
      left: 16,
      p: 0.5,
      position: 'absolute',
      top: 16,
    }}
  >
    <ToggleButtonGroup
      exclusive
      onChange={(_, value: BoardTool | null) => {
        if (value) onToolChange(value)
      }}
      size="small"
      value={tool}
    >
      <ToggleButton aria-label="Выделение" value="select">
        <Tooltip title="Выделение">
          <NearMeOutlinedIcon />
        </Tooltip>
      </ToggleButton>
      <ToggleButton aria-label="Карандаш" value="pen">
        <Tooltip title="Карандаш">
          <CreateIcon />
        </Tooltip>
      </ToggleButton>
    </ToggleButtonGroup>
    <Divider flexItem orientation="vertical" />
    {SHAPES.map(({ icon, label, shape }) => (
      <Tooltip key={shape} title={label}>
        <IconButton aria-label={label} onClick={() => onAddShape(shape)}>
          {icon}
        </IconButton>
      </Tooltip>
    ))}
    {children && <Divider flexItem orientation="vertical" />}
    {children}
  </Paper>
)
