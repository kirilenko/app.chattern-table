import { useCallback, useMemo, useRef, useState } from 'react'
import { useRenderLog } from 'react-render-log'
import Box from '@mui/material/Box'
import type { fabric } from 'fabric'

import {
  addImage,
  addShape,
  Board,
  type BoardApi,
  type BoardHistory,
  type BoardShape,
  type BoardTool,
  BoardToolbar,
  HistoryBar,
} from '@/modules/board'
import { addTable, TableController } from '@/modules/fabric-table'
import { createTable } from '@/modules/table-model'
import { TablePicker, TableToolbar } from '@/modules/table-ui'

/** The board is saved to localStorage on every change and restored on reload. */
const STORAGE_KEY = 'chattern-table:board'

export const App = () => {
  const [tool, setTool] = useState<BoardTool>('select')
  // One controller per canvas (table mode, cursor, keyboard), created when the board is ready.
  const [controller, setController] = useState<TableController | null>(null)
  const [history, setHistory] = useState<BoardHistory | null>(null)
  // Handlers read the canvas from a ref, so they keep one identity and memoized children do not re-render
  // when the canvas appears.
  const canvasRef = useRef<fabric.Canvas | null>(null)
  const controllerRef = useRef<TableController | null>(null)
  useRenderLog('App', { details: { controller, history, tool } })

  const handleReady = useCallback((board: BoardApi | null) => {
    canvasRef.current = board?.canvas ?? null
    controllerRef.current?.dispose()
    controllerRef.current = board ? new TableController(board.canvas) : null
    setController(controllerRef.current)
    setHistory(board?.history ?? null)
  }, [])

  const handleAddShape = useCallback((shape: BoardShape) => {
    if (!canvasRef.current) return
    setTool('select')
    addShape(canvasRef.current, shape)
  }, [])

  const handleAddImage = useCallback((file: File) => {
    if (!canvasRef.current) return
    setTool('select')
    void addImage(canvasRef.current, file)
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
      <Board onReady={handleReady} storageKey={STORAGE_KEY} tool={tool} />
      {/*
        Panels flow in one layer instead of being placed one by one: on a narrow screen the history
        bar wraps under the tools and the table toolbar goes below them, nothing overlaps. Only the
        panels take pointer events; the gaps between them belong to the board.
      */}
      <Box
        sx={{
          alignItems: 'flex-start',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 1,
          left: 16,
          pointerEvents: 'none',
          position: 'absolute',
          right: 16,
          top: 16,
        }}
      >
        <Box sx={{ pointerEvents: 'auto' }}>
          <BoardToolbar
            onAddImage={handleAddImage}
            onAddShape={handleAddShape}
            onToolChange={setTool}
            tool={tool}
          >
            {extraTools}
          </BoardToolbar>
        </Box>
        <Box sx={{ ml: 'auto', pointerEvents: 'auto' }}>
          <HistoryBar history={history} />
        </Box>
        <Box
          sx={{ display: 'flex', flexBasis: '100%', justifyContent: 'center' }}
        >
          <Box sx={{ pointerEvents: 'auto' }}>
            <TableToolbar controller={controller} />
          </Box>
        </Box>
      </Box>
    </Box>
  )
}
