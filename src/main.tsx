import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/instrument-serif/400.css'
import '@fontsource-variable/hanken-grotesk'
import './ui/styles.css'
import { App } from './App'

const root = document.getElementById('root')
if (!root) throw new Error('index.html is missing the #root element')
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
