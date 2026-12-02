import { memo, useEffect, useRef } from 'react'
import { useRenderLog } from 'react-render-log'
import Box from '@mui/material/Box'
import { fabric } from 'fabric'

import { BoardHistory } from './history'
import { attachBoardKeyboard } from './keyboard'
import { applyTool, type BoardTool } from './tools'
import { attachViewportControls } from './viewport'

/** What the board gives to the app once it is created. */
export type BoardApi = {
  canvas: fabric.Canvas
  history: BoardHistory
}

export type BoardProps = {
  /** Called once the canvas is created (and with `null` when the board unmounts). */
  onReady?: (board: BoardApi | null) => void
  /** localStorage key for autosave; without it the board is not saved. */
  storageKey?: string
  tool: BoardTool
}

export const Board = memo(function Board({
  onReady,
  storageKey,
  tool,
}: BoardProps) {
  useRenderLog('Board', { details: { onReady, storageKey, tool } })
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<fabric.Canvas | null>(null)
  const onReadyRef = useRef(onReady)
  const storageKeyRef = useRef(storageKey)

  useEffect(() => {
    onReadyRef.current = onReady
  }, [onReady])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    // Fabric wraps the <canvas> into its own DOM, so the element is created outside of React.
    const element = document.createElement('canvas')
    container.appendChild(element)

    const canvas = new fabric.Canvas(element, {
      backgroundColor: '#ffffff',
      fireRightClick: true,
      // Chrome on macOS makes the `move` cursor (fabric's default) flicker to the arrow while it moves
      // over plain fills, even on a plain div; `all-scroll` looks alike and stays steady.
      hoverCursor: 'all-scroll',
      moveCursor: 'all-scroll',
      preserveObjectStacking: true,
      stopContextMenu: true,
    })
    canvasRef.current = canvas

    const resize = () => {
      canvas.setDimensions({
        height: container.clientHeight,
        width: container.clientWidth,
      })
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(container)

    const detachViewport = attachViewportControls(canvas)
    const history = new BoardHistory(canvas, {
      storageKey: storageKeyRef.current,
    })
    const detachKeyboard = attachBoardKeyboard(canvas, history)
    onReadyRef.current?.({ canvas, history })

    return () => {
      onReadyRef.current?.(null)
      detachKeyboard()
      history.dispose()
      detachViewport()
      observer.disconnect()
      canvasRef.current = null
      canvas.dispose()
      container.replaceChildren()
    }
  }, [])

  useEffect(() => {
    if (canvasRef.current) applyTool(canvasRef.current, tool)
  }, [tool])

  return (
    <Box
      ref={containerRef}
      sx={{
        inset: 0,
        overflow: 'hidden',
        position: 'absolute',
        touchAction: 'none',
      }}
    />
  )
})
