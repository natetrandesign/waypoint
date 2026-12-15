import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/national-park'
import '@fontsource-variable/overpass'
import './ui/styles.css'
import { App } from './App'

const root = document.getElementById('root')
if (!root) throw new Error('index.html is missing the #root element')
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
