import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { PwaInstallProvider } from './pwa/PwaInstall.jsx'

const isLocalhost = ['localhost', '127.0.0.1'].includes(window.location.hostname)
if ('serviceWorker' in navigator && (import.meta.env.PROD || isLocalhost)) {
  const serviceWorkerUrl = import.meta.env.PROD ? '/sw.js' : '/sw.js?dev=1'
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(serviceWorkerUrl).catch((error) => {
      console.error('LastBite service worker registration failed.', error)
    })
  })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <PwaInstallProvider>
      <App />
    </PwaInstallProvider>
  </StrictMode>,
)
