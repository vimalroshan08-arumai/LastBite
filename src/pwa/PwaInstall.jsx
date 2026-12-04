import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Download, Share, Smartphone, X } from 'lucide-react'
import { isAppInstalled, isIosDevice, readInstallDismissal, writeInstallDismissal } from './installState.js'
import './PwaInstall.css'

const PwaInstallContext = createContext(null)

export function PwaInstallProvider({ children }) {
  const promptEvent = useRef(null)
  const [canInstall, setCanInstall] = useState(false)
  const [installed, setInstalled] = useState(() => {
    const displayMode = window.matchMedia?.('(display-mode: standalone)')
    return isAppInstalled(navigator, displayMode?.matches)
  })
  const isIos = isIosDevice(navigator)
  const [dismissed, setDismissed] = useState(() => readInstallDismissal(window))
  const [installError, setInstallError] = useState('')

  useEffect(() => {
    const displayMode = window.matchMedia?.('(display-mode: standalone)')
    const onBeforeInstallPrompt = (event) => {
      event.preventDefault()
      promptEvent.current = event
      setCanInstall(true)
      setInstallError('')
    }
    const onAppInstalled = () => {
      promptEvent.current = null
      setCanInstall(false)
      setInstalled(true)
    }
    const onDisplayModeChange = (event) => {
      setInstalled(isAppInstalled(navigator, event.matches))
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt)
    window.addEventListener('appinstalled', onAppInstalled)
    if (displayMode?.addEventListener) {
      displayMode.addEventListener('change', onDisplayModeChange)
    } else {
      displayMode?.addListener?.(onDisplayModeChange)
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt)
      window.removeEventListener('appinstalled', onAppInstalled)
      if (displayMode?.removeEventListener) {
        displayMode.removeEventListener('change', onDisplayModeChange)
      } else {
        displayMode?.removeListener?.(onDisplayModeChange)
      }
    }
  }, [])

  const install = useCallback(async () => {
    if (!promptEvent.current) return false

    const event = promptEvent.current
    setInstallError('')
    try {
      await event.prompt()
      const choice = await event.userChoice
      promptEvent.current = null
      setCanInstall(false)
      if (choice.outcome === 'accepted') setInstalled(true)
      return choice.outcome === 'accepted'
    } catch (error) {
      console.error('LastBite could not open the browser install prompt.', error)
      promptEvent.current = null
      setCanInstall(false)
      setInstallError('The browser could not open the install prompt. Try again from its menu.')
      return false
    }
  }, [])

  const dismiss = useCallback(() => {
    writeInstallDismissal(window)
    setDismissed(true)
  }, [])

  const value = useMemo(() => ({
    canInstall,
    dismissed,
    install,
    installError,
    installed,
    isIos,
    dismiss,
  }), [canInstall, dismissed, dismiss, install, installError, installed, isIos])

  return <PwaInstallContext.Provider value={value}>{children}</PwaInstallContext.Provider>
}

function usePwaInstall() {
  const context = useContext(PwaInstallContext)
  if (!context) throw new Error('usePwaInstall must be used inside PwaInstallProvider.')
  return context
}

export function PwaInstallBanner() {
  const { canInstall, dismissed, install, installError, installed, isIos, dismiss } = usePwaInstall()
  if (installed || dismissed || (!canInstall && !isIos && !installError)) return null

  return (
    <aside className="pwa-install-banner" aria-label="Install LastBite">
      <span className="pwa-install-banner-icon" aria-hidden="true"><Smartphone size={21} /></span>
      <div className="pwa-install-banner-copy">
        <strong>{canInstall ? 'Take LastBite with you' : 'Add LastBite to your Home Screen'}</strong>
        <p>{canInstall
          ? 'Install the app for quick access from your device.'
          : isIos
            ? 'In Safari, tap Share, then choose Add to Home Screen.'
            : 'Try installing from your browser menu.'}</p>
        {installError && <p className="pwa-install-error" role="alert">{installError}</p>}
      </div>
      {canInstall && <button className="button button--green button--small" type="button" onClick={install}><Download size={15} aria-hidden="true" /> Install app</button>}
      <button className="pwa-install-dismiss" type="button" onClick={dismiss} aria-label="Dismiss install suggestion"><X size={18} aria-hidden="true" /></button>
    </aside>
  )
}

export function PwaInstallSettings() {
  const { canInstall, install, installError, installed, isIos } = usePwaInstall()

  return (
    <section className="shop-panel pwa-settings-panel" aria-labelledby="pwa-settings-title">
      <div className="pwa-settings-heading">
        <span className="pwa-settings-icon" aria-hidden="true"><Smartphone size={20} /></span>
        <div>
          <h2 id="pwa-settings-title">Install App</h2>
          <p>Keep LastBite close for your next visit.</p>
        </div>
      </div>
      {installed ? (
        <p className="pwa-install-status" role="status">LastBite is installed on this device.</p>
      ) : canInstall ? (
        <button className="button button--green button--small" type="button" onClick={install}><Download size={15} aria-hidden="true" /> Install LastBite</button>
      ) : isIos ? (
        <p className="pwa-install-status"><Share size={15} aria-hidden="true" /> Open this page in Safari, tap Share, then choose Add to Home Screen.</p>
      ) : (
        <p className="pwa-install-status">Install is not available in this browser right now.</p>
      )}
      {installError && <p className="pwa-install-error" role="alert">{installError}</p>}
    </section>
  )
}
