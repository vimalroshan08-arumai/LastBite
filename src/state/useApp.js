import { useContext } from 'react'
import { AppContext } from './appContext.js'

export function useApp() {
  const context = useContext(AppContext)
  if (!context) throw new Error('useApp must be used inside AppProvider')
  return context
}