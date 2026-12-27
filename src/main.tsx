import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/piazzolla/opsz.css'
import '@fontsource-variable/archivo'
import './ui/styles.css'
import { App } from './App'
import { ErrorScreen } from './ui/ErrorScreen'

const root = document.getElementById('root')
if (!root) throw new Error('index.html is missing the #root element')
createRoot(root).render(
  <StrictMode>
    <ErrorScreen>
      <App />
    </ErrorScreen>
  </StrictMode>,
)
