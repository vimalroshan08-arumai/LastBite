export const INSTALL_DISMISSED_KEY = 'lastbite-install-dismissed'

export function isAppInstalled(navigatorLike, displayModeMatches = false) {
  return Boolean(displayModeMatches || navigatorLike?.standalone === true)
}

export function isIosDevice(navigatorLike) {
  const userAgent = navigatorLike?.userAgent || ''
  const platform = navigatorLike?.platform || ''
  return /iPad|iPhone|iPod/i.test(userAgent)
    || (platform === 'MacIntel' && Number(navigatorLike?.maxTouchPoints) > 1)
}

export function readInstallDismissal(windowLike) {
  try {
    return windowLike.localStorage.getItem(INSTALL_DISMISSED_KEY) === 'true'
  } catch (error) {
    console.warn('LastBite could not read the install dismissal preference.', error)
    return false
  }
}

export function writeInstallDismissal(windowLike) {
  try {
    windowLike.localStorage.setItem(INSTALL_DISMISSED_KEY, 'true')
  } catch (error) {
    console.warn('LastBite could not save the install dismissal preference.', error)
  }
}
