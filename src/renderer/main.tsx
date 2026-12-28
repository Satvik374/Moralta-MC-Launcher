import React from 'react'
import ReactDOM from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import App from './App'
import './styles/global.css'
import './styles/legibility.css'
import './styles/motion.css'
import './styles/shell.css'
import './styles/launch-dock.css'
import './styles/horizon-tokens.css'

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    {/* "user" makes framer-motion respect the OS reduced-motion setting. */}
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </React.StrictMode>
)
