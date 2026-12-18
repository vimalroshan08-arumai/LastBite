import { useState } from 'react'
import { Bell, ChevronDown, CircleHelp, Heart, Leaf, LogOut, MapPin, Menu, PackageCheck, Search, Settings, Store, X } from 'lucide-react'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Brand } from './Brand.jsx'
import { useApp } from '../state/useApp.js'
import { DEFAULT_CITY } from '../data/mockData.js'

const shopperNav = [
  { to: '/shopper', label: 'Home', icon: Leaf, end: true },
  { to: '/shopper/browse', label: 'Browse', icon: Search },
  { to: '/shopper/orders', label: 'My orders', icon: PackageCheck },
  { to: '/shopper/impact', label: 'Impact', icon: Leaf },
  { to: '/shopper/favorites', label: 'Favorites', icon: Heart },
]

const shopNav = [
  { to: '/shop', label: 'Dashboard', icon: Leaf, end: true },
  { to: '/shop/listings', label: 'Listings', icon: Store },
  { to: '/shop/orders', label: 'Orders', icon: PackageCheck },
  { to: '/shop/impact', label: 'Impact', icon: Leaf },
  { to: '/shop/profile', label: 'Shop profile', icon: Settings },
]

export function WorkspaceGuard({ role }) {
  const { user, ready, workspaceLoading } = useApp()
  const location = useLocation()
  if (!ready || workspaceLoading) return <div className="chart-loading" role="status" aria-live="polite" aria-busy="true">Loading your {role === 'shop' ? 'shop' : 'shopper'} workspace…</div>
  if (!user) return <Navigate to={`/sign-in?role=${role}`} replace state={{ from: location.pathname }} />
  if (user.role !== role) return <Navigate to={user.role === 'shop' ? '/shop' : '/shopper'} replace />
  return <WorkspaceLayout role={role} />
}

function WorkspaceLayout({ role }) {
  const {
    user,
    logout,
    orders,
    notifications,
    unreadNotifications,
    loadNotifications,
    markNotificationRead,
  } = useApp()
  const [menuOpen, setMenuOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const navigate = useNavigate()
  const isShop = role === 'shop'
  const navigation = isShop ? shopNav : shopperNav
  const title = isShop ? user.name || 'Your shop' : `Good afternoon, ${(user.name || 'friend').split(' ')[0]}`

  async function signOut() {
    setProfileOpen(false)
    try {
      await logout()
      toast.success('You’ve signed out.')
      navigate('/')
    } catch (error) {
      toast.error(`The local view signed out, but the server session could not be revoked: ${error.message}`)
      navigate('/')
    }
  }

  async function openNotifications() {
    const opening = !notificationsOpen
    setNotificationsOpen(opening)
    if (!opening) return
    try {
      await loadNotifications()
    } catch (error) {
      toast.error(error.message || 'Notifications could not be loaded.')
    }
  }

  async function readNotification(notification) {
    if (!notification.readAt) {
      try {
        await markNotificationRead(notification.id)
      } catch (error) {
        toast.error(error.message || 'Notification could not be marked read.')
      }
    }
    setNotificationsOpen(false)
  }

  function search(event) {
    event.preventDefault()
    navigate(isShop ? `/shop/listings?q=${encodeURIComponent(query)}` : `/shopper/browse?q=${encodeURIComponent(query)}`)
  }

  return (
    <div className={`workspace workspace--${role}`}>
      <aside className={`workspace-sidebar${menuOpen ? ' workspace-sidebar--open' : ''}`}>
        <div className="workspace-brand"><Brand /><button className="icon-button sidebar-close" aria-label="Close navigation" onClick={() => setMenuOpen(false)}><X size={18} /></button></div>
        <div className="workspace-location"><MapPin size={15} /><span>{user.city || DEFAULT_CITY}<small>{isShop ? 'Shop workspace' : 'Nearby food'}</small></span><ChevronDown size={14} /></div>
        <nav className="workspace-nav" aria-label="Workspace navigation">{navigation.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} onClick={() => setMenuOpen(false)}><Icon size={18} /><span>{label}</span>{label === 'My orders' && orders.some((order) => ['Reserved', 'Ready for Pickup'].includes(order.status)) && <i className="nav-count">{orders.filter((order) => ['Reserved', 'Ready for Pickup'].includes(order.status)).length}</i>}</NavLink>)}</nav>
        <div className="sidebar-bottom"><div className="rescue-note"><Leaf size={17} /><strong>Good things add up.</strong><span>Your completed pickups add to estimated impact.</span></div><a className="sidebar-help" href="tel:+919487620467" aria-label="Call LastBite customer care at +91 9487620467"><CircleHelp size={17} /> Help and support: +91 9487620467</a><button className="workspace-user" onClick={() => setProfileOpen(!profileOpen)}><span className="avatar">{(user.name || 'L').slice(0, 1).toUpperCase()}</span><span className="user-label"><strong>{user.name || 'LastBite user'}</strong><small>{isShop ? 'Shop account' : 'Shopper account'}</small></span><ChevronDown size={15} /></button>{profileOpen && <div className="profile-popover"><Link to={isShop ? '/shop/profile' : '/shopper/profile'} onClick={() => setProfileOpen(false)}><Settings size={15} /> Profile and settings</Link><button onClick={signOut}><LogOut size={15} /> Sign out</button></div>}</div>
      </aside>
      {menuOpen && <button className="workspace-backdrop" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
      <div className="workspace-main">
        <header className="workspace-header"><button className="icon-button mobile-workspace-menu" aria-label="Open navigation" onClick={() => setMenuOpen(true)}><Menu size={20} /></button><div className="workspace-greeting"><strong>{title}</strong><span>{isShop ? 'Here’s what’s happening today.' : 'There’s something good around the corner.'}</span></div><form className="workspace-search" onSubmit={search}><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={isShop ? 'Search listings or orders' : 'Search food or shops'} aria-label="Search" /></form><button className="icon-button notification-button" aria-label="Notifications" aria-expanded={notificationsOpen} onClick={openNotifications}><Bell size={18} />{unreadNotifications > 0 && <i />}</button><button className="header-avatar" aria-label="Open profile" onClick={() => setProfileOpen(!profileOpen)}>{(user.name || 'L').slice(0, 1).toUpperCase()}</button>{notificationsOpen && <aside className="notification-popover" aria-label="Notifications"><strong>Notifications</strong>{notifications.length ? notifications.slice(0, 6).map((item) => <button key={item.id} className={item.readAt ? '' : 'is-unread'} onClick={() => readNotification(item)}><span>{item.title}</span><small>{item.message}</small></button>) : <p>You’re all caught up.</p>}</aside>}{profileOpen && <div className="header-profile-popover"><Link to={isShop ? '/shop/profile' : '/shopper/profile'} onClick={() => setProfileOpen(false)}>Profile and settings</Link><button onClick={signOut}>Sign out</button></div>}</header>
        <main className="workspace-content"><Outlet /></main>
        <nav className="mobile-bottom-nav" aria-label="Mobile navigation">{navigation.slice(0, 4).map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end}><Icon size={19} /><span>{label === 'My orders' ? 'Orders' : label}</span></NavLink>)}</nav>
      </div>
    </div>
  )
}