import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/national-park'
import '@fontsource-variable/overpass'
import './ui/styles.css'
import { App } from './App'
import { ErrorScreen } from './ui/ErrorScreen'
import { applyTypeTrial } from './ui/typeTrial'

const root = document.getElementById('root')
if (!root) throw new Error('index.html is missing the #root element')
// A failed trial load is left to reject, so a bad ?type shows as an error and not as the wrong type.
void applyTypeTrial().then(() => {
  createRoot(root).render(
    <StrictMode>
      <ErrorScreen>
        <App />
      </ErrorScreen>
    </StrictMode>,
  )
})
