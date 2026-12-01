import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RenderLogProvider } from 'react-render-log'
import CssBaseline from '@mui/material/CssBaseline'
import { ThemeProvider } from '@mui/material/styles'

import { registerTable } from '@/modules/fabric-table'

import { App } from './app'
import { theme } from './theme'

registerTable()

const root = document.getElementById('root')
if (!root) throw new Error('#root element is missing')

createRoot(root).render(
  <StrictMode>
    <RenderLogProvider debugEnabled={import.meta.env.DEV}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <App />
      </ThemeProvider>
    </RenderLogProvider>
  </StrictMode>,
)
