import { useEffect, useMemo, useState } from 'react'
import { INITIAL_LISTINGS, INITIAL_ORDERS } from '../data/mockData.js'
import { AppContext } from './appContext.js'

function readStoredValue(key, fallback) {
  try {
    const stored = localStorage.getItem(key)
    return stored ? JSON.parse(stored) : fallback
  } catch {
    return fallback
  }
}

export function AppProvider({ children }) {
  const [user, setUser] = useState(() => readStoredValue('lastbite-user', null) || readStoredValue('lastbite-session-user', null))
  const [listings, setListings] = useState(() => readStoredValue('lastbite-listings-v2', INITIAL_LISTINGS))
  const [orders, setOrders] = useState(() => readStoredValue('lastbite-orders-v2', INITIAL_ORDERS))
  const [favorites, setFavorites] = useState(() => readStoredValue('lastbite-favorites', []))
  const [preferences, setPreferences] = useState(() => readStoredValue('lastbite-preferences', {}))

  useEffect(() => {
    localStorage.removeItem('lastbite-user')
    sessionStorage.removeItem('lastbite-session-user')
    if (user) {
      const storage = user.remember ? localStorage : sessionStorage
      storage.setItem(user.remember ? 'lastbite-user' : 'lastbite-session-user', JSON.stringify(user))
    }
  }, [user])
  useEffect(() => localStorage.setItem('lastbite-listings-v2', JSON.stringify(listings)), [listings])
  useEffect(() => localStorage.setItem('lastbite-orders-v2', JSON.stringify(orders)), [orders])
  useEffect(() => localStorage.setItem('lastbite-favorites', JSON.stringify(favorites)), [favorites])
  useEffect(() => localStorage.setItem('lastbite-preferences', JSON.stringify(preferences)), [preferences])

  const value = useMemo(() => ({
    user,
    setUser,
    listings,
    setListings,
    orders,
    setOrders,
    favorites,
    setFavorites,
    preferences,
    setPreferences,
  }), [user, listings, orders, favorites, preferences])

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}