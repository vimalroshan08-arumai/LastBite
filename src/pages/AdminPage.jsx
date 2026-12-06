import { useEffect, useState } from 'react'
import { BadgeCheck, Clock3, LogOut, MapPin, ShieldCheck, Store } from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { api } from '../api/client.js'
import { useApp } from '../state/useApp.js'
import { Brand } from '../components/Brand.jsx'
import { adminAnalyticsParams, adminDashboardState } from '../utils/adminDashboard.js'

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

function dateOnly(date) {
  return date.toISOString().slice(0, 10)
}

function rangeForDays(days) {
  const to = new Date()
  const from = new Date(to)
  from.setUTCDate(from.getUTCDate() - days + 1)
  return { from: dateOnly(from), to: dateOnly(to) }
}

function number(value) {
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(value ?? 0)
}

function money(value) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value ?? 0)
}

function reference(value) {
  return value ? `#${value.slice(0, 8)}` : 'Record reference unavailable'
}

function MetricCard({ label, value, detail, icon: Icon }) {
  return (
    <article className="admin-metric-card">
      <div className="admin-metric-label"><span>{label}</span>{Icon && <Icon size={17} aria-hidden="true" />}</div>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </article>
  )
}

function ChartPanel({ title, children, className = '' }) {
  return (
    <section className={`admin-panel ${className}`}>
      <h2>{title}</h2>
      {children}
    </section>
  )
}

function ChartEmpty({ children }) {
  return <div className="admin-chart-empty">{children}</div>
}

function AdminOverview() {
  const [period, setPeriod] = useState('30')
  const [dates, setDates] = useState(() => rangeForDays(30))
  const [search, setSearch] = useState({ shop: '', listing: '', status: '' })
  const [appliedSearch, setAppliedSearch] = useState(search)
  const [response, setResponse] = useState({ key: '', data: null, error: '' })
  const [reload, setReload] = useState(0)
  const requestKey = JSON.stringify({ dates, appliedSearch, reload })
  const loading = response.key !== requestKey
  const error = response.key === requestKey ? response.error : ''
  const state = adminDashboardState({ loading, error, data: response.key === requestKey ? response.data : null })

  useEffect(() => {
    let active = true
    api.admin.analytics(adminAnalyticsParams({ ...dates, ...appliedSearch }))
      .then((result) => {
        if (active) setResponse({ key: requestKey, data: result, error: '' })
      })
      .catch((requestError) => {
        if (active) setResponse({ key: requestKey, data: null, error: requestError.message || 'Analytics could not be loaded.' })
      })
    return () => { active = false }
  }, [dates, appliedSearch, reload, requestKey])

  function choosePeriod(days) {
    setPeriod(String(days))
    setDates(rangeForDays(days))
  }

  function submitFilters(event) {
    event.preventDefault()
    setAppliedSearch({ ...search })
  }

  return (
    <div className="admin-overview">
      <div className="page-welcome">
        <div>
          <span className="section-eyebrow">Admin workspace</span>
          <h1>Operations overview</h1>
          <p>Marketplace health, reservations, and estimated impact.</p>
        </div>
      </div>
      <form className="admin-filters" onSubmit={submitFilters}>
        <fieldset className="admin-range-options">
          <legend>Date range</legend>
          {[7, 30, 90].map((days) => (
            <button
              className={period === String(days) ? 'is-selected' : ''}
              type="button"
              key={days}
              aria-pressed={period === String(days)}
              onClick={() => choosePeriod(days)}
            >{days} days</button>
          ))}
          <button
            className={period === 'custom' ? 'is-selected' : ''}
            type="button"
            aria-pressed={period === 'custom'}
            onClick={() => setPeriod('custom')}
          >Custom</button>
        </fieldset>
        <label>From
          <input type="date" value={dates.from} onChange={(event) => { setPeriod('custom'); setDates((value) => ({ ...value, from: event.target.value })) }} required />
        </label>
        <label>To
          <input type="date" value={dates.to} onChange={(event) => { setPeriod('custom'); setDates((value) => ({ ...value, to: event.target.value })) }} required />
        </label>
        <label>Shop
          <input value={search.shop} onChange={(event) => setSearch((value) => ({ ...value, shop: event.target.value }))} placeholder="Search shops" maxLength={120} />
        </label>
        <label>Listing
          <input value={search.listing} onChange={(event) => setSearch((value) => ({ ...value, listing: event.target.value }))} placeholder="Search listings" maxLength={120} />
        </label>
        <label>Reservation status
          <select value={search.status} onChange={(event) => setSearch((value) => ({ ...value, status: event.target.value }))}>
            <option value="">All statuses</option>
            <option value="RESERVED">Reserved</option>
            <option value="READY_FOR_PICKUP">Ready for pickup</option>
            <option value="COLLECTED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="EXPIRED">Expired</option>
          </select>
        </label>
        <button className="button button--green admin-filter-button" type="submit">Apply filters</button>
      </form>
      <p className="admin-period-note">Shop, listing, and reservation-status filters narrow the reservation and shop tables. Summary cards and trend charts remain marketplace-wide for the selected date range.</p>

      {state === 'loading' && (
        <div className="admin-state" role="status" aria-live="polite">
          <span className="admin-loader" aria-hidden="true" /><strong>Loading operations data…</strong>
        </div>
      )}
      {state === 'error' && (
        <div className="admin-state admin-state--error" role="alert">
          <strong>Couldn’t load the admin overview</strong><span>{error}</span>
          <button className="button button--outline-dark button--small" type="button" onClick={() => setReload((value) => value + 1)}>Try again</button>
        </div>
      )}
      {state === 'empty' && (
        <div className="admin-state admin-state--empty" role="status">
          <strong>No analytics data available</strong><p>Try another date range or check again later.</p>
        </div>
      )}
      {state === 'ready' && (
        <>
          <p className="admin-period-note">Activity period: {response.data.period.from} to {response.data.period.to}. Reservations use creation time, completions use pickup time, cancellations use cancellation time, and expired reservations use their final update time. Account and active-inventory cards show current totals.</p>
          <section className="admin-metric-grid" aria-label="Marketplace summary">
            <MetricCard label="Shopper accounts" value={number(response.data.summary.shoppers)} detail="Active accounts" icon={Store} />
            <MetricCard label="Shop accounts" value={number(response.data.summary.shopAccounts)} detail="Active accounts" icon={Store} />
            <MetricCard label="Active listings" value={number(response.data.summary.activeListings)} detail={`${number(response.data.summary.listingsNearingExpiry)} expire within 24 hours`} />
            <MetricCard label="Reservations created" value={number(response.data.summary.reservations.created)} detail={`${number(response.data.summary.reservations.completed)} completed · ${number(response.data.summary.reservations.cancelled)} cancelled · ${number(response.data.summary.reservations.expired)} expired`} />
            <MetricCard label="Shops awaiting verification" value={number(response.data.summary.shopsAwaitingVerification)} icon={ShieldCheck} />
            <MetricCard label="Completed pickups" value={number(response.data.summary.completedPickups)} detail="Pickup confirmed in the selected period" icon={BadgeCheck} />
            <MetricCard label="Estimated food rescued" value={`${number(response.data.summary.foodRescuedKg)} kg`} detail="From completed-pickup impact records" />
            <MetricCard label="Estimated CO₂e avoided" value={`${number(response.data.summary.co2eAvoidedKg)} kg`} detail="Project-configured impact estimate" />
            <MetricCard label="Estimated order value" value={money(response.data.summary.estimatedOrderValue)} detail="Completed reservations; payment occurs at pickup" />
            <MetricCard label="Current favorites from period" value={number(response.data.summary.favoritesAdded)} detail="Saved rows created in this period" />
          </section>
          <p className="admin-estimate-note">
            Estimated order value = sum of completed reservation totals (INR) for pickups in this period. It is not verified revenue; LastBite does not process payment.
            Food and CO₂e follow stored impact records and the configured factor, not a new dashboard estimate.
          </p>

          <div className="admin-chart-grid">
            <ChartPanel title="Reservations and completed pickups" className="admin-chart-panel">
              {response.data.trends.length ? (
                <div className="admin-chart" role="img" aria-label="Daily reservations and completed pickups trend">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={response.data.trends} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
                      <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" />
                      <XAxis dataKey="date" tick={{ fill: 'var(--muted)', fontSize: 10 }} tickFormatter={(value) => value.slice(5)} />
                      <YAxis allowDecimals={false} tick={{ fill: 'var(--muted)', fontSize: 10 }} />
                      <Tooltip />
                      <Legend />
                      <Area type="monotone" dataKey="reservations" name="Reservations" stroke="var(--leaf)" fill="var(--mint)" />
                      <Area type="monotone" dataKey="completedPickups" name="Completed pickups" stroke="var(--coral)" fill="#f3ddd4" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : <ChartEmpty>No reservation activity for this date range.</ChartEmpty>}
              <details className="admin-chart-data">
                <summary>View chart data table</summary>
                <div className="admin-table-wrap"><table className="admin-table">
                  <thead><tr><th>Date</th><th>Reservations</th><th>Completed pickups</th></tr></thead>
                  <tbody>{response.data.trends.map((point) => <tr key={point.date}><th scope="row">{point.date}</th><td>{number(point.reservations)}</td><td>{number(point.completedPickups)}</td></tr>)}</tbody>
                </table></div>
              </details>
            </ChartPanel>
            <ChartPanel title="Estimated order value" className="admin-chart-panel">
              {response.data.trends.some((point) => point.estimatedOrderValue > 0) ? (
                <div className="admin-chart" role="img" aria-label="Daily estimated order value based on completed reservations">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={response.data.trends} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
                      <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" />
                      <XAxis dataKey="date" tick={{ fill: 'var(--muted)', fontSize: 10 }} tickFormatter={(value) => value.slice(5)} />
                      <YAxis tick={{ fill: 'var(--muted)', fontSize: 10 }} />
                      <Tooltip formatter={(value) => money(value)} />
                      <Bar dataKey="estimatedOrderValue" name="Estimated order value (INR)" fill="var(--leaf)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <ChartEmpty>No completed-pickup value in this date range.</ChartEmpty>}
              <details className="admin-chart-data">
                <summary>View chart data table</summary>
                <div className="admin-table-wrap"><table className="admin-table">
                  <thead><tr><th>Date</th><th>Estimated order value (INR)</th></tr></thead>
                  <tbody>{response.data.trends.map((point) => <tr key={point.date}><th scope="row">{point.date}</th><td>{money(point.estimatedOrderValue)}</td></tr>)}</tbody>
                </table></div>
              </details>
            </ChartPanel>
            <ChartPanel title="Active listing trend" className="admin-chart-panel">
              <ChartEmpty>{response.data.trackingLimitations.activeListingsTrend}</ChartEmpty>
            </ChartPanel>
            <ChartPanel title="Shopper reservation funnel" className="admin-chart-panel">
              <div className="admin-funnel">
                {response.data.funnel.map((item, index) => {
                  const largest = Math.max(1, ...response.data.funnel.filter((step) => typeof step.count === 'number').map((step) => step.count))
                  const percentage = typeof item.count === 'number' ? Math.max(4, item.count / largest * 100) : 0
                  return (
                    <div className="admin-funnel-step" key={item.stage}>
                      <div><span>{index + 1}. {item.stage}</span><strong>{item.count === null ? 'Not tracked' : number(item.count)}</strong></div>
                      <span className="admin-funnel-track"><i style={{ width: `${percentage}%` }} /></span>
                    </div>
                  )
                })}
                <small>Listing views and failed attempts are not stored, so discovery-to-pickup conversion cannot yet be calculated.</small>
              </div>
            </ChartPanel>
          </div>

          <div className="admin-activity-grid">
            <ChartPanel title="Listing operations">
              <dl className="admin-shopper-activity">
                <div><dt>Created during period</dt><dd>{number(response.data.listingOperations.createdInPeriod)}</dd></div>
                <div><dt>Currently published (active)</dt><dd>{number(response.data.listingOperations.currentStatuses.ACTIVE)}</dd></div>
                <div><dt>Currently sold out</dt><dd>{number(response.data.listingOperations.currentStatuses.SOLD_OUT)}</dd></div>
                <div><dt>Currently expired</dt><dd>{number(response.data.listingOperations.currentStatuses.EXPIRED)}</dd></div>
                <div><dt>Last updated during period</dt><dd>{number(response.data.listingOperations.lastUpdatedInPeriod)}</dd></div>
              </dl>
              <p className="admin-panel-note">Current statuses are snapshots. “Last updated” includes new listings and stores only each listing’s latest update—not every publication, edit, sold-out, or expiry transition.</p>
            </ChartPanel>
            <ChartPanel title="Shop activity and sales estimate">
              <p className="admin-panel-note">Listings created in period are grouped by their current status. Estimated order value uses completed reservation totals only.</p>
              {response.data.shopActivity.length ? (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead><tr><th>Shop</th><th>Listings created</th><th>Reservations</th><th>Pickups</th><th>Estimated order value</th></tr></thead>
                    <tbody>{response.data.shopActivity.map((shop) => (
                      <tr key={shop.shop}>
                        <th scope="row">{shop.shop}</th>
                        <td>
                          {number(shop.listingsCreated)} created
                          <small className="admin-cell-note">
                            {number(shop.listingStatuses.ACTIVE)} active · {number(shop.listingStatuses.SOLD_OUT)} sold out · {number(shop.listingStatuses.EXPIRED)} expired
                          </small>
                        </td>
                        <td>{number(shop.reservations)}</td>
                        <td>{number(shop.completedPickups)}</td>
                        <td>{money(shop.estimatedOrderValue)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : <ChartEmpty>No shop activity matches this period and filter.</ChartEmpty>}
              <small className="admin-panel-footnote">Listing edit, publication, sold-out, and expiry transition counts are not retained historically. Sales value is an estimate, not verified revenue.</small>
            </ChartPanel>
            <ChartPanel title="Shopper activity" className="admin-panel--full">
              <dl className="admin-shopper-activity">
                <div><dt>Listing views</dt><dd>Not tracked</dd></div>
                <div><dt>Current favorites created in period</dt><dd>{number(response.data.shopperActivity.favoritesAdded)}</dd></div>
                <div><dt>Reservation attempts</dt><dd>Not tracked</dd></div>
                <div><dt>Successful reservations</dt><dd>{number(response.data.shopperActivity.successfulReservations)}</dd></div>
                <div><dt>Cancellations</dt><dd>{number(response.data.summary.reservations.cancelled)}</dd></div>
                <div><dt>Completed pickups</dt><dd>{number(response.data.summary.completedPickups)}</dd></div>
              </dl>
              <p className="admin-panel-note">{response.data.shopperActivity.note}</p>
            </ChartPanel>
          </div>

          <ChartPanel title="Recent activity">
            {response.data.recentActivity.length ? (
              <ol className="admin-event-list">
                {response.data.recentActivity.map((event, index) => (
                  <li key={`${event.action}-${event.reference}-${index}`}>
                    <span className="admin-event-dot" aria-hidden="true" />
                    <div><strong>{activityLabel(event.action)}</strong><small>{event.recordType} {reference(event.reference)}</small></div>
                    <time dateTime={event.createdAt}>{submittedDate(event.createdAt)} · {new Intl.DateTimeFormat('en-IN', { timeStyle: 'short' }).format(new Date(event.createdAt))}</time>
                  </li>
                ))}
              </ol>
            ) : <ChartEmpty>No meaningful activity records in this date range.</ChartEmpty>}
          </ChartPanel>

          <ChartPanel title="Reservations">
            {response.data.recentReservations.length ? (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead><tr><th>Reference</th><th>Shop</th><th>Listing</th><th>Status</th><th>Created</th><th>Estimated order value</th></tr></thead>
                  <tbody>{response.data.recentReservations.map((reservation) => (
                    <tr key={reservation.reference}>
                      <th scope="row">{reference(reservation.reference)}</th>
                      <td>{reservation.shop}</td>
                      <td>{reservation.listings.join(', ')}</td>
                      <td>{reservation.status.replaceAll('_', ' ')}</td>
                      <td><time dateTime={reservation.createdAt}>{submittedDate(reservation.createdAt)}</time></td>
                      <td>{reservation.estimatedOrderValue === null ? '—' : money(reservation.estimatedOrderValue)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <ChartEmpty>No reservations match this date range and filters.</ChartEmpty>}
          </ChartPanel>
        </>
      )}
    </div>
  )
}

function activityLabel(action) {
  return ({
    'auth.register_shop': 'Shop registration',
    'reservation.created': 'Reservation created',
    'reservation.cancelled': 'Reservation cancelled',
    'reservation.collected': 'Pickup completed',
  })[action] || 'Marketplace activity'
}

export function AdminDashboardPage() {
  const { user, logout } = useApp()
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState('overview')
  const [shops, setShops] = useState([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [success, setSuccess] = useState('')
  const [busyShopId, setBusyShopId] = useState('')
  const [rejectingShopId, setRejectingShopId] = useState('')
  const [rejectionReason, setRejectionReason] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    if (activeTab !== 'verification') return undefined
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
  }, [reload, activeTab])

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
        <Brand />
        <nav className="admin-nav" aria-label="Admin navigation">
          <button type="button" className={activeTab === 'overview' ? 'active' : ''} aria-current={activeTab === 'overview' ? 'page' : undefined} onClick={() => setActiveTab('overview')}>Overview</button>
          <button type="button" className={activeTab === 'verification' ? 'active' : ''} aria-current={activeTab === 'verification' ? 'page' : undefined} onClick={() => { if (activeTab !== 'verification') { setLoading(true); setLoadError(''); setActiveTab('verification') } }}>
            <ShieldCheck size={17} aria-hidden="true" /> Shop verification
          </button>
        </nav>
        <div className="admin-account">
          <span><strong>{user?.name || 'Administrator'}</strong><small>{user?.email}</small></span>
          <button className="button button--outline-dark button--small" type="button" onClick={signOut}>
            <LogOut size={15} aria-hidden="true" /> Sign out
          </button>
        </div>
      </header>
      <main className="admin-content">
        {activeTab === 'overview' ? <AdminOverview /> : (
          <>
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
          </>
        )}
      </main>
    </div>
  )
}
