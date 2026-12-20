import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { api, clearAccessToken, setAccessToken, uploadFile } from '../api/client.js'
import { AppContext } from './appContext.js'
import { frontendRole } from './roles.js'

function normalizeProfile(sessionUser, profile, role) {
  if (role === 'shop') {
    return {
      id: sessionUser.id,
      shopId: profile.id,
      role,
      name: profile.name,
      ownerName: profile.ownerName,
      email: profile.user.email,
      phone: profile.phone,
      address: profile.address,
      city: profile.city,
      district: profile.district,
      verificationStatus: profile.verificationStatus,
      verificationReason: profile.rejectionReason || '',
      openingHours: profile.profile?.openingHours || {},
      pickupInstructions: profile.profile?.pickupInstructions || '',
      foodCategories: profile.profile?.foodCategories || [],
      logoUrl: profile.profile?.logoUrl || '',
    }
  }
  return {
    id: sessionUser.id,
    role,
    name: profile.name,
    email: profile.email,
    phone: profile.phone,
    imageUrl: profile.imageUrl || '',
    city: profile.city,
    district: profile.district,
    latitude: profile.latitude ?? undefined,
    longitude: profile.longitude ?? undefined,
    preferences: profile,
  }
}

function normalizeOrder(order) {
  return {
    ...order,
    date: order.createdAt ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(order.createdAt)) : 'Today',
    sample: false,
  }
}

function responseItems(response) {
  return Array.isArray(response) ? response : response?.items || []
}

export function AppProvider({ children }) {
  const [user, setUser] = useState(null)
  const [listings, setListings] = useState([])
  const [orders, setOrders] = useState([])
  const [favorites, setFavorites] = useState([])
  const [preferences, setPreferences] = useState({})
  const [impact, setImpact] = useState(null)
  const [monthlyImpact, setMonthlyImpact] = useState([])
  const [recentImpact, setRecentImpact] = useState([])
  const [notifications, setNotifications] = useState([])
  const [unreadNotifications, setUnreadNotifications] = useState(0)
  const [ready, setReady] = useState(false)
  const [workspaceLoading, setWorkspaceLoading] = useState(false)
  const [apiError, setApiError] = useState('')
  const authChannel = useRef(null)
  const authenticatedUserId = useRef(user?.id)
  const authEpoch = useRef(0)

  useLayoutEffect(() => {
    authenticatedUserId.current = user?.id
  }, [user?.id])

  const clearSession = useCallback(() => {
    authEpoch.current += 1
    authenticatedUserId.current = null
    clearAccessToken()
    setUser(null)
    setWorkspaceLoading(false)
    setListings([])
    setOrders([])
    setFavorites([])
    setPreferences({})
    setImpact(null)
    setMonthlyImpact([])
    setRecentImpact([])
    setNotifications([])
    setUnreadNotifications(0)
    setApiError('')
  }, [])

  useEffect(() => {
    window.addEventListener('lastbite:auth-expired', clearSession)
    return () => window.removeEventListener('lastbite:auth-expired', clearSession)
  }, [clearSession])

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined
    const channel = new BroadcastChannel('lastbite-auth')
    authChannel.current = channel
    channel.onmessage = ({ data }) => {
      const currentUserId = authenticatedUserId.current
      if (!currentUserId) return
      if (
        (data?.type === 'logout' && data.userId === currentUserId)
        || (data?.type === 'login' && data.userId && data.userId !== currentUserId)
      ) {
        clearSession()
      }
    }
    return () => {
      channel.close()
      if (authChannel.current === channel) authChannel.current = null
    }
  }, [clearSession])

  const hydratePrivateData = useCallback(async (sessionUser, requestEpoch = authEpoch.current) => {
    if (!sessionUser) return
    const role = frontendRole(sessionUser.role)
    if (role === 'admin') return

    if (role === 'shop') {
      const [profile, listingRows, orderResponse, impactSummary, monthly, recent, recentNotifications] = await Promise.all([
        api.profiles.shop(),
        api.listings.mine(),
        api.reservations.shopList({ limit: 100 }),
        api.impact.summary(),
        api.impact.monthly(),
        api.impact.recent(),
        api.notifications.list(),
      ])
      if (authEpoch.current !== requestEpoch || authenticatedUserId.current !== sessionUser.id) return
      const normalizedUser = normalizeProfile(sessionUser, profile, role)
      setUser(normalizedUser)
      setListings(listingRows)
      setOrders(responseItems(orderResponse).map(normalizeOrder))
      setPreferences(profile.profile?.notificationPreferences || {})
      setImpact(impactSummary)
      setMonthlyImpact(monthly)
      setRecentImpact(recent)
      setNotifications(recentNotifications.items || [])
      setUnreadNotifications(recentNotifications.unread || 0)
      return
    }

    const [profile, favoriteRows, orderResponse, impactSummary, monthly, recent, recentNotifications] = await Promise.all([
      api.profiles.shopper(),
      api.favorites.list(),
      api.reservations.list({ limit: 100 }),
      api.impact.summary(),
      api.impact.monthly(),
      api.impact.recent(),
      api.notifications.list(),
    ])
    if (authEpoch.current !== requestEpoch || authenticatedUserId.current !== sessionUser.id) return
    const normalizedUser = normalizeProfile(sessionUser, profile, role)
    setUser(normalizedUser)
    setFavorites(favoriteRows)
    setOrders(responseItems(orderResponse).map(normalizeOrder))
    setPreferences({
      ...(profile.pickupPreferences || {}),
      distance: String(profile.maximumDistanceKm || 3),
      categories: profile.foodPreferences || [],
      notify: profile.notificationPreferences?.nearbyFood ?? true,
      pickupReminders: profile.notificationPreferences?.pickupReminders ?? true,
    })
    setImpact(impactSummary)
    setMonthlyImpact(monthly)
    setRecentImpact(recent)
    setNotifications(recentNotifications.items || [])
    setUnreadNotifications(recentNotifications.unread || 0)
  }, [])

  const refreshData = useCallback(async (sessionUser = user) => {
    const response = await api.listings.list({ limit: 100, page: 1 })
    setListings(responseItems(response))
    if (sessionUser) await hydratePrivateData(sessionUser)
    setApiError('')
  }, [hydratePrivateData, user])

  useEffect(() => {
    let active = true
    async function bootstrap() {
      let sessionUser = null
      let sessionEpoch = authEpoch.current
      const bootstrapEpoch = authEpoch.current
      let canLoadListings = true
      try {
        const session = await api.auth.refresh()
        if (!active || authEpoch.current !== bootstrapEpoch) return
        setAccessToken(session.accessToken)
        sessionUser = session.user
        sessionEpoch = ++authEpoch.current
        authenticatedUserId.current = sessionUser.id
        setUser({
          id: sessionUser.id,
          role: frontendRole(sessionUser.role),
          name: sessionUser.name,
          email: sessionUser.email,
          phone: sessionUser.phone,
        })
      } catch (error) {
        if (authEpoch.current !== bootstrapEpoch) return
        if (error?.status !== 401 && active) setApiError(error.message)
        if (!error?.status || error.status >= 500) canLoadListings = false
      }

      if (canLoadListings) {
        const loads = [
          api.listings.list({ limit: 100, page: 1 })
            .then((response) => {
              if (active) setListings(responseItems(response))
            })
            .catch((error) => {
              if (active) setApiError(error.message)
            }),
        ]
        if (sessionUser) {
          loads.push(hydratePrivateData(sessionUser, sessionEpoch).catch((error) => {
            if (active && authEpoch.current === sessionEpoch) {
              setApiError(`Signed in, but account data could not be loaded: ${error.message}`)
            }
          }))
        }
        await Promise.all(loads)
      }
      if (active) setReady(true)
    }
    void bootstrap()
    return () => { active = false }
  }, [hydratePrivateData])

  const authenticate = useCallback((result) => {
    setAccessToken(result.accessToken)
    const signedInUser = {
      id: result.user.id,
      role: frontendRole(result.user.role),
      name: result.user.name,
      email: result.user.email,
      phone: result.user.phone,
    }
    const requestEpoch = ++authEpoch.current
    authenticatedUserId.current = signedInUser.id
    setUser(signedInUser)
    authChannel.current?.postMessage({ type: 'login', userId: signedInUser.id })
    setApiError('')
    setReady(true)
    setWorkspaceLoading(true)
    void hydratePrivateData(result.user, requestEpoch)
      .catch((error) => {
        if (authEpoch.current === requestEpoch) {
          setApiError(`Signed in, but account data could not be loaded: ${error.message}`)
        }
      })
      .finally(() => {
        if (authEpoch.current === requestEpoch) setWorkspaceLoading(false)
      })
    return signedInUser
  }, [hydratePrivateData])

  const login = useCallback(async ({ email, password, role, remember }) => {
    const result = await api.auth.login({
      email,
      password,
      role: role === 'shop' ? 'SHOP_OWNER' : role === 'admin' ? 'ADMIN' : 'SHOPPER',
      remember,
    })
    return authenticate(result)
  }, [authenticate])

  const register = useCallback(async ({ role, ...form }) => {
    const result = role === 'shop'
      ? await api.auth.registerShop({
          shopName: form.shopName,
          ownerName: form.ownerName,
          email: form.email,
          phone: form.phone,
          address: form.address,
          city: form.city,
          category: form.category,
          password: form.password,
        })
      : await api.auth.registerShopper({
          fullName: form.fullName,
          email: form.email,
          phone: form.phone,
          city: form.city,
          password: form.password,
        })
    return authenticate(result)
  }, [authenticate])

  const googleLogin = useCallback(async (credential, role) => {
    const result = await api.auth.google(credential, role)
    if (!result.accessToken) throw new Error(result.message || 'Google sign-in is not configured.')
    return authenticate(result)
  }, [authenticate])

  const googleRegisterShop = useCallback(async (details) => {
    const result = await api.auth.googleRegisterShop(details)
    if (!result.accessToken) throw new Error(result.message || 'Google shop registration failed.')
    return authenticate(result)
  }, [authenticate])

  const localDemoLogin = useCallback(async (role) => {
    const result = role === 'shop'
      ? await api.auth.demoShop()
      : await api.auth.demoShopper()
    return authenticate(result)
  }, [authenticate])

  const logout = useCallback(async () => {
    const userId = user?.id
    let failure
    try {
      await api.auth.logout()
    } catch (error) {
      failure = error
    } finally {
      clearSession()
      if (userId) authChannel.current?.postMessage({ type: 'logout', userId })
    }
    if (failure) throw failure
  }, [clearSession, user])

  const searchListings = useCallback(async (params) => {
    const response = await api.listings.list({ ...params, limit: 100 })
    return responseItems(response)
  }, [])

  const loadListing = useCallback(async (id) => {
    const listing = await api.listings.get(id)
    setListings((current) => [listing, ...current.filter((item) => item.id !== listing.id)])
    return listing
  }, [])

  const toggleFavorite = useCallback(async (listingId) => {
    const saved = favorites.includes(listingId)
    if (saved) await api.favorites.remove(listingId)
    else await api.favorites.add(listingId)
    setFavorites((current) => saved
      ? current.filter((id) => id !== listingId)
      : [...current, listingId])
    return !saved
  }, [favorites])

  const createReservation = useCallback(async (listingId, pickupSlotId, quantity) => {
    const response = await api.reservations.create({ listingId, pickupSlotId, quantity })
    const order = normalizeOrder(response)
    setOrders((current) => [order, ...current])
    setListings((current) => current.map((item) => item.id === listingId
      ? { ...item, quantity: Math.max(0, item.quantity - quantity) }
      : item))
    return order
  }, [])

  const getReservation = useCallback(async (id) => {
    const order = normalizeOrder(await api.reservations.get(id))
    setOrders((current) => [order, ...current.filter((item) => item.id !== order.id)])
    return order
  }, [])

  const cancelReservation = useCallback(async (id) => {
    const updated = normalizeOrder(await api.reservations.cancel(id))
    setOrders((current) => current.map((item) => item.id === id ? { ...item, ...updated, code: undefined } : item))
    await refreshData()
    return updated
  }, [refreshData])

  const updateReservation = useCallback(async (id, status, collectionCode) => {
    const updated = normalizeOrder(status === 'Ready for Pickup'
      ? await api.reservations.ready(id)
      : await api.reservations.collect(id, collectionCode))
    setOrders((current) => current.map((item) => item.id === id
      ? {
          ...item,
          ...updated,
          code: ['CANCELLED', 'EXPIRED', 'COLLECTED'].includes(updated.statusCode)
            ? undefined
            : item.code,
        }
      : item))
    if (status === 'Collected') {
      const [summary, monthly, recent] = await Promise.all([
        api.impact.summary(),
        api.impact.monthly(),
        api.impact.recent(),
      ])
      setImpact(summary)
      setMonthlyImpact(monthly)
      setRecentImpact(recent)
    }
    await refreshData()
    return updated
  }, [refreshData])

  const reportReservation = useCallback((id, body) => api.reservations.report(id, body), [])

  const saveListing = useCallback(async (body, id) => {
    const listing = id ? await api.listings.update(id, body) : await api.listings.create(body)
    await refreshData()
    return listing
  }, [refreshData])

  const changeListingStatus = useCallback(async (id, status) => {
    const statusCode = ({
      Active: 'ACTIVE',
      Draft: 'DRAFT',
      Paused: 'PAUSED',
      'Sold out': 'SOLD_OUT',
      Expired: 'EXPIRED',
    })[status] || status
    const listing = await api.listings.setStatus(id, statusCode)
    setListings((current) => current.map((item) => item.id === id ? listing : item))
    return listing
  }, [])

  const deleteListing = useCallback(async (id) => {
    await api.listings.archive(id)
    setListings((current) => current.filter((item) => item.id !== id))
  }, [])

  const uploadListingImage = useCallback(async (file) => {
    const target = await api.listings.uploadUrl({ contentType: file.type, sizeBytes: file.size })
    await uploadFile(target.uploadUrl, file)
    return {
      key: target.key,
      contentType: file.type,
      sizeBytes: file.size,
    }
  }, [])

  const uploadShopImage = useCallback(async (file) => {
    const target = await api.profiles.shopLogoUploadUrl({ contentType: file.type, sizeBytes: file.size })
    await uploadFile(target.uploadUrl, file)
    const profile = await api.profiles.setShopLogo({
      key: target.key,
      contentType: file.type,
      sizeBytes: file.size,
    })
    const next = normalizeProfile({ id: user.id }, profile, 'shop')
    setUser(next)
    return next.logoUrl
  }, [user])

  const removeShopImage = useCallback(async () => {
    const profile = await api.profiles.deleteShopLogo()
    const next = normalizeProfile({ id: user.id }, profile, 'shop')
    setUser(next)
  }, [user])

  const uploadShopperImage = useCallback(async (file) => {
    const target = await api.profiles.shopperImageUploadUrl({ contentType: file.type, sizeBytes: file.size })
    await uploadFile(target.uploadUrl, file)
    const profile = await api.profiles.setShopperImage({
      key: target.key,
      contentType: file.type,
      sizeBytes: file.size,
    })
    const next = normalizeProfile({ id: user.id }, profile, 'shopper')
    setUser(next)
    return next.imageUrl
  }, [user])

  const removeShopperImage = useCallback(async () => {
    const profile = await api.profiles.deleteShopperImage()
    const next = normalizeProfile({ id: user.id }, profile, 'shopper')
    setUser(next)
  }, [user])

  const saveShopperProfile = useCallback(async (body) => {
    const profile = await api.profiles.updateShopper(body)
    const next = normalizeProfile({ id: user.id }, profile, 'shopper')
    setUser(next)
    return next
  }, [user])

  const saveShopProfile = useCallback(async (body) => {
    const profile = await api.profiles.updateShop(body)
    const next = normalizeProfile({ id: user.id }, profile, 'shop')
    setUser(next)
    return next
  }, [user])

  const savePreferences = useCallback(async (partial) => {
    let remotePreferences
    if (user?.role === 'shop') {
      const notificationPreferences = {
        ...(preferences.newReservationAlerts !== undefined ? { newReservationAlerts: preferences.newReservationAlerts } : {}),
        ...(preferences.pickupReminders !== undefined ? { pickupReminders: preferences.pickupReminders } : {}),
        ...(preferences.weeklyImpact !== undefined ? { weeklyImpact: preferences.weeklyImpact } : {}),
        ...(partial.newReservationAlerts !== undefined ? { newReservationAlerts: partial.newReservationAlerts } : {}),
        ...(partial.pickupReminders !== undefined ? { pickupReminders: partial.pickupReminders } : {}),
        ...(partial.weeklyImpact !== undefined ? { weeklyImpact: partial.weeklyImpact } : {}),
      }
      const updated = await api.profiles.updateShop({
        ...(partial.openingHours !== undefined ? { openingHours: partial.openingHours } : {}),
        ...(partial.pickupInstructions !== undefined ? { pickupInstructions: partial.pickupInstructions } : {}),
        ...(partial.foodCategories !== undefined ? { foodCategories: partial.foodCategories } : {}),
        notificationPreferences,
      })
      remotePreferences = updated.profile?.notificationPreferences || {}
    } else if (user?.role === 'shopper') {
      const notificationPreferences = {
        ...(preferences.notify !== undefined ? { nearbyFood: preferences.notify } : {}),
        ...(preferences.pickupReminders !== undefined ? { pickupReminders: preferences.pickupReminders } : {}),
        ...(partial.notify !== undefined ? { nearbyFood: partial.notify } : {}),
        ...(partial.pickupReminders !== undefined ? { pickupReminders: partial.pickupReminders } : {}),
      }
      const updated = await api.profiles.updateShopper({
        ...(partial.distance !== undefined ? { maximumDistanceKm: Number(partial.distance) } : {}),
        ...(partial.categories !== undefined ? { foodPreferences: partial.categories } : {}),
        ...(Object.keys(notificationPreferences).length ? { notificationPreferences } : {}),
        ...(partial.pickup !== undefined ? { pickupPreferences: { instructions: partial.pickup } } : {}),
        ...(partial.latitude !== undefined ? { latitude: partial.latitude } : {}),
        ...(partial.longitude !== undefined ? { longitude: partial.longitude } : {}),
      })
      remotePreferences = {
        ...preferences,
        ...(updated.notificationPreferences?.nearbyFood !== undefined
          ? { notify: updated.notificationPreferences.nearbyFood }
          : {}),
        ...(updated.notificationPreferences?.pickupReminders !== undefined
          ? { pickupReminders: updated.notificationPreferences.pickupReminders }
          : {}),
        ...(updated.maximumDistanceKm ? { distance: String(updated.maximumDistanceKm) } : {}),
        ...(updated.foodPreferences ? { categories: updated.foodPreferences } : {}),
      }
    }
    setPreferences({ ...preferences, ...partial, ...(remotePreferences || {}) })
  }, [preferences, user])

  const loadNotifications = useCallback(async () => {
    const response = await api.notifications.list()
    setNotifications(response.items || [])
    setUnreadNotifications(response.unread || 0)
    return response
  }, [])

  const markNotificationRead = useCallback(async (id) => {
    await api.notifications.read(id)
    setNotifications((current) => current.map((item) => item.id === id ? { ...item, readAt: new Date().toISOString(), read: true } : item))
    setUnreadNotifications((count) => Math.max(0, count - 1))
  }, [])

  const markAllNotificationsRead = useCallback(async () => {
    await api.notifications.readAll()
    setNotifications((current) => current.map((item) => ({ ...item, readAt: new Date().toISOString(), read: true })))
    setUnreadNotifications(0)
  }, [])

  const exportImpact = useCallback(async () => api.impact.export(), [])

  const value = useMemo(() => ({
    user,
    listings,
    orders,
    favorites,
    preferences,
    impact,
    monthlyImpact,
    recentImpact,
    notifications,
    unreadNotifications,
    ready,
    workspaceLoading,
    apiError,
    login,
    register,
    googleLogin,
    googleRegisterShop,
    localDemoLogin,
    logout,
    refreshData,
    searchListings,
    loadListing,
    toggleFavorite,
    createReservation,
    getReservation,
    cancelReservation,
    updateReservation,
    reportReservation,
    saveListing,
    changeListingStatus,
    deleteListing,
    uploadListingImage,
    uploadShopImage,
    removeShopImage,
    uploadShopperImage,
    removeShopperImage,
    saveShopperProfile,
    saveShopProfile,
    savePreferences,
    loadNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    exportImpact,
    forgotPassword: api.auth.forgotPassword,
    resetPassword: api.auth.resetPassword,
    changePassword: api.auth.changePassword,
  }), [
    user, listings, orders, favorites, preferences, impact, monthlyImpact, recentImpact,
    notifications, unreadNotifications, ready, workspaceLoading, apiError, login, register,
    googleLogin, googleRegisterShop, localDemoLogin, logout, refreshData, searchListings, loadListing,
    toggleFavorite, createReservation, getReservation, cancelReservation,
    updateReservation, reportReservation, saveListing, changeListingStatus,
    deleteListing, uploadListingImage, uploadShopImage, removeShopImage,
    uploadShopperImage, removeShopperImage, saveShopperProfile, saveShopProfile,
    savePreferences, loadNotifications, markNotificationRead,
    markAllNotificationsRead,
    exportImpact,
  ])

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
