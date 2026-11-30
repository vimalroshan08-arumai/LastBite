import { lazy, Suspense, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, BadgePercent, Check, Clock3, Grid2X2, Heart, Info, Leaf, List, MapPin, Minus, Navigation, PackageCheck, Plus, Search, Share2, ShoppingBag, SlidersHorizontal, Store, X } from 'lucide-react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { ListingCard } from '../components/ListingCard.jsx'
import { useApp } from '../state/useApp.js'
import { CATEGORIES, DEFAULT_CITY, DEFAULT_DISTRICT, DEFAULT_RADIUS_KM, SAMPLE_IMPACT } from '../data/mockData.js'
import { formatINR } from '../utils/currency.js'

const Area = lazy(() => import('recharts').then((module) => ({ default: module.Area })))
const AreaChart = lazy(() => import('recharts').then((module) => ({ default: module.AreaChart })))
const CartesianGrid = lazy(() => import('recharts').then((module) => ({ default: module.CartesianGrid })))
const ResponsiveContainer = lazy(() => import('recharts').then((module) => ({ default: module.ResponsiveContainer })))
const Tooltip = lazy(() => import('recharts').then((module) => ({ default: module.Tooltip })))
const XAxis = lazy(() => import('recharts').then((module) => ({ default: module.XAxis })))
const YAxis = lazy(() => import('recharts').then((module) => ({ default: module.YAxis })))

export function ShopperHomePage() {
  const { user, listings } = useApp()
  const district = user?.district || user?.city || DEFAULT_DISTRICT
  const nearby = listings.filter((listing) => listing.status === 'Active' && listing.district === district).slice(0, 4)
  const firstName = (user?.name || 'Jamie').split(' ')[0]
  return <>
    <div className="page-welcome"><div><span className="sample-label"><i /> SAMPLE MARKETPLACE</span><h1>Good afternoon, {firstName}.</h1><p>We found good local finds in {district}, Tamil Nadu.</p></div><Link className="button button--green" to="/shopper/browse">Browse all food <ArrowRight size={16} /></Link></div>
    <section className="impact-summary" aria-label="Sample impact summary"><SummaryItem icon={<Leaf size={18} />} label="Food rescued" value={`${SAMPLE_IMPACT.foodKg} kg`} /><SummaryItem icon={<BadgePercent size={18} />} label="Money saved" value={formatINR(SAMPLE_IMPACT.moneySaved)} /><SummaryItem icon={<Navigation size={18} />} label="CO₂e avoided" value={`${SAMPLE_IMPACT.co2Kg} kg`} /><span className="impact-summary-note">Sample impact</span></section>
    <section className="shelf-section"><div className="section-title-row"><div><span className="section-eyebrow">Fresh from nearby</span><h2>Today’s rescue shelf</h2></div><Link className="text-link" to="/shopper/browse">View all <ArrowRight size={15} /></Link></div><div className="category-shortcuts">{CATEGORIES.slice(1, 6).map((category, index) => <Link key={category} to={`/shopper/browse?category=${encodeURIComponent(category)}`} className={`category-shortcut category-shortcut--${index}`}><span>{['B', 'P', 'M', 'D', 'P'][index]}</span>{category}<ArrowRight size={14} /></Link>)}</div>{nearby.length ? <div className="listing-grid">{nearby.map((listing) => <ListingCard key={listing.id} listing={listing} />)}</div> : <EmptyState title="The shelf is quiet right now" text="Try a wider search or check back later for new local finds." action="Browse all food" to="/shopper/browse" />}</section>
    <section className="local-note"><div className="local-note-icon"><MapPin size={19} /></div><div><strong>Good finds, close by.</strong><span>Listings are sample data from the Tamil Nadu districts.</span></div><Link to="/shopper/profile">Update location <ArrowRight size={14} /></Link></section>
  </>
}

function SummaryItem({ icon, label, value }) {
  return <div className="summary-item"><span className="summary-icon">{icon}</span><span className="summary-copy"><small>{label}</small><strong>{value}</strong></span></div>
}

export function BrowsePage() {
  const { listings } = useApp()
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

  const visible = useMemo(() => {
    let result = listings.filter((listing) => listing.status === 'Active' && listing.quantity > 0)
    if (category !== 'All food') result = result.filter((listing) => listing.category === category)
    if (query) result = result.filter((listing) => `${listing.name} ${listing.shopName} ${listing.category}`.toLowerCase().includes(query.toLowerCase()))
    if (district === 'All Tamil Nadu') result = result.filter((listing) => listing.price <= priceMax)
    else result = result.filter((listing) => listing.district === district && listing.distance <= distance && listing.price <= priceMax)
    if (expiresSoon) result = result.filter((listing) => listing.expiryHours <= 5)
    if (sort === 'Price: low to high') result.sort((a, b) => a.price - b.price)
    if (sort === 'Nearest first') result.sort((a, b) => a.distance - b.distance)
    if (sort === 'Expiring soon') result.sort((a, b) => a.expiryHours - b.expiryHours)
    return result
  }, [listings, category, query, district, distance, priceMax, expiresSoon, sort])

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
    <div className="page-welcome browse-welcome"><div><span className="section-eyebrow">{district === 'All Tamil Nadu' ? 'Tamil Nadu' : `${district}, Tamil Nadu`} · {district === 'All Tamil Nadu' ? 'all districts' : `${distance} km radius`}</span><h1>Browse the rescue shelf</h1><p>Good food, ready for a new home today.</p></div><span className="sample-label"><i /> SAMPLE LISTINGS</span></div>
    <div className="browse-search-row"><label className="browse-search"><Search size={18} /><input value={query} onChange={(event) => updateParam('q', event.target.value)} placeholder="Search food, shop, or category" aria-label="Search listings" />{query && <button aria-label="Clear search" onClick={() => updateParam('q', '')}><X size={16} /></button>}</label><label className="district-select"><MapPin size={15} /><select aria-label="District" value={district} onChange={(event) => updateParam('district', event.target.value === DEFAULT_DISTRICT ? '' : event.target.value)}><option value={DEFAULT_DISTRICT}>{DEFAULT_DISTRICT}</option>{districts.filter((item) => item !== DEFAULT_DISTRICT).map((item) => <option key={item} value={item}>{item}</option>)}<option value="All Tamil Nadu">All Tamil Nadu</option></select></label><button className="button button--filter" onClick={() => setMobileFiltersOpen(true)}><SlidersHorizontal size={16} /> Filters</button></div>
    <div className="browse-categories" role="group" aria-label="Food categories">{CATEGORIES.map((item) => <button key={item} className={item === category ? 'category-tab is-active' : 'category-tab'} onClick={() => updateParam('category', item === 'All food' ? '' : item)}>{item}</button>)}</div>
    <div className="browse-layout"><aside className="filter-sidebar"><FilterPanel district={district} distance={distance} setDistance={setDistance} priceMax={priceMax} setPriceMax={setPriceMax} expiresSoon={expiresSoon} setExpiresSoon={setExpiresSoon} clearFilters={clearFilters} /></aside><section className="browse-results"><div className="results-heading"><span><strong>{visible.length}</strong> good finds</span><div className="results-controls"><label>Sort by <select value={sort} onChange={(event) => updateParam('sort', event.target.value)}><option>Recommended</option><option>Nearest first</option><option>Price: low to high</option><option>Expiring soon</option></select></label><div className="view-toggle" aria-label="Display mode"><button className={view === 'grid' ? 'is-active' : ''} aria-label="Grid view" onClick={() => setView('grid')}><Grid2X2 size={16} /></button><button className={view === 'list' ? 'is-active' : ''} aria-label="List view" onClick={() => setView('list')}><List size={17} /></button></div></div></div>{visible.length ? <div className={view === 'grid' ? 'listing-grid' : 'listing-list'}>{visible.map((listing) => <ListingCard key={listing.id} listing={listing} list={view === 'list'} />)}</div> : <EmptyState title="No good finds with those filters" text="Try expanding the distance or clearing a filter to see more nearby food." action="Clear filters" onClick={clearFilters} />}</section></div>
    {mobileFiltersOpen && <div className="drawer-backdrop" role="presentation" onClick={() => setMobileFiltersOpen(false)}><aside className="filter-drawer" role="dialog" aria-modal="true" aria-label="Food filters" onClick={(event) => event.stopPropagation()}><div className="drawer-heading"><strong>Filters</strong><button className="icon-button" aria-label="Close filters" onClick={() => setMobileFiltersOpen(false)}><X size={19} /></button></div><FilterPanel district={district} distance={distance} setDistance={setDistance} priceMax={priceMax} setPriceMax={setPriceMax} expiresSoon={expiresSoon} setExpiresSoon={setExpiresSoon} clearFilters={clearFilters} /><button className="button button--green button--full" onClick={() => setMobileFiltersOpen(false)}>Show {visible.length} finds <ArrowRight size={16} /></button></aside></div>}
  </>
}

function FilterPanel({ district, distance, setDistance, priceMax, setPriceMax, expiresSoon, setExpiresSoon, clearFilters }) {
  return <div className="filter-panel"><div className="filter-title"><strong>Refine your shelf</strong><button className="link-button" onClick={clearFilters}>Clear all</button></div><label className="filter-control">Distance in {district === 'All Tamil Nadu' ? 'selected district' : district} <strong>{distance} km</strong><input type="range" min="1" max="50" step="1" disabled={district === 'All Tamil Nadu'} value={distance} onChange={(event) => setDistance(Number(event.target.value))} /></label><label className="filter-control">Max price <strong>{formatINR(priceMax)}</strong><input type="range" min="50" max="1200" step="50" value={priceMax} onChange={(event) => setPriceMax(Number(event.target.value))} /></label><label className="filter-check"><input type="checkbox" checked={expiresSoon} onChange={(event) => setExpiresSoon(event.target.checked)} /><span>Ready to collect soon</span></label><div className="filter-note"><Clock3 size={15} /><span>Pickup windows are set by each shop. Check the listing before reserving.</span></div></div>
}

export function ListingDetailPage() {
  const { listingId } = useParams()
  const location = useLocation()
  const routeBase = location.pathname.startsWith('/listing/') ? '' : '/shopper'
  const { listings, favorites, setFavorites } = useApp()
  const listing = listings.find((item) => item.id === listingId)
  if (!listing) return <EmptyState title="This listing has moved on" text="It may have been collected already. Browse other nearby finds." action="Browse food" to="/shopper/browse" />
  const isSaved = favorites.includes(listing.id)
  const discount = Math.round((1 - listing.price / listing.originalPrice) * 100)
  return <div className="listing-detail-page"><Link className="back-link" to={`${routeBase}/browse`}><ArrowLeft size={15} /> Back to the rescue shelf</Link><div className="listing-detail-grid"><div className="detail-photo-wrap"><img src={listing.image} alt={listing.name} /><span className="discount-tag">{discount}% less</span></div><div className="detail-copy"><span className="section-eyebrow">{listing.category} · Sample listing</span><h1>{listing.name}</h1><Link className="detail-shop" to="#shop-info"><Store size={16} /> {listing.shopName} <span>·</span><MapPin size={15} /> {listing.shopArea}, {listing.district}, Tamil Nadu <span>·</span> {listing.distance.toFixed(1)} km</Link><p className="detail-description">{listing.description}</p><div className="detail-price"><strong>{formatINR(listing.price)}</strong><del>{formatINR(listing.originalPrice)}</del><span>Save {formatINR(listing.originalPrice - listing.price)}</span></div><div className="detail-availability"><span className={listing.quantity <= 2 ? 'availability-low' : ''}><PackageCheck size={16} /> {listing.quantity} available</span><span><Clock3 size={16} /> Best collected in {listing.expiryHours} hours</span></div><div className="pickup-block"><span>Pickup window</span><strong>{listing.pickupWindow}</strong><small><MapPin size={13} /> {listing.shopArea}, {listing.district}, Tamil Nadu</small></div><div className="detail-actions"><Link className="button button--green" to={`${routeBase}/reserve/${listing.id}`}>Reserve this find <ArrowRight size={16} /></Link><button className={`button button--save${isSaved ? ' is-saved' : ''}`} onClick={() => setFavorites(isSaved ? favorites.filter((id) => id !== listing.id) : [...favorites, listing.id])}><Heart size={17} fill={isSaved ? 'currentColor' : 'none'} /> {isSaved ? 'Saved' : 'Save'}</button></div><p className="expiry-warning"><Info size={16} /> Please check the expiry information and collection instructions before reserving.</p></div></div><div className="detail-information"><section><h2>What’s inside</h2><p>{listing.ingredients}</p><span className="detail-subheading">Allergens</span><p>{listing.allergens}</p></section><section id="shop-info"><h2>Collection details</h2><p>{listing.collectionInstructions || 'Ask for your LastBite reservation at the counter during the pickup window.'}</p><span className="detail-subheading">Shop</span><p>{listing.shopName}<br />{listing.shopArea}, {listing.district}, Tamil Nadu</p></section><section><h2>Good food, lighter footprint</h2><p>This sample listing represents one more meal finding a table instead of a bin. Impact numbers shown in this prototype are illustrative estimates.</p><span className="impact-stamp"><Leaf size={16} /> Demo impact estimate</span></section></div></div>
}

export function ReservationPage() {
  const { listingId } = useParams()
  const { listings, setListings, setOrders } = useApp()
  const navigate = useNavigate()
  const listing = listings.find((item) => item.id === listingId)
  const [quantity, setQuantity] = useState(1)
  const [pickupSlot, setPickupSlot] = useState('')
  const [error, setError] = useState('')
  const slots = listing ? [listing.pickupWindow, 'Today, 6:00–7:30 PM'] : []
  if (!listing) return <EmptyState title="This listing has moved on" text="Browse the rescue shelf to find another pickup." action="Browse food" to="/shopper/browse" />

  function confirmReservation() {
    if (!pickupSlot) return setError('Choose a pickup window before confirming.')
    const order = { id: `LB-${String(Date.now()).slice(-6)}`, listingId: listing.id, itemName: listing.name, shopName: listing.shopName, shopArea: listing.shopArea, image: listing.image, quantity, price: listing.price * quantity, savings: (listing.originalPrice - listing.price) * quantity, pickupWindow: pickupSlot, code: String(Math.floor(100000 + Math.random() * 900000)).replace(/(\d{3})(\d{3})/, '$1 $2'), status: 'Reserved', date: 'Today', sample: false }
    setOrders((current) => [order, ...current])
    setListings((current) => current.map((item) => item.id === listing.id ? { ...item, quantity: Math.max(0, item.quantity - quantity), status: item.quantity - quantity <= 0 ? 'Sold out' : item.status } : item))
    navigate('/shopper/reservation-success', { state: { order } })
    toast.success('Your good find is reserved.')
  }

  return <div className="reservation-page"><Link className="back-link" to={`/shopper/listing/${listing.id}`}><ArrowLeft size={15} /> Back to listing</Link><div className="reservation-layout"><section className="reservation-main"><span className="section-eyebrow">One last step</span><h1>Reserve your good find.</h1><p className="reservation-lede">Choose a pickup window and quantity. The shop will have it ready for you.</p><div className="reservation-item"><img src={listing.image} alt="" /><div><span>{listing.shopName}</span><strong>{listing.name}</strong><small><MapPin size={13} /> {listing.shopArea}, {listing.district}, Tamil Nadu</small></div></div><fieldset className="pickup-slots"><legend>Choose a pickup window</legend>{slots.map((slot, index) => <label key={`${slot}-${index}`} className={pickupSlot === slot ? 'pickup-slot is-selected' : 'pickup-slot'}><input type="radio" name="pickup" value={slot} checked={pickupSlot === slot} onChange={() => { setPickupSlot(slot); setError('') }} /><span className="radio-mark" /><span><strong>{slot}</strong><small>{index === 0 ? 'Recommended · plenty of time' : 'Alternative window'}</small></span><Check size={17} /></label>)}</fieldset>{error && <p className="form-error" role="alert">{error}</p>}<div className="reservation-expiry"><Clock3 size={16} /><span>Your reservation will be held for <strong>20 minutes</strong> after confirmation.</span></div></section><aside className="reservation-summary"><div className="summary-heading"><strong>Reservation summary</strong><span>Sample price</span></div><div className="summary-listing"><span>{listing.name}</span><strong>{formatINR(listing.price * quantity)}</strong></div><div className="quantity-control"><span>Quantity</span><div><button aria-label="Decrease quantity" disabled={quantity <= 1} onClick={() => setQuantity(Math.max(1, quantity - 1))}><Minus size={14} /></button><strong>{quantity}</strong><button aria-label="Increase quantity" disabled={quantity >= listing.quantity} onClick={() => setQuantity(Math.min(listing.quantity, quantity + 1))}><Plus size={14} /></button></div></div><div className="summary-savings"><span>You save</span><strong>{formatINR((listing.originalPrice - listing.price) * quantity)}</strong></div><div className="summary-total"><span>Total</span><strong>{formatINR(listing.price * quantity)}</strong></div><button className="button button--green button--full" onClick={confirmReservation}>Confirm reservation <ArrowRight size={16} /></button><p className="summary-terms">No payment is taken in this demo. You’ll pay the shop at collection.</p></aside></div></div>
}

export function ReservationSuccessPage() {
  const { state } = useLocation()
  const { orders } = useApp()
  const order = state?.order || orders[0]
  if (!order) return <EmptyState title="No reservation to show yet" text="Find something on the rescue shelf and reserve a pickup." action="Browse food" to="/shopper/browse" />
  return <div className="success-page"><span className="success-mark"><Check size={27} /></span><span className="section-eyebrow">Good find secured</span><h1>Your food has a new home.</h1><p className="success-lede">Show this collection code at the shop during your pickup window.</p><div className="collection-ticket"><div className="ticket-item"><img src={order.image} alt="" /><div><span>{order.shopName}</span><strong>{order.itemName}</strong></div></div><div className="ticket-code"><span>COLLECTION CODE</span><strong>{order.code}</strong></div><div className="ticket-meta"><div><span>Pickup</span><strong>{order.pickupWindow}</strong></div><div><span>Collect at</span><strong>{order.shopArea}, {order.district || DEFAULT_DISTRICT}, Tamil Nadu</strong></div></div><div className="ticket-bottom"><span>Paid at shop</span><strong>{formatINR(order.price)}</strong></div></div><div className="success-actions"><Link className="button button--green" to="/shopper/orders">View my orders <ArrowRight size={16} /></Link><Link className="button button--outline-dark" to="/shopper">Back to home</Link></div><p className="sample-data-note">Sample reservation · Your order data is stored locally in this browser.</p></div>
}

export function OrdersPage() {
  const { orders } = useApp()
  const [tab, setTab] = useState('Upcoming')
  const filtered = orders.filter((order) => tab === 'Upcoming' ? ['Reserved', 'Ready for Pickup'].includes(order.status) : tab === 'Collected' ? order.status === 'Collected' : ['Cancelled', 'Expired'].includes(order.status))
  return <><div className="page-welcome"><div><span className="section-eyebrow">Your pickups</span><h1>My orders</h1><p>Keep your collection details close.</p></div><span className="sample-label"><i /> SAMPLE ORDERS INCLUDED</span></div><div className="orders-tabs" role="tablist">{['Upcoming', 'Collected', 'Cancelled'].map((item) => <button key={item} className={tab === item ? 'is-active' : ''} role="tab" aria-selected={tab === item} onClick={() => setTab(item)}>{item}<span>{orders.filter((order) => item === 'Upcoming' ? ['Reserved', 'Ready for Pickup'].includes(order.status) : item === 'Collected' ? order.status === 'Collected' : ['Cancelled', 'Expired'].includes(order.status)).length}</span></button>)}</div>{filtered.length ? <div className="orders-list">{filtered.map((order) => <OrderRow key={order.id} order={order} />)}</div> : <EmptyState title={`No ${tab.toLowerCase()} orders`} text="Your next good find is waiting on the rescue shelf." action="Browse food" to="/shopper/browse" />}</>
}

function OrderRow({ order }) {
  return <article className="order-row"><img src={order.image} alt="" /><div className="order-row-main"><span>{order.shopName} · {order.date}</span><strong>{order.itemName}</strong><div><span className={`status-tag status-tag--${order.status.toLowerCase().replaceAll(' ', '-')}`}>{order.status}</span><span>{order.pickupWindow}</span></div></div><div className="order-row-price"><strong>{formatINR(order.price)}</strong><span>Saved {formatINR(order.savings)}</span></div><Link className="button button--outline-dark button--small" to={`/shopper/orders/${order.id}`}>Details <ArrowRight size={14} /></Link></article>
}

export function OrderDetailPage() {
  const { orderId } = useParams()
  const { orders, setOrders } = useApp()
  const order = orders.find((item) => item.id === orderId)
  const navigate = useNavigate()
  if (!order) return <EmptyState title="We couldn’t find that order" text="Your latest reservations are in My orders." action="View my orders" to="/shopper/orders" />
  function cancelOrder() {
    if (!window.confirm('Cancel this reservation? The food will return to the shelf.')) return
    setOrders((current) => current.map((item) => item.id === order.id ? { ...item, status: 'Cancelled' } : item))
    toast.success('Reservation cancelled.')
  }
  return <div className="order-detail-page"><Link className="back-link" to="/shopper/orders"><ArrowLeft size={15} /> Back to my orders</Link><div className="order-detail-heading"><div><span className="section-eyebrow">Reservation {order.id}</span><h1>Order details</h1></div><span className={`status-tag status-tag--${order.status.toLowerCase().replaceAll(' ', '-')}`}>{order.status}</span></div><div className="order-detail-grid"><section className="order-detail-main"><img className="order-detail-image" src={order.image} alt={order.itemName} /><h2>{order.itemName}</h2><p>{order.shopName} · {order.shopArea}, {order.district || DEFAULT_DISTRICT}, Tamil Nadu</p><div className="collection-code-card"><span>COLLECTION CODE</span><strong>{order.code}</strong><small>Show this code at the shop counter.</small></div><div className="timeline"><div className="timeline-step is-done"><i /><div><strong>Reservation placed</strong><span>Today · Confirmation saved</span></div></div><div className={order.status === 'Ready for Pickup' || order.status === 'Collected' ? 'timeline-step is-done' : 'timeline-step'}><i /><div><strong>Ready for pickup</strong><span>{order.pickupWindow}</span></div></div><div className={order.status === 'Collected' ? 'timeline-step is-done' : 'timeline-step'}><i /><div><strong>Collected</strong><span>Your shop confirms collection</span></div></div></div></section><aside className="order-detail-side"><h3>Pickup details</h3><span className="detail-subheading">When</span><p>{order.pickupWindow}</p><span className="detail-subheading">Where</span><p>{order.shopArea}, {order.district || DEFAULT_DISTRICT}, Tamil Nadu</p><span className="detail-subheading">Collection instructions</span><p>Ask for your LastBite order at the counter and show your code.</p><div className="price-breakdown"><div><span>Item total</span><span>{formatINR(order.price)}</span></div><div><span>You saved</span><span>−{formatINR(order.savings)}</span></div><div><strong>Pay at shop</strong><strong>{formatINR(order.price)}</strong></div></div><div className="order-impact-mini"><Leaf size={16} /><span>Sample impact estimate: 1.2 kg food rescued · 0.8 kg CO₂e avoided</span></div><button className="button button--outline-dark button--full" onClick={() => toast('Shop contact is a demo placeholder.')}>Contact shop</button>{['Reserved', 'Ready for Pickup'].includes(order.status) && <button className="link-button order-cancel" onClick={cancelOrder}>Cancel reservation</button>}<button className="link-button order-cancel" onClick={() => { toast('Thanks. Issue reporting is a demo placeholder.'); navigate('/shopper/orders') }}>Report an issue</button></aside></div></div>
}

export function FavoritesPage() {
  const { favorites, listings } = useApp()
  const saved = listings.filter((item) => favorites.includes(item.id))
  return <><div className="page-welcome"><div><span className="section-eyebrow">Keep the good ones close</span><h1>Your saved food</h1><p>Listings you’ve bookmarked for later.</p></div></div>{saved.length ? <div className="listing-grid">{saved.map((listing) => <ListingCard key={listing.id} listing={listing} />)}</div> : <EmptyState title="No saved food yet" text="Tap the heart on a listing to keep it on this shelf." action="Browse food" to="/shopper/browse" />}</>
}

function ShopperImpactContent() {
  const { orders } = useApp()
  const collected = orders.filter((order) => order.status === 'Collected' && !order.sample)
  const actualSavings = collected.reduce((sum, order) => sum + order.savings, 0)
  async function shareImpact() {
    const shareText = `I’m helping good food find a home with LastBite. Sample impact: ${SAMPLE_IMPACT.foodKg} kg rescued and ${formatINR(SAMPLE_IMPACT.moneySaved)} saved.`
    try { if (navigator.share) await navigator.share({ title: 'My LastBite impact', text: shareText }); else { await navigator.clipboard.writeText(shareText); toast.success('Impact summary copied.') } } catch { toast('Share cancelled.') }
  }
  return <><div className="page-welcome"><div><span className="section-eyebrow">Every pickup counts</span><h1>Your impact</h1><p>A little good, added up over time.</p></div><button className="button button--outline-dark" onClick={shareImpact}><Share2 size={16} /> Share impact</button></div><p className="sample-data-note sample-data-note--banner"><Info size={15} /> Demonstration values below are sample data, not calculated environmental results.</p><div className="impact-metrics"><ImpactMetric title="Food rescued" value={`${SAMPLE_IMPACT.foodKg} kg`} meta="Sample total" icon={<Leaf size={19} />} /><ImpactMetric title="Money saved" value={formatINR(SAMPLE_IMPACT.moneySaved)} meta={actualSavings ? `${formatINR(actualSavings)} from your collected demo orders` : 'Sample total'} icon={<BadgePercent size={19} />} /><ImpactMetric title="CO₂e avoided" value={`${SAMPLE_IMPACT.co2Kg} kg`} meta="Illustrative estimate" icon={<Navigation size={19} />} /><ImpactMetric title="Rescued orders" value={SAMPLE_IMPACT.rescuedOrders} meta="Sample activity" icon={<ShoppingBag size={19} />} /></div><div className="impact-chart-layout"><section className="chart-panel"><div className="chart-heading"><div><span className="section-eyebrow">Sample data</span><h2>Food rescued over time</h2></div><select aria-label="Impact time period" defaultValue="Last 6 months"><option>Last 6 months</option><option>This year</option></select></div><div className="impact-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={SAMPLE_IMPACT.monthly} margin={{ top: 10, right: 7, bottom: 0, left: -18 }}><defs><linearGradient id="impactFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#78a76a" stopOpacity={0.28} /><stop offset="95%" stopColor="#78a76a" stopOpacity={0.02} /></linearGradient></defs><CartesianGrid stroke="#e9ece3" vertical={false} /><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#858c81', fontSize: 11 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: '#858c81', fontSize: 11 }} unit=" kg" /><Tooltip formatter={(value) => [`${value} kg`, 'Food rescued']} contentStyle={{ borderRadius: 8, borderColor: '#e4e6dc' }} /><Area type="monotone" dataKey="food" stroke="#39734e" strokeWidth={2.5} fill="url(#impactFill)" /></AreaChart></ResponsiveContainer></div></section><aside className="achievement-panel"><span className="achievement-mark"><Leaf size={20} /></span><span className="section-eyebrow">A small kmtone</span><h2>Good things add up.</h2><p>Each pickup keeps good food in the neighborhood and gives a local shop a little more room to breathe.</p><Link className="text-link" to="/shopper/browse">Find your next rescue <ArrowRight size={15} /></Link></aside></div><section className="recent-impact"><div className="section-title-row"><div><span className="section-eyebrow">Sample orders</span><h2>Recent rescued food</h2></div><Link to="/shopper/orders" className="text-link">View orders <ArrowRight size={15} /></Link></div>{orders.filter((order) => order.status === 'Collected').map((order) => <div className="recent-impact-row" key={order.id}><img src={order.image} alt="" /><div><strong>{order.itemName}</strong><span>{order.shopName} · {order.date}</span></div><span className="impact-kg">+1.2 kg</span></div>)}</section></>
}

function ImpactMetric({ title, value, meta, icon }) {
  return <article className="impact-metric"><span className="metric-icon">{icon}</span><span className="section-eyebrow">{title}</span><strong>{value}</strong><small>{meta}</small></article>
}

export function ShopperProfilePage() {
  const { user, setUser, preferences, setPreferences, setUser: clearUser } = useApp()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(user?.name || '')
  const [email, setEmail] = useState(user?.email || '')
  const [city, setCity] = useState(user?.city || DEFAULT_CITY)
  const [saved, setSaved] = useState(false)
  function save(event) {
    event.preventDefault()
    setUser({ ...user, name, email, city })
    setEditing(false)
    setSaved(true)
    toast.success('Profile updated in this browser.')
  }
  function signOut() { clearUser(null); navigate('/') }
  return <><div className="page-welcome"><div><span className="section-eyebrow">Your LastBite account</span><h1>Profile & settings</h1><p>Keep your pickup preferences up to date.</p></div></div><div className="profile-layout"><section className="profile-main"><div className="profile-heading"><span className="profile-photo">{(user?.name || 'L').slice(0,1).toUpperCase()}</span><div><strong>{user?.name || 'LastBite shopper'}</strong><span>{user?.email || 'hello@example.com'}</span></div>{!editing && <button className="button button--outline-dark button--small" onClick={() => setEditing(true)}>Edit profile</button>}</div>{editing ? <form className="form-stack profile-form" onSubmit={save}><label>Full name<input value={name} onChange={(event) => setName(event.target.value)} required /></label><label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label><label>City or neighborhood<input value={city} onChange={(event) => setCity(event.target.value)} required /></label><div className="profile-form-actions"><button className="button button--green" type="submit">Save changes <Check size={15} /></button><button type="button" className="button button--outline-dark" onClick={() => setEditing(false)}>Cancel</button></div></form> : <div className="profile-info-grid"><div><span>Phone number</span><strong>{user?.phone || 'Not added'}</strong></div><div><span>Location</span><strong>{city || DEFAULT_CITY}</strong></div><div><span>Account type</span><strong>Shopper</strong></div><div><span>Member since</span><strong>Demo account</strong></div></div>}{saved && <p className="success-inline"><Check size={15} /> Changes saved locally.</p>}</section><section className="profile-preferences"><h2>Pickup preferences</h2><label>Preferred distance<select value={preferences.distance || '3'} onChange={(event) => setPreferences({ ...preferences, distance: event.target.value })}><option value="1">Within 1 kmle</option><option value="3">Within 3 km</option><option value="5">Within 5 km</option><option value="10">Within 10 km</option></select></label><label className="profile-toggle"><span><strong>Nearby food alerts</strong><small>Hear when new surplus is listed.</small></span><input type="checkbox" checked={preferences.notify ?? true} onChange={(event) => setPreferences({ ...preferences, notify: event.target.checked })} /></label><label className="profile-toggle"><span><strong>Reservation reminders</strong><small>Get a reminder before pickup.</small></span><input type="checkbox" defaultChecked /></label><label>Language<select defaultValue="English"><option>English</option><option>Español</option></select></label><button className="profile-setting-link" onClick={() => toast('Password changes are disabled for the local demo.')}><span>Change password<small>Demo accounts do not use real credentials.</small></span><ArrowRight size={15} /></button><button className="profile-setting-link" onClick={() => toast('Privacy controls are a demo placeholder.')}><span>Privacy and data<small>Manage your account data.</small></span><ArrowRight size={15} /></button><button className="profile-setting-link" onClick={() => toast('Support is available at help@lastbite.example.')}><span>Help and support<small>We’re here to help.</small></span><ArrowRight size={15} /></button><button className="sign-out-button" onClick={signOut}>Sign out</button></section></div></>
}

function EmptyState({ title, text, action, to, onClick }) {
  return <div className="empty-state"><span><ShoppingBag size={23} /></span><h2>{title}</h2><p>{text}</p>{action && (to ? <Link className="button button--green" to={to}>{action} <ArrowRight size={15} /></Link> : <button className="button button--green" onClick={onClick}>{action}</button>)}</div>
}

export function ShopperImpactPage() {
  return <Suspense fallback={<div className="chart-loading">Loading sample chart…</div>}><ShopperImpactContent /></Suspense>
}