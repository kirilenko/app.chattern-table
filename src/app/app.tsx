import { useCallback, useEffect, useState } from 'react'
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
import { addTable, TableController } from '@/modules/fabric-table'
import { TablePicker } from '@/modules/table-ui'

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

  const handleAddTable = useCallback(
    (rows: number, cols: number) => {
      if (!canvas) return
      setTool('select')
      addTable(canvas, rows, cols)
    },
    [canvas],
  )

  // One controller per canvas: table mode, cursor, keyboard.
  useEffect(() => {
    if (!canvas) return
    const controller = new TableController(canvas)
    return () => controller.dispose()
  }, [canvas])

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
      >
        <TablePicker onPick={handleAddTable} />
      </BoardToolbar>
    </Box>
  )
}
