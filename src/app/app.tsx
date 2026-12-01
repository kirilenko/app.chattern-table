import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
  // Handlers read the canvas from a ref, so they keep one identity and memoized children do not re-render
  // when the canvas appears.
  const canvasRef = useRef<fabric.Canvas | null>(null)
  useRenderLog('App', { details: { canvas, tool } })

  const handleReady = useCallback((next: fabric.Canvas | null) => {
    canvasRef.current = next
    setCanvas(next)
  }, [])

  const handleAddShape = useCallback((shape: BoardShape) => {
    if (!canvasRef.current) return
    setTool('select')
    addShape(canvasRef.current, shape)
  }, [])

  const handleAddTable = useCallback((rows: number, cols: number) => {
    if (!canvasRef.current) return
    setTool('select')
    addTable(canvasRef.current, rows, cols)
  }, [])

  // Same element between renders, so the toolbar's memo is not broken by `children`.
  const extraTools = useMemo(
    () => <TablePicker onPick={handleAddTable} />,
    [handleAddTable],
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
      <Board onReady={handleReady} tool={tool} />
      <BoardToolbar
        onAddShape={handleAddShape}
        onToolChange={setTool}
        tool={tool}
      >
        {extraTools}
      </BoardToolbar>
    </Box>
  )
}
