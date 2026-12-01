import { memo, useEffect, useRef } from 'react'
import { useRenderLog } from 'react-render-log'
import Box from '@mui/material/Box'
import { fabric } from 'fabric'

import { applyTool, type BoardTool } from './tools'
import { attachViewportControls } from './viewport'

export type BoardProps = {
  /** Called once the fabric canvas is created; the canvas is disposed when the board unmounts. */
  onReady?: (canvas: fabric.Canvas | null) => void
  tool: BoardTool
}

export const Board = memo(function Board({ onReady, tool }: BoardProps) {
  useRenderLog('Board', { details: { onReady, tool } })
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<fabric.Canvas | null>(null)
  const onReadyRef = useRef(onReady)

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
    onReadyRef.current?.(canvas)

    return () => {
      onReadyRef.current?.(null)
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
