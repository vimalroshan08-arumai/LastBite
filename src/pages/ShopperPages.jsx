import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { ArrowDownToLine, ArrowLeft, ArrowRight, BadgePercent, Check, Clock3, Grid2X2, Heart, Info, Leaf, List, MapPin, Minus, Navigation, PackageCheck, Plus, Search, Share2, ShoppingBag, SlidersHorizontal, Store, X } from 'lucide-react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { ListingCard } from '../components/ListingCard.jsx'
import { useApp } from '../state/useApp.js'
import { CATEGORIES, DEFAULT_CITY, DEFAULT_DISTRICT, DEFAULT_RADIUS_KM } from '../data/mockData.js'
import { formatINR } from '../utils/currency.js'

const Area = lazy(() => import('recharts').then((module) => ({ default: module.Area })))
const AreaChart = lazy(() => import('recharts').then((module) => ({ default: module.AreaChart })))
const CartesianGrid = lazy(() => import('recharts').then((module) => ({ default: module.CartesianGrid })))
const ResponsiveContainer = lazy(() => import('recharts').then((module) => ({ default: module.ResponsiveContainer })))
const Tooltip = lazy(() => import('recharts').then((module) => ({ default: module.Tooltip })))
const XAxis = lazy(() => import('recharts').then((module) => ({ default: module.XAxis })))
const YAxis = lazy(() => import('recharts').then((module) => ({ default: module.YAxis })))

export function ShopperHomePage() {
  const { user, listings, impact } = useApp()
  const district = user?.district || user?.city || DEFAULT_DISTRICT
  const nearby = listings.filter((listing) => listing.status === 'Active' && listing.district === district).slice(0, 4)
  const firstName = (user?.name || 'Jamie').split(' ')[0]
  const summary = impact || { foodKg: 0, moneySaved: 0, co2Kg: 0 }
  return <>
    <div className="page-welcome"><div><h1>Good afternoon, {firstName}.</h1><p>We found good local finds in {district}, Tamil Nadu.</p></div><Link className="button button--green" to="/shopper/browse">Browse all food <ArrowRight size={16} /></Link></div>
    <section className="impact-summary" aria-label="Estimated impact summary"><SummaryItem icon={<Leaf size={18} />} label="Food rescued" value={`${Number(summary.foodKg).toFixed(1)} kg`} /><SummaryItem icon={<BadgePercent size={18} />} label="Money saved" value={formatINR(summary.moneySaved)} /><SummaryItem icon={<Navigation size={18} />} label="CO₂e avoided" value={`${Number(summary.co2Kg).toFixed(1)} kg`} /><span className="impact-summary-note">Estimated impact</span></section>
    <section className="shelf-section"><div className="section-title-row"><div><span className="section-eyebrow">Fresh from nearby</span><h2>Today’s rescue shelf</h2></div><Link className="text-link" to="/shopper/browse">View all <ArrowRight size={15} /></Link></div><div className="category-shortcuts">{CATEGORIES.slice(1, 6).map((category, index) => <Link key={category} to={`/shopper/browse?category=${encodeURIComponent(category)}`} className={`category-shortcut category-shortcut--${index}`}><span>{['B', 'P', 'M', 'D', 'P'][index]}</span>{category}<ArrowRight size={14} /></Link>)}</div>{nearby.length ? <div className="listing-grid">{nearby.map((listing) => <ListingCard key={listing.id} listing={listing} />)}</div> : <EmptyState title="The shelf is quiet right now" text="Try a wider search or check back later for new local finds." action="Browse all food" to="/shopper/browse" />}</section>
    <section className="local-note"><div className="local-note-icon"><MapPin size={19} /></div><div><strong>Good finds, close by.</strong><span>Listings are sample data from the Tamil Nadu districts.</span></div><Link to="/shopper/profile">Update location <ArrowRight size={14} /></Link></section>
  </>
}

function SummaryItem({ icon, label, value }) {
  return <div className="summary-item"><span className="summary-icon">{icon}</span><span className="summary-copy"><small>{label}</small><strong>{value}</strong></span></div>
}

export function BrowsePage() {
  const { listings, searchListings, user } = useApp()
  const [params, setParams] = useSearchParams()
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  const [view, setView] = useState('grid')
  const [distance, setDistance] = useState(Number(params.get('distance') || DEFAULT_RADIUS_KM))
  const [priceMax, setPriceMax] = useState(Number(params.get('max') || 700))
  const [expiresSoon, setExpiresSoon] = useState(false)
  const district = params.get('district') || DEFAULT_DISTRICT
  const districts = [...new Set(listings.map((listing) => listing.district).filter(Boolean))]
  const category = params.get('category') || 'All food'
  const query = params.get('q') || ''
  const sort = params.get('sort') || 'Recommended'
  const locationAvailable = Number.isFinite(user?.latitude) && Number.isFinite(user?.longitude)
  const [results, setResults] = useState(listings)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let active = true
    const timer = window.setTimeout(async () => {
      setLoading(true)
      try {
        const found = await searchListings({
          q: query || undefined,
          category: category === 'All food' ? undefined : category === 'Desserts' ? 'Sweets' : category,
          district: district === 'All Tamil Nadu' ? undefined : district,
          maxPrice: priceMax,
          expiresWithinHours: expiresSoon ? 5 : undefined,
          sort: sort === 'Nearest first' ? 'distance' : sort === 'Price: low to high' ? 'price' : sort === 'Expiring soon' ? 'expiry' : 'newest',
          ...(locationAvailable
            ? { latitude: user.latitude, longitude: user.longitude, distanceKm: distance }
            : {}),
        })
        if (active) setResults(found)
      } catch (error) {
        if (active) toast.error(error.message || 'Listings could not be loaded.')
      } finally {
        if (active) setLoading(false)
      }
    }, 250)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [searchListings, query, category, district, priceMax, distance, expiresSoon, sort, locationAvailable, user?.latitude, user?.longitude])

  const visible = useMemo(() => {
    let result = results.filter((listing) => listing.status === 'Active' && listing.quantity > 0)
    if (expiresSoon) result = result.filter((listing) => listing.expiryHours <= 5)
    return result
  }, [results, expiresSoon])

  function updateParam(key, value) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  function clearFilters() {
    setParams({})
    setDistance(DEFAULT_RADIUS_KM)
    setPriceMax(700)
    setExpiresSoon(false)
  }

  return <>
    <div className="page-welcome browse-welcome"><div><span className="section-eyebrow">{district === 'All Tamil Nadu' ? 'Tamil Nadu' : `${district}, Tamil Nadu`} · {district === 'All Tamil Nadu' ? 'all districts' : locationAvailable ? `${distance} km radius` : 'location not set'}</span><h1>Browse the rescue shelf</h1><p>Good food, ready for a new home today.</p></div><span className="sample-label"><i /> LIVE LISTINGS</span></div>
    <div className="browse-search-row"><label className="browse-search"><Search size={18} /><input value={query} onChange={(event) => updateParam('q', event.target.value)} placeholder="Search food, shop, or category" aria-label="Search listings" />{query && <button aria-label="Clear search" onClick={() => updateParam('q', '')}><X size={16} /></button>}</label><label className="district-select"><MapPin size={15} /><select aria-label="District" value={district} onChange={(event) => updateParam('district', event.target.value === DEFAULT_DISTRICT ? '' : event.target.value)}><option value={DEFAULT_DISTRICT}>{DEFAULT_DISTRICT}</option>{districts.filter((item) => item !== DEFAULT_DISTRICT).map((item) => <option key={item} value={item}>{item}</option>)}<option value="All Tamil Nadu">All Tamil Nadu</option></select></label><button className="button button--filter" onClick={() => setMobileFiltersOpen(true)}><SlidersHorizontal size={16} /> Filters</button></div>
    <div className="browse-categories" role="group" aria-label="Food categories">{CATEGORIES.map((item) => <button key={item} className={item === category ? 'category-tab is-active' : 'category-tab'} onClick={() => updateParam('category', item === 'All food' ? '' : item)}>{item}</button>)}</div>
    <div className="browse-layout"><aside className="filter-sidebar"><FilterPanel district={district} distance={distance} setDistance={setDistance} locationAvailable={locationAvailable} priceMax={priceMax} setPriceMax={setPriceMax} expiresSoon={expiresSoon} setExpiresSoon={setExpiresSoon} clearFilters={clearFilters} /></aside><section className="browse-results"><div className="results-heading"><span><strong>{visible.length}</strong> good finds{loading ? ' · Updating…' : ''}</span><div className="results-controls"><label>Sort by <select value={sort} onChange={(event) => updateParam('sort', event.target.value)}><option>Recommended</option><option>Nearest first</option><option>Price: low to high</option><option>Expiring soon</option></select></label><div className="view-toggle" aria-label="Display mode"><button className={view === 'grid' ? 'is-active' : ''} aria-label="Grid view" onClick={() => setView('grid')}><Grid2X2 size={16} /></button><button className={view === 'list' ? 'is-active' : ''} aria-label="List view" onClick={() => setView('list')}><List size={17} /></button></div></div></div>{visible.length ? <div className={view === 'grid' ? 'listing-grid' : 'listing-list'}>{visible.map((listing) => <ListingCard key={listing.id} listing={listing} list={view === 'list'} />)}</div> : <EmptyState title="No good finds with those filters" text="Try adjusting a filter or clearing them to see more nearby food." action="Clear filters" onClick={clearFilters} />}</section></div>
    {mobileFiltersOpen && <div className="drawer-backdrop" role="presentation" onClick={() => setMobileFiltersOpen(false)}><aside className="filter-drawer" role="dialog" aria-modal="true" aria-label="Food filters" onClick={(event) => event.stopPropagation()}><div className="drawer-heading"><strong>Filters</strong><button className="icon-button" aria-label="Close filters" onClick={() => setMobileFiltersOpen(false)}><X size={19} /></button></div><FilterPanel district={district} distance={distance} setDistance={setDistance} locationAvailable={locationAvailable} priceMax={priceMax} setPriceMax={setPriceMax} expiresSoon={expiresSoon} setExpiresSoon={setExpiresSoon} clearFilters={clearFilters} /><button className="button button--green button--full" onClick={() => setMobileFiltersOpen(false)}>Show {visible.length} finds <ArrowRight size={16} /></button></aside></div>}
  </>
}

function FilterPanel({ district, distance, setDistance, locationAvailable, priceMax, setPriceMax, expiresSoon, setExpiresSoon, clearFilters }) {
  return <div className="filter-panel"><div className="filter-title"><strong>Refine your shelf</strong><button className="link-button" onClick={clearFilters}>Clear all</button></div><label className="filter-control">Distance from your location <strong>{distance} km</strong><input type="range" min="1" max="50" step="1" disabled={!locationAvailable || district === 'All Tamil Nadu'} value={distance} onChange={(event) => setDistance(Number(event.target.value))} /></label>{!locationAvailable && <small className="filter-note">Add your location in profile to use distance filtering.</small>}<label className="filter-control">Max price <strong>{formatINR(priceMax)}</strong><input type="range" min="50" max="1200" step="50" value={priceMax} onChange={(event) => setPriceMax(Number(event.target.value))} /></label><label className="filter-check"><input type="checkbox" checked={expiresSoon} onChange={(event) => setExpiresSoon(event.target.checked)} /><span>Expiring within 5 hours</span></label><div className="filter-note"><Clock3 size={15} /><span>Pickup windows are set by each shop. Check the listing before reserving.</span></div></div>
}

export function ListingDetailPage() {
  const { listingId } = useParams()
  const location = useLocation()
  const routeBase = location.pathname.startsWith('/listing/') ? '' : '/shopper'
  const { user, listings, favorites, toggleFavorite, loadListing } = useApp()
  const navigate = useNavigate()
  const listing = listings.find((item) => item.id === listingId)
  const [loadError, setLoadError] = useState(null)
  useEffect(() => {
    if (listing) return
    let active = true
    loadListing(listingId)
      .catch((error) => {
        if (active) {
          setLoadError({ listingId, message: error.message || 'Listing could not be loaded.' })
          toast.error(error.message || 'Listing could not be loaded.')
        }
      })
    return () => { active = false }
  }, [listing, listingId, loadListing])
  if (!listing) return loadError?.listingId === listingId ? <EmptyState title="This listing has moved on" text={loadError.message} action="Browse other nearby finds" to={`${routeBase}/browse`} /> : <div className="chart-loading">Loading listing…</div>
  const isSaved = favorites.includes(listing.id)
  const discount = Math.round((1 - listing.price / listing.originalPrice) * 100)
  async function saveListing() {
    if (!user) {
      navigate('/sign-in?role=shopper', { state: { from: location.pathname } })
      return
    }
    try {
      const saved = await toggleFavorite(listing.id)
      toast.success(saved ? 'Saved for later.' : 'Removed from saved food.')
    } catch (error) {
      toast.error(error.message || 'This listing could not be saved.')
    }
  }
  return <div className="listing-detail-page"><Link className="back-link" to={`${routeBase}/browse`}><ArrowLeft size={15} /> Back to the rescue shelf</Link><div className="listing-detail-grid"><div className="detail-photo-wrap"><img src={listing.image} alt={listing.name} /><span className="discount-tag">{discount}% less</span></div><div className="detail-copy"><span className="section-eyebrow">{listing.category} · Current listing</span><h1>{listing.name}</h1><Link className="detail-shop" to="#shop-info"><Store size={16} /> {listing.shopName} <span>·</span><MapPin size={15} /> {listing.shopArea}, {listing.district}, Tamil Nadu <span>·</span> {Number.isFinite(listing.distance) ? `${listing.distance.toFixed(1)} km` : 'Nearby'}</Link><p className="detail-description">{listing.description}</p><div className="detail-price"><strong>{formatINR(listing.price)}</strong><del>{formatINR(listing.originalPrice)}</del><span>Save {formatINR(listing.originalPrice - listing.price)}</span></div><div className="detail-availability"><span className={listing.quantity <= 2 ? 'availability-low' : ''}><PackageCheck size={16} /> {listing.quantity} available</span><span><Clock3 size={16} /> Best collected in {listing.expiryHours} hours</span></div><div className="pickup-block"><span>Pickup window</span><strong>{listing.pickupWindow}</strong><small><MapPin size={13} /> {listing.shopArea}, {listing.district}, Tamil Nadu</small></div><div className="detail-actions"><Link className="button button--green" to={`${routeBase}/reserve/${listing.id}`}>Reserve this find <ArrowRight size={16} /></Link><button className={`button button--save${isSaved ? ' is-saved' : ''}`} onClick={saveListing}><Heart size={17} fill={isSaved ? 'currentColor' : 'none'} /> {isSaved ? 'Saved' : 'Save'}</button></div><p className="expiry-warning"><Info size={16} /> Please check the expiry information and collection instructions before reserving.</p></div></div><div className="detail-information"><section><h2>What’s inside</h2><p>{listing.ingredients}</p><span className="detail-subheading">Allergens</span><p>{listing.allergens}</p></section><section id="shop-info"><h2>Collection details</h2><p>{listing.collectionInstructions || 'Ask for your LastBite reservation at the counter during the pickup window.'}</p><span className="detail-subheading">Shop</span><p>{listing.shopName}<br />{listing.shopArea}, {listing.district}, Tamil Nadu</p></section><section><h2>Good food, lighter footprint</h2><p>Environmental impact is estimated from completed pickups and the factors configured by LastBite.</p><span className="impact-stamp"><Leaf size={16} /> Estimated impact</span></section></div></div>
}

export function ReservationPage() {
  const { listingId } = useParams()
  const { listings, loadListing, createReservation } = useApp()
  const navigate = useNavigate()
  const listing = listings.find((item) => item.id === listingId)
  const [quantity, setQuantity] = useState(1)
  const [pickupSlot, setPickupSlot] = useState('')
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState(null)
  const [saving, setSaving] = useState(false)
  const slots = listing?.pickupSlots || []
  const selectedPickupSlot = pickupSlot || slots[0]?.id || ''
  useEffect(() => {
    if (listing) return
    let active = true
    loadListing(listingId)
      .catch((requestError) => {
        if (active) setLoadError({ listingId, message: requestError.message || 'Listing could not be loaded.' })
      })
    return () => { active = false }
  }, [listing, listingId, loadListing])
  if (!listing) return loadError?.listingId === listingId ? <EmptyState title="This listing has moved on" text={loadError.message} action="Browse the rescue shelf" to="/shopper/browse" /> : <div className="chart-loading">Loading pickup options…</div>

  async function confirmReservation() {
    if (!selectedPickupSlot) return setError('Choose a pickup window before confirming.')
    setError('')
    setSaving(true)
    try {
      const order = await createReservation(listing.id, selectedPickupSlot, quantity)
      navigate('/shopper/reservation-success', { state: { order } })
      toast.success('Your good find is reserved.')
    } catch (requestError) {
      setError(requestError.message || 'This reservation could not be completed.')
    } finally {
      setSaving(false)
    }
  }

  return <div className="reservation-page"><Link className="back-link" to={`/shopper/listing/${listing.id}`}><ArrowLeft size={15} /> Back to listing</Link><div className="reservation-layout"><section className="reservation-main"><span className="section-eyebrow">One last step</span><h1>Reserve your good find.</h1><p className="reservation-lede">Choose a pickup window and quantity. The shop will have it ready for you.</p><div className="reservation-item"><img src={listing.image} alt="" /><div><span>{listing.shopName}</span><strong>{listing.name}</strong><small><MapPin size={13} /> {listing.shopArea}, {listing.district}, Tamil Nadu</small></div></div><fieldset className="pickup-slots"><legend>Choose a pickup window</legend>{slots.filter((slot) => slot.available > 0).map((slot) => <label key={slot.id} className={selectedPickupSlot === slot.id ? 'pickup-slot is-selected' : 'pickup-slot'}><input type="radio" name="pickup" value={slot.id} checked={selectedPickupSlot === slot.id} onChange={() => { setPickupSlot(slot.id); setError('') }} /><span className="radio-mark" /><span><strong>{slot.label}</strong><small>{slot.available} pickup place{slot.available === 1 ? '' : 's'} available</small></span><Check size={17} /></label>)}</fieldset>{!slots.some((slot) => slot.available > 0) && <p className="form-error" role="status">No pickup windows are available for this listing.</p>}{error && <p className="form-error" role="alert">{error}</p>}<div className="reservation-expiry"><Clock3 size={16} /><span>Your reservation will be held for <strong>20 minutes</strong> after confirmation.</span></div></section><aside className="reservation-summary"><div className="summary-heading"><strong>Reservation summary</strong><span>Pay at pickup</span></div><div className="summary-listing"><span>{listing.name}</span><strong>{formatINR(listing.price * quantity)}</strong></div><div className="quantity-control"><span>Quantity</span><div><button aria-label="Decrease quantity" disabled={quantity <= 1} onClick={() => setQuantity(Math.max(1, quantity - 1))}><Minus size={14} /></button><strong>{quantity}</strong><button aria-label="Increase quantity" disabled={quantity >= listing.quantity} onClick={() => setQuantity(Math.min(listing.quantity, quantity + 1))}><Plus size={14} /></button></div></div><div className="summary-savings"><span>You save</span><strong>{formatINR((listing.originalPrice - listing.price) * quantity)}</strong></div><div className="summary-total"><span>Total</span><strong>{formatINR(listing.price * quantity)}</strong></div><button className="button button--green button--full" onClick={confirmReservation} disabled={saving || !slots.some((slot) => slot.available > 0)}>{saving ? 'Reserving…' : 'Confirm reservation'} {!saving && <ArrowRight size={16} />}</button><p className="summary-terms">No payment is taken through LastBite. Pay the shop when you collect.</p></aside></div></div>
}

export function ReservationSuccessPage() {
  const { state } = useLocation()
  const { orders } = useApp()
  const order = state?.order || orders[0]
  if (!order) return <EmptyState title="No reservation to show yet" text="Find something on the rescue shelf and reserve a pickup." action="Browse food" to="/shopper/browse" />
  return <div className="success-page"><span className="success-mark"><Check size={27} /></span><span className="section-eyebrow">Good find secured</span><h1>Your food has a new home.</h1><p className="success-lede">Show this collection code at the shop during your pickup window.</p><div className="collection-ticket"><div className="ticket-item"><img src={order.image} alt="" /><div><span>{order.shopName}</span><strong>{order.itemName}</strong></div></div><div className="ticket-code"><span>COLLECTION CODE</span><strong>{order.code}</strong></div><div className="ticket-meta"><div><span>Pickup</span><strong>{order.pickupWindow}</strong></div><div><span>Collect at</span><strong>{order.shopArea}, {order.district || DEFAULT_DISTRICT}, Tamil Nadu</strong></div></div><div className="ticket-bottom"><span>Pay at shop</span><strong>{formatINR(order.price)}</strong></div></div><div className="success-actions"><Link className="button button--green" to="/shopper/orders">View my orders <ArrowRight size={16} /></Link><Link className="button button--outline-dark" to="/shopper">Back to home</Link></div><p className="sample-data-note">Your reservation is stored with LastBite.</p></div>
}

export function OrdersPage() {
  const { orders } = useApp()
  const [tab, setTab] = useState('Upcoming')
  const filtered = orders.filter((order) => tab === 'Upcoming' ? ['Reserved', 'Ready for Pickup'].includes(order.status) : tab === 'Collected' ? order.status === 'Collected' : ['Cancelled', 'Expired'].includes(order.status))
  return <><div className="page-welcome"><div><span className="section-eyebrow">Your pickups</span><h1>My orders</h1><p>Keep your collection details close.</p></div></div><div className="orders-tabs" role="tablist">{['Upcoming', 'Collected', 'Cancelled'].map((item) => <button key={item} className={tab === item ? 'is-active' : ''} role="tab" aria-selected={tab === item} onClick={() => setTab(item)}>{item}<span>{orders.filter((order) => item === 'Upcoming' ? ['Reserved', 'Ready for Pickup'].includes(order.status) : item === 'Collected' ? order.status === 'Collected' : ['Cancelled', 'Expired'].includes(order.status)).length}</span></button>)}</div>{filtered.length ? <div className="orders-list">{filtered.map((order) => <OrderRow key={order.id} order={order} />)}</div> : <EmptyState title={`No ${tab.toLowerCase()} orders`} text="Your next good find is waiting on the rescue shelf." action="Browse food" to="/shopper/browse" />}</>
}

function OrderRow({ order }) {
  return <article className="order-row"><img src={order.image} alt="" /><div className="order-row-main"><span>{order.shopName} · {order.date}</span><strong>{order.itemName}</strong><div><span className={`status-tag status-tag--${order.status.toLowerCase().replaceAll(' ', '-')}`}>{order.status}</span><span>{order.pickupWindow}</span></div></div><div className="order-row-price"><strong>{formatINR(order.price)}</strong><span>Saved {formatINR(order.savings)}</span></div><Link className="button button--outline-dark button--small" to={`/shopper/orders/${order.id}`}>Details <ArrowRight size={14} /></Link></article>
}

export function OrderDetailPage() {
  const { orderId } = useParams()
  const { orders, getReservation, cancelReservation, reportReservation } = useApp()
  const order = orders.find((item) => item.id === orderId)
  const [loadError, setLoadError] = useState(null)
  useEffect(() => {
    if (order) return
    let active = true
    getReservation(orderId)
      .catch((error) => {
        if (active) {
          setLoadError({ orderId, message: error.message || 'Reservation could not be loaded.' })
          toast.error(error.message || 'Reservation could not be loaded.')
        }
      })
    return () => { active = false }
  }, [getReservation, order, orderId])
  if (!order) return loadError?.orderId === orderId ? <EmptyState title="We couldn’t find that order" text={loadError.message} action="View my orders" to="/shopper/orders" /> : <div className="chart-loading">Loading reservation…</div>
  async function cancelOrder() {
    if (!window.confirm('Cancel this reservation? The food will return to the shelf.')) return
    try {
      await cancelReservation(order.id)
      toast.success('Reservation cancelled.')
    } catch (error) {
      toast.error(error.message || 'Reservation could not be cancelled.')
    }
  }
  async function reportIssue() {
    const description = window.prompt('Tell us what went wrong:')
    if (!description?.trim()) return
    try {
      await reportReservation(order.id, { reason: 'Order issue', description: description.trim() })
      toast.success('Your report was sent to LastBite.')
    } catch (error) {
      toast.error(error.message || 'Your report could not be submitted.')
    }
  }
  return <div className="order-detail-page"><Link className="back-link" to="/shopper/orders"><ArrowLeft size={15} /> Back to my orders</Link><div className="order-detail-heading"><div><span className="section-eyebrow">Reservation {order.id}</span><h1>Order details</h1></div><span className={`status-tag status-tag--${order.status.toLowerCase().replaceAll(' ', '-')}`}>{order.status}</span></div><div className="order-detail-grid"><section className="order-detail-main"><img className="order-detail-image" src={order.image} alt={order.itemName} /><h2>{order.itemName}</h2><p>{order.shopName} · {order.shopArea}, {order.district || DEFAULT_DISTRICT}, Tamil Nadu</p><div className="collection-code-card"><span>COLLECTION CODE</span><strong>{order.code}</strong><small>Show this code at the shop counter.</small></div><div className="timeline"><div className="timeline-step is-done"><i /><div><strong>Reservation placed</strong><span>{order.date} · Confirmation saved</span></div></div><div className={order.status === 'Ready for Pickup' || order.status === 'Collected' ? 'timeline-step is-done' : 'timeline-step'}><i /><div><strong>Ready for pickup</strong><span>{order.pickupWindow}</span></div></div><div className={order.status === 'Collected' ? 'timeline-step is-done' : 'timeline-step'}><i /><div><strong>Collected</strong><span>Your shop confirms collection</span></div></div></div></section><aside className="order-detail-side"><h3>Pickup details</h3><span className="detail-subheading">When</span><p>{order.pickupWindow}</p><span className="detail-subheading">Where</span><p>{order.shopArea}, {order.district || DEFAULT_DISTRICT}, Tamil Nadu</p><span className="detail-subheading">Collection instructions</span><p>Ask for your LastBite order at the counter and show your code.</p><div className="price-breakdown"><div><span>Item total</span><span>{formatINR(order.price)}</span></div><div><span>You saved</span><span>−{formatINR(order.savings)}</span></div><div><strong>Pay at shop</strong><strong>{formatINR(order.price)}</strong></div></div><div className="order-impact-mini"><Leaf size={16} /><span>Estimated impact updates after collection is confirmed.</span></div><button className="button button--outline-dark button--full" onClick={() => toast('Shop contact information is not available yet.')}>Contact shop</button>{['Reserved', 'Ready for Pickup'].includes(order.status) && <button className="link-button order-cancel" onClick={cancelOrder}>Cancel reservation</button>}<button className="link-button order-cancel" onClick={reportIssue}>Report an issue</button></aside></div></div>
}

export function FavoritesPage() {
  const { favorites, listings } = useApp()
  const saved = listings.filter((item) => favorites.includes(item.id))
  return <><div className="page-welcome"><div><span className="section-eyebrow">Keep the good ones close</span><h1>Your saved food</h1><p>Listings you’ve bookmarked for later.</p></div></div>{saved.length ? <div className="listing-grid">{saved.map((listing) => <ListingCard key={listing.id} listing={listing} />)}</div> : <EmptyState title="No saved food yet" text="Tap the heart on a listing to keep it on this shelf." action="Browse food" to="/shopper/browse" />}</>
}

function ShopperImpactContent() {
  const { orders, impact, monthlyImpact, recentImpact, exportImpact } = useApp()
  const impactData = impact || { foodKg: 0, moneySaved: 0, co2Kg: 0, rescuedOrders: 0 }
  const monthlyData = monthlyImpact.length ? monthlyImpact : []
  const collected = orders.filter((order) => order.status === 'Collected' && !order.sample)
  const actualSavings = collected.reduce((sum, order) => sum + order.savings, 0)
  async function downloadImpact() {
    try {
      const report = await exportImpact()
      const url = URL.createObjectURL(new Blob([report.csv], { type: 'text/csv;charset=utf-8' }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = report.filename
      anchor.click()
      URL.revokeObjectURL(url)
      toast.success('Impact report downloaded.')
    } catch (error) {
      toast.error(error.message || 'Impact report could not be generated.')
    }
  }
  async function shareImpact() {
    const shareText = `I’m helping good food find a home with LastBite. Estimated impact: ${impactData.foodKg} kg rescued and ${formatINR(impactData.moneySaved)} saved.`
    try { if (navigator.share) await navigator.share({ title: 'My LastBite impact', text: shareText }); else { await navigator.clipboard.writeText(shareText); toast.success('Impact summary copied.') } } catch { toast('Share cancelled.') }
  }
  return <><div className="page-welcome"><div><span className="section-eyebrow">Every pickup counts</span><h1>Your impact</h1><p>A little good, added up over time.</p></div><div className="impact-actions"><button className="button button--outline-dark" onClick={downloadImpact}><ArrowDownToLine size={16} /> Download report</button><button className="button button--outline-dark" onClick={shareImpact}><Share2 size={16} /> Share impact</button></div></div><p className="sample-data-note sample-data-note--banner"><Info size={15} /> Impact values are estimates based on completed pickups and LastBite factors.</p><div className="impact-metrics"><ImpactMetric title="Food rescued" value={`${impactData.foodKg} kg`} meta="Estimated total" icon={<Leaf size={19} />} /><ImpactMetric title="Money saved" value={formatINR(impactData.moneySaved)} meta={actualSavings ? `${formatINR(actualSavings)} from collected pickups` : 'Estimated total'} icon={<BadgePercent size={19} />} /><ImpactMetric title="CO₂e avoided" value={`${impactData.co2Kg} kg`} meta="Illustrative estimate" icon={<Navigation size={19} />} /><ImpactMetric title="Rescued orders" value={impactData.rescuedOrders} meta="Completed pickups" icon={<ShoppingBag size={19} />} /></div><div className="impact-chart-layout"><section className="chart-panel"><div className="chart-heading"><div><span className="section-eyebrow">Estimated data</span><h2>Food rescued over time</h2></div><select aria-label="Impact time period" defaultValue="Last 6 months"><option>Last 6 months</option><option>This year</option></select></div><div className="impact-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={monthlyData} margin={{ top: 10, right: 7, bottom: 0, left: -18 }}><defs><linearGradient id="impactFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#78a76a" stopOpacity={0.28} /><stop offset="95%" stopColor="#78a76a" stopOpacity={0.02} /></linearGradient></defs><CartesianGrid stroke="#e9ece3" vertical={false} /><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#858c81', fontSize: 11 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: '#858c81', fontSize: 11 }} unit=" kg" /><Tooltip formatter={(value) => [`${value} kg`, 'Food rescued']} contentStyle={{ borderRadius: 8, borderColor: '#e4e6dc' }} /><Area type="monotone" dataKey="food" stroke="#39734e" strokeWidth={2.5} fill="url(#impactFill)" /></AreaChart></ResponsiveContainer></div></section><aside className="achievement-panel"><span className="achievement-mark"><Leaf size={20} /></span><span className="section-eyebrow">A small contribution</span><h2>Good things add up.</h2><p>Each pickup keeps good food in the neighborhood and gives a local shop a little more room to breathe.</p><Link className="text-link" to="/shopper/browse">Find your next rescue <ArrowRight size={15} /></Link></aside></div><section className="recent-impact"><div className="section-title-row"><div><span className="section-eyebrow">Recent activity</span><h2>Recent rescued food</h2></div><Link to="/shopper/orders" className="text-link">View orders <ArrowRight size={15} /></Link></div>{recentImpact.length ? recentImpact.map((item) => <div className="recent-impact-row" key={item.id}><div><strong>{item.itemName}</strong><span>{item.shopName} · {new Date(item.createdAt).toLocaleDateString()}</span></div><span className="impact-kg">{item.foodKg} kg</span></div>) : <p className="shop-empty-line">Completed pickups will appear here.</p>}</section></>
}

function ImpactMetric({ title, value, meta, icon }) {
  return <article className="impact-metric"><span className="metric-icon">{icon}</span><span className="section-eyebrow">{title}</span><strong>{value}</strong><small>{meta}</small></article>
}

export function ShopperProfilePage() {
  const { user, preferences, savePreferences, saveShopperProfile, logout, changePassword } = useApp()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(user?.name || '')
  const [phone, setPhone] = useState(user?.phone || '')
  const [city, setCity] = useState(user?.city || DEFAULT_CITY)
  const [district, setDistrict] = useState(user?.district || DEFAULT_DISTRICT)
  const [saved, setSaved] = useState(false)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  async function save(event) {
    event.preventDefault()
    try {
      await saveShopperProfile({ name, phone, city, district })
      setEditing(false)
      setSaved(true)
      toast.success('Profile updated.')
    } catch (error) {
      toast.error(error.message || 'Profile could not be saved.')
    }
  }
  async function saveLocation() {
    if (!navigator.geolocation) return toast.error('This browser does not provide location access.')
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        await saveShopperProfile({ latitude: coords.latitude, longitude: coords.longitude })
        toast.success('Your location is ready for distance filtering.')
      } catch (error) {
        toast.error(error.message || 'Location could not be saved.')
      }
    }, (error) => toast.error(error.message || 'Location permission was not granted.'))
  }
  async function updatePreference(values) {
    try {
      await savePreferences(values)
    } catch (error) {
      toast.error(error.message || 'Preference could not be saved.')
    }
  }
  async function updatePassword(event) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const currentPassword = String(form.get('currentPassword') || '')
    const newPassword = String(form.get('newPassword') || '')
    if (newPassword !== form.get('confirmPassword')) return setPasswordError('Those passwords don’t match.')
    setPasswordError('')
    try {
      await changePassword({ currentPassword, newPassword })
      formElement.reset()
      setPasswordOpen(false)
      toast.success('Password changed.')
    } catch (error) {
      setPasswordError(error.message || 'Password could not be changed.')
    }
  }
  async function signOut() {
    try {
      await logout()
      navigate('/')
    } catch (error) {
      toast.error(error.message || 'Could not revoke your session.')
      navigate('/')
    }
  }
  return <><div className="page-welcome"><div><span className="section-eyebrow">Your LastBite account</span><h1>Profile & settings</h1><p>Keep your pickup preferences up to date.</p></div></div><div className="profile-layout"><section className="profile-main"><div className="profile-heading"><span className="profile-photo">{(user?.name || 'L').slice(0,1).toUpperCase()}</span><div><strong>{user?.name || 'LastBite shopper'}</strong><span>{user?.email}</span></div>{!editing && <button className="button button--outline-dark button--small" onClick={() => setEditing(true)}>Edit profile</button>}</div>{editing ? <form className="form-stack profile-form" onSubmit={save}><label>Full name<input value={name} onChange={(event) => setName(event.target.value)} required /></label><label>Phone number<input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} /></label><label>City or neighborhood<input value={city} onChange={(event) => setCity(event.target.value)} required /></label><label>District<input value={district} onChange={(event) => setDistrict(event.target.value)} required /></label><div className="profile-form-actions"><button className="button button--green" type="submit">Save changes <Check size={15} /></button><button type="button" className="button button--outline-dark" onClick={() => setEditing(false)}>Cancel</button></div></form> : <div className="profile-info-grid"><div><span>Phone number</span><strong>{user?.phone || 'Not added'}</strong></div><div><span>Location</span><strong>{city || DEFAULT_CITY}, {district}</strong></div><div><span>Account type</span><strong>Shopper</strong></div><div><span>Distance search</span><strong>{user?.latitude !== undefined ? 'Location enabled' : 'Not set'}</strong><button className="link-button" type="button" onClick={saveLocation}>Use my current location</button></div></div>}{saved && <p className="success-inline"><Check size={15} /> Changes saved.</p>}</section><section className="profile-preferences"><h2>Pickup preferences</h2><label>Preferred distance<select value={preferences.distance || '10'} onChange={(event) => updatePreference({ distance: event.target.value })}><option value="1">Within 1 km</option><option value="3">Within 3 km</option><option value="5">Within 5 km</option><option value="10">Within 10 km</option><option value="25">Within 25 km</option></select></label><label className="profile-toggle"><span><strong>Nearby food alerts</strong><small>Hear when new surplus is listed.</small></span><input type="checkbox" checked={preferences.notify ?? true} onChange={(event) => updatePreference({ notify: event.target.checked })} /></label><label className="profile-toggle"><span><strong>Reservation reminders</strong><small>Get a reminder before pickup.</small></span><input type="checkbox" checked={preferences.pickupReminders ?? true} onChange={(event) => updatePreference({ pickupReminders: event.target.checked })} /></label><button className="profile-setting-link" onClick={() => setPasswordOpen(!passwordOpen)}><span>Change password<small>Update your account password.</small></span><ArrowRight size={15} /></button>{passwordOpen && <form className="form-stack" onSubmit={updatePassword}><label>Current password<input name="currentPassword" type="password" autoComplete="current-password" required /></label><label>New password<input name="newPassword" type="password" autoComplete="new-password" minLength={8} required /></label><label>Confirm new password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={8} required /></label>{passwordError && <p className="form-error" role="alert">{passwordError}</p>}<button className="button button--green" type="submit">Change password</button></form>}<button className="profile-setting-link" onClick={() => toast('Privacy controls are not configured yet.')}><span>Privacy and data<small>Manage your account data.</small></span><ArrowRight size={15} /></button><button className="profile-setting-link" onClick={() => toast('Support is not configured yet.')}><span>Help and support<small>We’re here to help.</small></span><ArrowRight size={15} /></button><button className="sign-out-button" onClick={signOut}>Sign out</button></section></div></>
}

function EmptyState({ title, text, action, to, onClick }) {
  return <div className="empty-state"><span><ShoppingBag size={23} /></span><h2>{title}</h2><p>{text}</p>{action && (to ? <Link className="button button--green" to={to}>{action} <ArrowRight size={15} /></Link> : <button className="button button--green" onClick={onClick}>{action}</button>)}</div>
}

export function ShopperImpactPage() {
  return <Suspense fallback={<div className="chart-loading">Loading impact chart…</div>}><ShopperImpactContent /></Suspense>
}