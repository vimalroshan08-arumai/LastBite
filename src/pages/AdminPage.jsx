import { useEffect, useState } from 'react'
import { BadgeCheck, Clock3, LogOut, MapPin, ShieldCheck, Store } from 'lucide-react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { api } from '../api/client.js'
import { useApp } from '../state/useApp.js'
import { Brand } from '../components/Brand.jsx'

function openingHoursText(hours) {
  if (typeof hours === 'string') return hours || 'Not provided'
  const entries = Object.entries(hours || {})
  return entries.length
    ? entries.map(([day, value]) => `${day}: ${typeof value === 'string' ? value : JSON.stringify(value)}`).join(' · ')
    : 'Not provided'
}

function submittedDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(date)
}

export function AdminDashboardPage() {
  const { user, logout } = useApp()
  const navigate = useNavigate()
  const [shops, setShops] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [success, setSuccess] = useState('')
  const [busyShopId, setBusyShopId] = useState('')
  const [rejectingShopId, setRejectingShopId] = useState('')
  const [rejectionReason, setRejectionReason] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    api.admin.pendingShops()
      .then((pendingShops) => {
        if (active) setShops(pendingShops)
      })
      .catch((error) => {
        if (active) setLoadError(error.message || 'Pending shops could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [reload])

  function retryLoad() {
    setLoading(true)
    setLoadError('')
    setReload((value) => value + 1)
  }

  async function decide(shop, decision) {
    setActionError('')
    setSuccess('')
    if (decision === 'reject' && !rejectionReason.trim()) {
      setActionError('Enter a reason before rejecting this shop.')
      return
    }
    setBusyShopId(shop.id)
    try {
      if (decision === 'approve') await api.admin.approveShop(shop.id)
      else await api.admin.rejectShop(shop.id, rejectionReason.trim())
      setShops((current) => current.filter((item) => item.id !== shop.id))
      setRejectingShopId('')
      setRejectionReason('')
      setSuccess(`${shop.name} ${decision === 'approve' ? 'approved' : 'rejected'}.`)
    } catch (error) {
      setActionError(error.message || `Shop could not be ${decision === 'approve' ? 'approved' : 'rejected'}.`)
    } finally {
      setBusyShopId('')
    }
  }

  async function signOut() {
    try {
      await logout()
    } catch (error) {
      toast.error(`You were signed out locally, but the server session could not be revoked: ${error.message}`)
    }
    navigate('/', { replace: true })
  }

  return (
    <div className="admin-console">
      <header className="admin-header">
        <Link to="/" aria-label="LastBite home"><Brand /></Link>
        <nav className="admin-nav" aria-label="Admin navigation">
          <NavLink to="/admin" end><ShieldCheck size={17} aria-hidden="true" /> Shop verification</NavLink>
        </nav>
        <div className="admin-account">
          <span><strong>{user?.name || 'Administrator'}</strong><small>{user?.email}</small></span>
          <button className="button button--outline-dark button--small" type="button" onClick={signOut}>
            <LogOut size={15} aria-hidden="true" /> Sign out
          </button>
        </div>
      </header>
      <main className="admin-content">
        <div className="page-welcome">
          <div><span className="section-eyebrow">Admin workspace</span><h1>Shop verification</h1><p>Review shop details before they can publish listings.</p></div>
          <span className="admin-queue-count"><Clock3 size={16} aria-hidden="true" /> {shops.length} awaiting review</span>
        </div>
        {success && <p className="admin-success" role="status">{success}</p>}
        {actionError && <p className="admin-error" role="alert">{actionError}</p>}
        {loadError ? (
          <div className="admin-state admin-state--error" role="alert">
            <strong>Couldn’t load the review queue</strong><span>{loadError}</span>
            <button className="button button--outline-dark button--small" type="button" onClick={retryLoad}>Try again</button>
          </div>
        ) : loading ? (
          <div className="admin-state" role="status" aria-live="polite">
            <span className="admin-loader" aria-hidden="true" /><strong>Loading shops for review…</strong>
          </div>
        ) : shops.length === 0 ? (
          <div className="admin-state admin-state--empty">
            <span><BadgeCheck size={23} aria-hidden="true" /></span>
            <strong>No shops waiting for review</strong>
            <p>New shop registrations will appear here.</p>
          </div>
        ) : (
          <section className="admin-shop-list" aria-label="Pending shops">
            {shops.map((shop) => (
              <article className="admin-shop-card" key={shop.id}>
                <div className="admin-shop-heading">
                  {shop.logoUrl
                    ? <img className="admin-shop-logo" src={shop.logoUrl} alt={`${shop.name} logo`} />
                    : <span className="admin-shop-logo admin-shop-logo--empty"><Store size={23} aria-hidden="true" /></span>}
                  <div><h2>{shop.name}</h2><span className="status-tag">{shop.verificationStatus}</span></div>
                  <small className="admin-submitted">Submitted {submittedDate(shop.createdAt)}</small>
                </div>
                <dl className="admin-shop-details">
                  <div><dt>Owner</dt><dd>{shop.ownerName}</dd></div>
                  <div><dt>Email</dt><dd><a href={`mailto:${shop.email}`}>{shop.email}</a></dd></div>
                  <div><dt>Phone</dt><dd><a href={`tel:${shop.phone}`}>{shop.phone}</a></dd></div>
                  <div><dt>Location</dt><dd><MapPin size={13} aria-hidden="true" /> {shop.address}, {shop.district || shop.city}</dd></div>
                  <div className="admin-shop-hours"><dt>Opening hours</dt><dd>{openingHoursText(shop.openingHours)}</dd></div>
                </dl>
                {rejectingShopId === shop.id && (
                  <label className="admin-rejection-field">
                    Rejection reason
                    <textarea
                      value={rejectionReason}
                      onChange={(event) => setRejectionReason(event.target.value)}
                      maxLength={500}
                      rows={3}
                      required
                      aria-describedby={`reject-hint-${shop.id}`}
                    />
                    <small id={`reject-hint-${shop.id}`}>This reason will be visible to the shop owner.</small>
                  </label>
                )}
                <div className="admin-shop-actions">
                  <button className="button button--green" type="button" disabled={Boolean(busyShopId)} onClick={() => decide(shop, 'approve')}>
                    <BadgeCheck size={16} aria-hidden="true" /> {busyShopId === shop.id ? 'Saving…' : 'Approve shop'}
                  </button>
                  {rejectingShopId === shop.id ? (
                    <>
                      <button className="button button--danger" type="button" disabled={Boolean(busyShopId)} onClick={() => decide(shop, 'reject')}>Confirm rejection</button>
                      <button className="button button--outline-dark" type="button" disabled={Boolean(busyShopId)} onClick={() => { setRejectingShopId(''); setRejectionReason(''); setActionError('') }}>Cancel</button>
                    </>
                  ) : (
                    <button className="button button--outline-dark" type="button" disabled={Boolean(busyShopId)} onClick={() => { setRejectingShopId(shop.id); setRejectionReason(''); setActionError('') }}>Reject shop</button>
                  )}
                </div>
              </article>
            ))}
          </section>
        )}
      </main>
    </div>
  )
}
