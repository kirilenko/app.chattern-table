import { useCallback, useState } from 'react'
import { useRenderLog } from 'react-render-log'
import Box from '@mui/material/Box'
import type { fabric } from 'fabric'

import {
  addShape,
  Board,
  type BoardShape,
  type BoardTool,
  BoardToolbar,
} from '@/modules/board'

export const App = () => {
  const [tool, setTool] = useState<BoardTool>('select')
  const [canvas, setCanvas] = useState<fabric.Canvas | null>(null)
  useRenderLog('App', { details: { canvas, tool } })

  const handleAddShape = useCallback(
    (shape: BoardShape) => {
      if (!canvas) return
      setTool('select')
      addShape(canvas, shape)
    },
    [canvas],
  )

  return (
    <Box
      sx={{
        height: '100dvh',
        overflow: 'hidden',
        position: 'relative',
        width: '100vw',
      }}
    >
      <Board onReady={setCanvas} tool={tool} />
      <BoardToolbar
        onAddShape={handleAddShape}
        onToolChange={setTool}
        tool={tool}
      />
    </Box>
  )
}
