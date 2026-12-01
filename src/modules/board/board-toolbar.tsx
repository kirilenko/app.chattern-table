import { memo, type ReactNode } from 'react'
import { useRenderLog } from 'react-render-log'
import AddPhotoAlternateOutlinedIcon from '@mui/icons-material/AddPhotoAlternateOutlined'
import CircleOutlinedIcon from '@mui/icons-material/CircleOutlined'
import CreateIcon from '@mui/icons-material/Create'
import CropSquareIcon from '@mui/icons-material/CropSquare'
import NearMeOutlinedIcon from '@mui/icons-material/NearMeOutlined'
import TitleIcon from '@mui/icons-material/Title'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Tooltip from '@mui/material/Tooltip'

import type { BoardShape, BoardTool } from './tools'

export type BoardToolbarProps = {
  /** Extra controls from other modules (e.g. "insert table"), rendered after the board's own tools. */
  children?: ReactNode
  /** An image file picked by the user, to put on the board. */
  onAddImage: (file: File) => void
  onAddShape: (shape: BoardShape) => void
  onToolChange: (tool: BoardTool) => void
  tool: BoardTool
}

type ToolbarButton = {
  icon: ReactNode
  label: string
  onClick: () => void
  /** Set for tools (select, pen): the active one is highlighted. Shapes are one-off actions. */
  pressed?: boolean
}

export const BoardToolbar = memo(function BoardToolbar({
  children,
  onAddImage,
  onAddShape,
  onToolChange,
  tool,
}: BoardToolbarProps) {
  useRenderLog('BoardToolbar', {
    details: { children, onAddImage, onAddShape, onToolChange, tool },
  })
  const buttons: ToolbarButton[] = [
    {
      icon: <NearMeOutlinedIcon />,
      label: 'Выделение',
      onClick: () => onToolChange('select'),
      pressed: tool === 'select',
    },
    {
      icon: <CreateIcon />,
      label: 'Карандаш',
      onClick: () => onToolChange('pen'),
      pressed: tool === 'pen',
    },
    {
      icon: <CropSquareIcon />,
      label: 'Прямоугольник',
      onClick: () => onAddShape('rect'),
    },
    {
      icon: <CircleOutlinedIcon />,
      label: 'Эллипс',
      onClick: () => onAddShape('ellipse'),
    },
    { icon: <TitleIcon />, label: 'Текст', onClick: () => onAddShape('text') },
  ]

  return (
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
      {buttons.map(({ icon, label, onClick, pressed }) => (
        <Tooltip key={label} title={label}>
          <IconButton
            aria-label={label}
            aria-pressed={pressed}
            color={pressed ? 'primary' : 'default'}
            onClick={onClick}
          >
            {icon}
          </IconButton>
        </Tooltip>
      ))}
      <Tooltip title="Картинка">
        {/* A label opens the native file picker (works on tablets too). */}
        <IconButton aria-label="Картинка" component="label">
          <AddPhotoAlternateOutlinedIcon />
          <input
            accept="image/*"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) onAddImage(file)
              // Allows picking the same file again.
              event.target.value = ''
            }}
            type="file"
          />
        </IconButton>
      </Tooltip>
      {children}
    </Paper>
  )
})
