import { useCallback, useMemo, useRef, useState } from 'react'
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
import { createTable } from '@/modules/table-model'
import { TablePicker, TableToolbar } from '@/modules/table-ui'

export const App = () => {
  const [tool, setTool] = useState<BoardTool>('select')
  // One controller per canvas (table mode, cursor, keyboard), created when the board is ready.
  const [controller, setController] = useState<TableController | null>(null)
  // Handlers read the canvas from a ref, so they keep one identity and memoized children do not re-render
  // when the canvas appears.
  const canvasRef = useRef<fabric.Canvas | null>(null)
  const controllerRef = useRef<TableController | null>(null)
  useRenderLog('App', { details: { controller, tool } })

  const handleReady = useCallback((next: fabric.Canvas | null) => {
    canvasRef.current = next
    controllerRef.current?.dispose()
    controllerRef.current = next ? new TableController(next) : null
    setController(controllerRef.current)
  }, [])

  const handleAddShape = useCallback((shape: BoardShape) => {
    if (!canvasRef.current) return
    setTool('select')
    addShape(canvasRef.current, shape)
  }, [])

  const handleAddTable = useCallback((rows: number, cols: number) => {
    if (!canvasRef.current) return
    setTool('select')
    addTable(canvasRef.current, createTable(rows, cols))
  }, [])

  // Same element between renders, so the toolbar's memo is not broken by `children`.
  const extraTools = useMemo(
    () => <TablePicker onPick={handleAddTable} />,
    [handleAddTable],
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
      <Board onReady={handleReady} tool={tool} />
      <BoardToolbar
        onAddShape={handleAddShape}
        onToolChange={setTool}
        tool={tool}
      >
        {extraTools}
      </BoardToolbar>
      <TableToolbar controller={controller} />
    </Box>
  )
}
