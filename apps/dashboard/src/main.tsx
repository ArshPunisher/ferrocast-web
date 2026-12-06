import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { installAudioUnlock, registerDesignFonts } from '@ferrocast/overlays'
import { App } from './App'
import { applyAppearance, loadAppearance } from './lib/appearance'
import { Motion } from './lib/use-appearance'

// The saved size, density, motion and colours, before the first paint.
applyAppearance(loadAppearance())

// Design fonts for the gallery and designer previews (downloaded only when a design uses one).
registerDesignFonts()

// Wake the preview's audio on the first click, key or tap: WebKit starts sound only inside one.
installAudioUnlock()

const root = document.getElementById('root')
if (root)
  createRoot(root).render(
    <StrictMode>
      <Motion>
        <App />
      </Motion>
    </StrictMode>,
  )
