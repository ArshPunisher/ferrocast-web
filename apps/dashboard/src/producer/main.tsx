import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles.css'
import { ProducerPage } from './ProducerPage'

// The producer's page (producer.html): its own small entry, without the dashboard's app.
const root = document.getElementById('root')
if (root)
  createRoot(root).render(
    <StrictMode>
      <ProducerPage />
    </StrictMode>,
  )
