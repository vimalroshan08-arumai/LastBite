import { lazy, Suspense, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowRight, BadgePercent, Check, Clock3, Eye, Leaf, MapPin, PackageCheck, Plus, Search, Settings, ShoppingBag, Store, Trash2, TriangleAlert } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useApp } from '../state/useApp.js'
import { DEFAULT_CITY, DEFAULT_SHOP, DEFAULT_SHOP_AREA } from '../data/mockData.js'
import { formatINR } from '../utils/currency.js'
import { validateImageFile } from '../utils/imageFile.js'
import { PwaInstallSettings } from '../pwa/PwaInstall.jsx'
import { runExclusive } from '../utils/runExclusive.js'

const Area = lazy(() => import('recharts').then((module) => ({ default: module.Area })))
const AreaChart = lazy(() => import('recharts').then((module) => ({ default: module.AreaChart })))
const CartesianGrid = lazy(() => import('recharts').then((module) => ({ default: module.CartesianGrid })))
const ResponsiveContainer = lazy(() => import('recharts').then((module) => ({ default: module.ResponsiveContainer })))
const Tooltip = lazy(() => import('recharts').then((module) => ({ default: module.Tooltip })))
const XAxis = lazy(() => import('recharts').then((module) => ({ default: module.XAxis })))
const YAxis = lazy(() => import('recharts').then((module) => ({ default: module.YAxis })))

function localDateTimeValue(value) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(value))
  const part = (type) => parts.find((item) => item.type === type)?.value || ''
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`
}

function localTimeValue(value) {
  return new Date(value).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  })
}

function localDateValue(value) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value))
}

function indiaDateAndTimeToDate(date, time) {
  return new Date(`${date}T${time}:00+05:30`)
}

export function ShopDashboardPage() {
  const { user, listings, orders, impact } = useApp()
  const shopOrders = orders
  const ownListings = listings
  const active = ownListings.filter((listing) => listing.status === 'Active')
  const reserved = shopOrders.filter((order) => ['Reserved', 'Ready for Pickup'].includes(order.status))
  const collected = shopOrders.filter((order) => order.status === 'Collected')
  const summary = impact || { foodKg: 0, moneySaved: 0, co2Kg: 0 }
  const stats = [
    { label: 'Active listings', value: active.length, icon: <Store size={18} />, tone: 'green' },
    { label: 'Reserved items', value: reserved.length, icon: <PackageCheck size={18} />, tone: 'amber' },
    { label: 'Items collected', value: collected.length, icon: <Check size={18} />, tone: 'blue' },
    { label: 'Food rescued', value: `${Number(summary.foodKg).toFixed(1)} kg`, icon: <Leaf size={18} />, tone: 'green' },
    { label: 'Sales from surplus', value: formatINR(collected.reduce((sum, order) => sum + order.price, 0)), icon: <BadgePercent size={18} />, tone: 'amber' },
    { label: 'Estimated CO₂e avoided', value: `${Number(summary.co2Kg).toFixed(1)} kg`, icon: <Leaf size={18} />, tone: 'blue' },
  ]
  return <><div className="page-welcome shop-welcome"><div><span className="section-eyebrow">Shop workspace</span><h1>{user?.name || DEFAULT_SHOP}</h1><p>Here’s how your surplus shelf is doing today.</p></div><Link className="button button--green" to="/shop/listings/new"><Plus size={16} /> Add new listing</Link></div>{user?.verificationStatus !== 'VERIFIED' && <div className="shop-verification"><span className="verification-dot" /><span><strong>Verification: {user?.verificationStatus || 'PENDING'}</strong><small>Shops must be verified before publishing public listings.</small></span></div>}<div className="shop-stat-grid">{stats.map((item) => <article className={`shop-stat shop-stat--${item.tone}`} key={item.label}><span>{item.icon}</span><small>{item.label}</small><strong>{item.value}</strong></article>)}</div><div className="shop-dash-grid"><section className="shop-panel"><div className="shop-panel-heading"><div><span className="section-eyebrow">Needs your attention</span><h2>Recent reservations</h2></div><Link to="/shop/orders">View orders <ArrowRight size={14} /></Link></div>{shopOrders.length ? <div className="shop-recent-orders">{shopOrders.slice(0, 4).map((order) => <div className="shop-recent-row" key={order.id}><img src={order.image} alt="" /><div><strong>{order.itemName}</strong><span>{order.quantity} item · {order.pickupWindow}</span></div><span className={`status-tag status-tag--${order.status.toLowerCase().replaceAll(' ', '-')}`}>{order.status}</span></div>)}</div> : <p className="shop-empty-line">New reservations will show up here.</p>}</section><section className="shop-panel"><div className="shop-panel-heading"><div><span className="section-eyebrow">Listing performance</span><h2>Your active shelf</h2></div><Link to="/shop/listings">Manage <ArrowRight size={14} /></Link></div>{active.slice(0, 4).map((listing) => <div className="performance-row" key={listing.id}><span>{listing.name}</span><strong>{listing.quantity} left</strong><div><i style={{ width: `${Math.min(100, Math.max(12, listing.quantity * 12))}%` }} /></div></div>)}</section></div><section className="quick-actions"><span className="section-eyebrow">Quick actions</span><div><Link to="/shop/listings/new"><Plus size={17} /> Add new listing</Link><Link to="/shop/orders"><PackageCheck size={17} /> View orders</Link><Link to="/shop/impact"><Leaf size={17} /> View impact</Link><Link to="/shop/profile"><Settings size={17} /> Edit shop profile</Link></div></section><p className="sample-data-note">Impact values are estimates based on completed pickups.</p></>
}

export function ShopListingsPage() {
  const { listings, changeListingStatus, deleteListing } = useApp()
  const [params, setParams] = useSearchParams()
  const status = params.get('status') || 'Active'
  const query = params.get('q') || ''
  const statuses = ['Active', 'Draft', 'Paused', 'Expired', 'Sold out']
  const filtered = listings.filter((listing) => (listing.status === status || status === 'All') && `${listing.name} ${listing.shopName}`.toLowerCase().includes(query.toLowerCase()))
  async function updateStatus(listing, nextStatus) {
    try {
      await changeListingStatus(listing.id, nextStatus)
      toast.success(`Listing ${nextStatus === 'Paused' ? 'paused' : nextStatus.toLowerCase()}.`)
    } catch (error) {
      toast.error(error.message || 'Listing status could not be updated.')
    }
  }
  async function removeListing(listing) {
    if (!window.confirm(`Delete “${listing.name}”? This cannot be undone.`)) return
    try {
      await deleteListing(listing.id)
      toast.success('Listing deleted.')
    } catch (error) {
      toast.error(error.message || 'Listing could not be deleted.')
    }
  }
  return <><div className="page-welcome"><div><span className="section-eyebrow">Your food, in the neighborhood</span><h1>Listings</h1><p>Manage what’s on your rescue shelf.</p></div><Link className="button button--green" to="/shop/listings/new"><Plus size={16} /> Create listing</Link></div><div className="listing-manager-tools"><label><Search size={16} /><input value={query} onChange={(event) => { const next = new URLSearchParams(params); if (event.target.value) next.set('q', event.target.value); else next.delete('q'); setParams(next, { replace: true }) }} placeholder="Search your listings" /></label><span className="sample-label"><i /> YOUR LISTINGS</span></div><div className="orders-tabs listing-tabs" role="tablist">{statuses.map((item) => <button key={item} className={status === item ? 'is-active' : ''} role="tab" aria-selected={status === item} onClick={() => setParams({ status: item, ...(query ? { q: query } : {}) })}>{item}<span>{listings.filter((listing) => listing.status === item).length}</span></button>)}</div>{filtered.length ? <div className="shop-listing-table"><div className="shop-table-head"><span>Food listing</span><span>Price</span><span>Qty left</span><span>Pickup window</span><span>Status</span><span>Actions</span></div>{filtered.map((listing) => <article className="shop-listing-row" key={listing.id}><div className="shop-listing-name"><img src={listing.image} alt="" /><div><strong>{listing.name}</strong><span>{listing.category} · {listing.shopArea}</span><small><Eye size={12} /> {listing.views || 24} views · {listing.reservations || 2} reservations</small></div></div><span className="table-price">{formatINR(listing.price)} <del>{formatINR(listing.originalPrice)}</del></span><span>{listing.quantity}</span><span className="table-pickup">{listing.pickupWindow}</span><span className={`status-tag status-tag--${listing.status.toLowerCase().replaceAll(' ', '-')}`}>{listing.status}</span><div className="listing-row-actions"><Link className="table-action" to={`/shop/listings/new?edit=${listing.id}`} aria-label={`Edit ${listing.name}`}>Edit</Link>{listing.status === 'Active' ? <button className="table-action" onClick={() => updateStatus(listing, 'Paused')}>Pause</button> : listing.status === 'Paused' ? <button className="table-action" onClick={() => updateStatus(listing, 'Active')}>Resume</button> : <button className="table-action" onClick={() => updateStatus(listing, 'Active')}>Relist</button>}<button className="table-action table-action--danger" aria-label={`Delete ${listing.name}`} onClick={() => removeListing(listing)}><Trash2 size={14} /></button><button className="table-action" onClick={() => updateStatus(listing, 'Sold out')}>Sold out</button></div></article>)}</div> : <div className="empty-state"><span><Store size={22} /></span><h2>No {status.toLowerCase()} listings</h2><p>Create a listing and share your surplus with neighbors.</p><Link className="button button--green" to="/shop/listings/new">Create listing <Plus size={15} /></Link></div>}</>
}

export function ListingFormPage() {
  const { user, listings, saveListing, uploadListingImage } = useApp()
  const [params] = useSearchParams()
  const editId = params.get('edit')
  const existing = listings.find((listing) => listing.id === editId)
  const [originalPrice, setOriginalPrice] = useState(existing?.originalPrice ?? '')
  const [price, setPrice] = useState(existing?.price ?? '')
  const [image, setImage] = useState(existing?.image || '')
  const [imageFile, setImageFile] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const submitting = useRef(false)
  const [today] = useState(() => localDateValue(new Date()))
  const [initialNow] = useState(() => Date.now())
  const navigate = useNavigate()
  const discount = originalPrice && price ? Math.max(0, Math.round((1 - Number(price) / Number(originalPrice)) * 100)) : 0
  const pickupWindowHasStarted = Boolean(existing?.pickupStartAt && Date.parse(existing.pickupStartAt) <= initialNow)

  async function submit(event, asDraft = false) {
    event.preventDefault()
    setError('')
    const form = event.currentTarget.form || event.currentTarget.closest('form')
    if (!asDraft && !form.reportValidity()) return
    const data = Object.fromEntries(new FormData(form).entries())
    if (!asDraft) {
      if (user?.verificationStatus !== 'VERIFIED') return setError('Your shop must be verified before publishing. Save this as a draft in the meantime.')
      if (Number(price) >= Number(originalPrice)) return setError('Discounted price must be lower than the original price.')
      if (Number(price) <= 0 || Number(originalPrice) <= 0) return setError('Enter prices greater than zero.')
    }
    const pickupDate = data.pickupDate || today
    const now = new Date()
    const pickupStartAt = indiaDateAndTimeToDate(pickupDate, data.pickupStart || '16:00')
    const pickupEndAt = indiaDateAndTimeToDate(pickupDate, data.pickupEnd || '18:00')
    const expiresAt = data.expiry
      ? indiaDateAndTimeToDate(data.expiry.slice(0, 10), data.expiry.slice(11, 16))
      : existing?.expiresAt ? new Date(existing.expiresAt) : new Date(now.getTime() + 86_400_000)
    if (![pickupStartAt, pickupEndAt, expiresAt].every((value) => Number.isFinite(value.getTime()))) {
      return setError('Enter a valid pickup date, pickup window, and expiry.')
    }
    if (pickupStartAt <= now) {
      return setError(existing?.pickupStartAt && new Date(existing.pickupStartAt) <= now
        ? 'This listing’s pickup window has started or passed. Update the pickup date and times to a future window before saving.'
        : 'Pickup date and start time must be in the future.')
    }
    if (pickupEndAt <= pickupStartAt) return setError('Pickup end time must be after the start time.')
    if (pickupEndAt > expiresAt) return setError('The pickup window must end before the listing expires.')
    if (!asDraft && expiresAt <= now) return setError('Expiry must be a future date and time.')
    const listing = {
      name: (data.name || '').trim(),
      category: data.category || 'Other',
      description: (data.description || '').trim(),
      originalPrice: Number(originalPrice) || 0,
      discountedPrice: Number(price) || 0,
      quantity: Math.max(1, Number(data.quantity) || 1),
      expiresAt: data.expiry ? expiresAt.toISOString() : undefined,
      pickupDate: new Date(`${pickupDate}T00:00:00+05:30`).toISOString(),
      pickupStartAt: pickupStartAt.toISOString(),
      pickupEndAt: pickupEndAt.toISOString(),
      ingredients: data.ingredients || '',
      allergens: data.allergens || '',
      storageInstructions: data.storage || '',
      collectionInstructions: data.instructions || '',
      status: asDraft || existing?.statusCode === 'DRAFT'
        ? 'DRAFT'
        : existing?.statusCode === 'PAUSED' ? 'PAUSED' : 'ACTIVE',
    }
    try {
      await runExclusive(submitting, setSaving, async () => {
        if (imageFile) listing.images = [await uploadListingImage(imageFile)]
        await saveListing(listing, existing?.id)
        toast.success(asDraft ? 'Draft saved.' : existing ? 'Listing updated.' : 'Listing published.')
        navigate('/shop/listings')
      })
    } catch (requestError) {
      setError(requestError.message || 'Listing could not be saved.')
    }
  }

  function previewImage(event) {
    const file = event.target.files?.[0]
    if (!file) return
    const validationError = validateImageFile(file)
    if (validationError) return setError(validationError)
    setImageFile(file)
    const reader = new FileReader()
    reader.onload = () => setImage(String(reader.result))
    reader.readAsDataURL(file)
  }

  return <>
    <div className="page-welcome">
      <div><span className="section-eyebrow">Share your surplus</span><h1>{existing ? 'Edit listing' : 'Create a listing'}</h1><p>Give neighbors the details they need to collect with confidence.</p></div>
      <span className="sample-label"><i /> {user?.verificationStatus === 'VERIFIED' ? 'VERIFIED SHOP' : 'DRAFT ONLY'}</span>
    </div>
    {pickupWindowHasStarted && <p className="form-error" role="status">This listing’s pickup window has started or passed, so shoppers cannot reserve it. Update the pickup date and times to a future window before saving or publishing. <a href="#pickup-date">Update pickup details</a>.</p>}
    <form className="listing-form-layout" onSubmit={(event) => submit(event)} aria-busy={saving}>
      <div className="listing-form-main">
        <section className="form-section">
          <h2>Food details</h2>
          <label>Food name<input name="name" required maxLength="120" defaultValue={existing?.name || ''} placeholder="e.g. Morning pastry bundle" /></label>
          <div className="form-two-col">
            <label>Food category<select name="category" required defaultValue={existing?.category || ''}><option value="" disabled>Choose category</option>{['Bakery', 'Produce', 'Prepared meals', 'Dairy', 'Pantry', 'Sweets', 'Other'].map((item) => <option key={item}>{item}</option>)}</select></label>
            <label>Available quantity<input name="quantity" type="number" min="1" max="1000" required defaultValue={existing?.quantity || 1} /></label>
          </div>
          <label>Description<textarea name="description" rows="3" maxLength="1000" required defaultValue={existing?.description || ''} placeholder="What’s in this bundle? How was it prepared?" /></label>
          <label>Ingredients<input name="ingredients" defaultValue={existing?.ingredients || ''} placeholder="Separate ingredients with commas" /></label>
          <label>Allergen information<input name="allergens" defaultValue={existing?.allergens || ''} placeholder="Mention allergens or shared-kitchen notes" /></label>
          <label>Storage instructions<input name="storage" defaultValue={existing?.storageInstructions || ''} placeholder="e.g. Keep chilled; enjoy today" /></label>
        </section>
        <section className="form-section">
          <h2>Price & collection</h2>
          <div className="form-two-col">
            <label>Original price (INR)<input name="originalPrice" type="number" min="1" step="0.01" required value={originalPrice} onChange={(event) => setOriginalPrice(event.target.value)} placeholder="0" /></label>
            <label>LastBite price (INR)<input name="price" type="number" min="1" step="0.01" required value={price} onChange={(event) => setPrice(event.target.value)} placeholder="0" /></label>
          </div>
          <p className="discount-calculation"><BadgePercent size={15} />{discount ? `${discount}% discount for shoppers` : 'Discount calculates as you set the price.'}</p>
          <div className="form-two-col">
            <label>Expiry date & time<input name="expiry" type="datetime-local" required defaultValue={existing?.expiresAt ? localDateTimeValue(existing.expiresAt) : ''} /></label>
            <label>Pickup date<input id="pickup-date" name="pickupDate" type="date" required defaultValue={existing?.pickupDate ? localDateValue(existing.pickupDate) : today} /></label>
            <label>Pickup starts<input name="pickupStart" type="time" required defaultValue={existing?.pickupStartAt ? localTimeValue(existing.pickupStartAt) : '16:00'} /></label>
            <label>Pickup ends<input name="pickupEnd" type="time" required defaultValue={existing?.pickupEndAt ? localTimeValue(existing.pickupEndAt) : '18:00'} /></label>
          </div>
          <label>Collection instructions<textarea name="instructions" rows="2" defaultValue={existing?.collectionInstructions || ''} placeholder="Where should shoppers collect their order?" /></label>
        </section>
        <section className="form-section">
          <h2>Food photo</h2>
          <label className="listing-image-upload"><input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={previewImage} /><span>＋</span><strong>Choose a food photo</strong><small>JPG, PNG, WebP or AVIF · Up to 5 MB.</small></label>
        </section>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="listing-form-actions">
          <button className="button button--green" type="submit" disabled={saving} aria-busy={saving}>{saving ? 'Saving listing…' : existing ? 'Save changes' : 'Publish listing'} {!saving && <ArrowRight size={16} />}</button>
          <button className="button button--outline-dark" type="button" disabled={saving} aria-busy={saving} onClick={(event) => submit(event, true)}>{saving ? 'Saving draft…' : 'Save as draft'}</button>
          <button className="link-button" type="button" disabled={saving} onClick={() => navigate('/shop/listings')}>Cancel</button>
        </div>
      </div>
      <aside className="listing-preview">
        <span className="section-eyebrow">Preview</span><h2>Shopper view</h2>
        <article className="listing-card preview-card">
          <div className="listing-image-wrap">{image ? <img className="listing-image" src={image} alt="Listing preview" /> : <div className="preview-image-empty"><ShoppingBag size={25} /><span>Your photo</span></div>}{discount > 0 && <span className="discount-tag">{discount}% less</span>}</div>
          <div className="listing-card-content"><div className="listing-shop-line"><span>{user?.name}</span><span><MapPin size={12} /> {user?.district}</span></div><strong className="listing-title">{existing?.name || 'Your food name'}</strong><div className="listing-price-row"><span className="listing-price">{formatINR(Number(price || 0))}</span><del>{formatINR(Number(originalPrice || 0))}</del></div><div className="listing-card-foot"><span><Clock3 size={13} /> Pickup details shown to shoppers</span><span>Preview</span></div></div>
        </article>
        <p>Listing changes are saved to your shop account.</p>
      </aside>
    </form>
  </>
}

export function ShopOrdersPage() {
  const { orders, updateReservation, cancelReservation } = useApp()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('All orders')
  const shopOrders = orders.filter((order) => (status === 'All orders' || order.status === status) && `${order.id} ${order.itemName} ${order.shopName} ${order.shopperName}`.toLowerCase().includes(query.toLowerCase()))
  async function updateOrder(order, nextStatus) {
    try {
      if (nextStatus === 'Cancelled') await cancelReservation(order.id)
      else if (nextStatus === 'Collected') {
        const code = window.prompt('Enter the shopper’s 6-digit collection code:')
        if (!code) return
        await updateReservation(order.id, nextStatus, code.replace(/\s/g, ''))
      } else await updateReservation(order.id, nextStatus)
      toast.success(nextStatus === 'Collected' ? 'Collection confirmed.' : `Order marked ${nextStatus.toLowerCase()}.`)
    } catch (error) {
      toast.error(error.message || 'Order could not be updated.')
    }
  }
  return <><div className="page-welcome"><div><span className="section-eyebrow">Shopper pickups</span><h1>Orders</h1><p>Confirm each collection and keep your shelf current.</p></div></div><div className="listing-manager-tools"><label><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by order, shopper, or food" /></label><select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by order status"><option>All orders</option>{['Reserved', 'Ready for Pickup', 'Collected', 'Cancelled'].map((item) => <option key={item}>{item}</option>)}</select></div>{shopOrders.length ? <div className="shop-orders-list">{shopOrders.map((order) => <article className="shop-order-card" key={order.id}><img src={order.image} alt="" /><div className="shop-order-main"><span className="order-id">{order.id} · {order.date}</span><strong>{order.itemName}</strong><span>{order.quantity} item · {order.pickupWindow}</span><span className="shopper-name">Shopper: {order.shopperName || 'Shopper'} <span className={`status-tag status-tag--${order.status.toLowerCase().replaceAll(' ', '-')}`}>{order.status}</span></span></div><div className="shop-order-code"><span>Collection code</span><strong>{order.code}</strong></div><div className="shop-order-actions">{order.status === 'Reserved' && <button className="button button--green button--small" onClick={() => updateOrder(order, 'Ready for Pickup')}>Mark ready <Check size={14} /></button>}{order.status === 'Ready for Pickup' && <button className="button button--green button--small" onClick={() => updateOrder(order, 'Collected')}>Confirm collection <PackageCheck size={14} /></button>}{['Reserved', 'Ready for Pickup'].includes(order.status) && <button className="link-button" onClick={() => { if (window.confirm('Cancel this pickup reservation?')) updateOrder(order, 'Cancelled') }}>Cancel order</button>}{order.status === 'Collected' && <span className="collection-done"><Check size={14} /> Collected</span>}</div></article>)}</div> : <div className="empty-state"><span><PackageCheck size={22} /></span><h2>No orders match</h2><p>Try a different status or search term. New reservations appear here.</p><button className="button button--green" onClick={() => { setStatus('All orders'); setQuery('') }}>Clear search</button></div>}</>
}

function ShopImpactContent() {
  const { listings, impact, monthlyImpact, recentImpact, exportImpact } = useApp()
  const impactData = impact || { foodKg: 0, moneySaved: 0, co2Kg: 0, rescuedOrders: 0 }
  const monthlyData = monthlyImpact.length ? monthlyImpact : []
  async function downloadReport() {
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
  return (
    <>
      <div className="page-welcome">
        <div><span className="section-eyebrow">What your shop made possible</span><h1>Shop impact</h1><p>See how surplus turns into neighborhood pickups.</p></div>
        <button className="button button--outline-dark" onClick={downloadReport}><ArrowDownToLine size={16} /> Download report</button>
      </div>
      <p className="sample-data-note sample-data-note--banner"><TriangleAlert size={15} /> CO₂e values are estimated from completed pickups and retained factors.</p>
      <div className="shop-stat-grid shop-impact-stats">
        <ShopMetric label="Food rescued" value={`${impactData.foodKg} kg`} note="estimated total" icon={<Leaf size={18} />} />
        <ShopMetric label="Orders completed" value={impactData.rescuedOrders} note="completed pickups" icon={<PackageCheck size={18} />} />
        <ShopMetric label="Surplus sales" value={formatINR(impactData.moneySaved)} note="money saved by shoppers" icon={<BadgePercent size={18} />} />
        <ShopMetric label="Estimated CO₂e avoided" value={`${impactData.co2Kg} kg`} note="illustrative estimate" icon={<Leaf size={18} />} />
      </div>
      <div className="shop-impact-grid">
        <section className="shop-panel">
          <div className="shop-panel-heading"><div><span className="section-eyebrow">Estimated data</span><h2>Food rescued each month</h2></div></div>
          <div className="impact-chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyData} margin={{ top: 10, right: 7, bottom: 0, left: -18 }}>
                <defs><linearGradient id="shopImpactFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#78a76a" stopOpacity={0.28} /><stop offset="95%" stopColor="#78a76a" stopOpacity={0.02} /></linearGradient></defs>
                <CartesianGrid stroke="#e9ece3" vertical={false} />
                <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#858c81', fontSize: 11 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: '#858c81', fontSize: 11 }} unit=" kg" />
                <Tooltip formatter={(value) => [`${value} kg`, 'Food rescued']} contentStyle={{ borderRadius: 8, borderColor: '#e4e6dc' }} />
                <Area type="monotone" dataKey="food" stroke="#39734e" strokeWidth={2.5} fill="url(#shopImpactFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
        <aside className="shop-panel shop-category-impact">
          <span className="section-eyebrow">Active listings</span><h2>Food on the shelf</h2>
          {['Bakery', 'Produce', 'Prepared meals', 'Dairy'].map((category, index) => (
            <div className="category-impact-row" key={category}><span>{category}</span><div><i style={{ width: `${[78, 64, 46, 30][index]}%` }} /></div><strong>{listings.filter((listing) => listing.category === category).length}</strong></div>
          ))}
        </aside>
      </div>
      <section className="shop-impact-recent">
        <div className="shop-panel-heading"><div><span className="section-eyebrow">Recent activity</span><h2>Latest good outcomes</h2></div><Link to="/shop/orders">View orders <ArrowRight size={14} /></Link></div>
        {recentImpact.length ? recentImpact.map((item) => (
          <div className="recent-impact-row" key={item.id}>
            <div><strong>{item.itemName}</strong><span>{item.shopName} · {new Date(item.createdAt).toLocaleDateString()}</span></div><span className="impact-kg">{item.foodKg} kg</span>
          </div>
        )) : <p className="shop-empty-line">Completed pickups will appear here.</p>}
      </section>
    </>
  )
}

function ShopMetric({ label, value, note, icon }) {
  return <article className="shop-stat shop-stat--green"><span>{icon}</span><small>{label}</small><strong>{value}</strong><em>{note}</em></article>
}

export function ShopProfilePage() {
  const { user, saveShopProfile, savePreferences, preferences, changePassword, uploadShopImage, removeShopImage } = useApp()
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState(false)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const [shopName, setShopName] = useState(user?.name || DEFAULT_SHOP)
  const [address, setAddress] = useState(user?.address || `${DEFAULT_SHOP_AREA}, ${DEFAULT_CITY}`)
  const [hours, setHours] = useState(user?.openingHours?.daily || 'Mon–Sat, 8:00 AM–6:00 PM')
  const [instructions, setInstructions] = useState(user?.pickupInstructions || 'Ask for your LastBite order at the counter.')
  async function save(event) {
    event.preventDefault()
    try {
      await saveShopProfile({ shopName, address })
      await savePreferences({ openingHours: { daily: hours }, pickupInstructions: instructions })
      setEditing(false)
      setSaved(true)
      toast.success('Shop details saved.')
    } catch (error) {
      toast.error(error.message || 'Shop details could not be saved.')
    }
  }
  async function changeShopPassword(event) {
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
  async function updateShopPreference(values) {
    try {
      await savePreferences(values)
    } catch (error) {
      toast.error(error.message || 'Preference could not be saved.')
    }
  }
  async function changeShopImage(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const validationError = validateImageFile(file)
    if (validationError) return toast.error(validationError)
    setUploadingImage(true)
    try {
      await uploadShopImage(file)
      toast.success('Shop image updated.')
    } catch (error) {
      toast.error(error.message || 'Shop image could not be uploaded.')
    } finally {
      setUploadingImage(false)
    }
  }
  async function deleteShopImage() {
    try {
      await removeShopImage()
      toast.success('Shop image removed.')
    } catch (error) {
      toast.error(error.message || 'Shop image could not be removed.')
    }
  }
  return <>
    <div className="page-welcome"><div><span className="section-eyebrow">Your shop on LastBite</span><h1>Shop profile</h1><p>Help neighbors know what to expect at collection.</p></div></div>
    <section className="shop-profile-card">
      <div className="shop-profile-header"><div className="shop-logo-control"><label className="shop-logo-upload"><input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={changeShopImage} disabled={uploadingImage} />{user?.logoUrl ? <img src={user.logoUrl} alt={`${shopName} shop image`} /> : <Store size={25} />}<span>{uploadingImage ? 'Uploading…' : 'Change photo'}</span></label>{user?.logoUrl && <button className="link-button" type="button" onClick={deleteShopImage} disabled={uploadingImage}>Remove</button>}</div><div><h2>{shopName}</h2><span><MapPin size={13} /> {address}</span></div>{!editing && <button className="button button--outline-dark button--small" onClick={() => setEditing(true)}>Edit profile</button>}</div>
      {editing ? <form className="shop-profile-form" onSubmit={save}><label>Shop name<input value={shopName} onChange={(event) => setShopName(event.target.value)} required /></label><label>Shop address<input value={address} onChange={(event) => setAddress(event.target.value)} required /></label><label>Opening hours<input value={hours} onChange={(event) => setHours(event.target.value)} required /></label><label>Pickup instructions<textarea rows="3" value={instructions} onChange={(event) => setInstructions(event.target.value)} /></label><div className="profile-form-actions"><button type="submit" className="button button--green">Save changes <Check size={15} /></button><button type="button" className="button button--outline-dark" onClick={() => setEditing(false)}>Cancel</button></div></form> : <div className="shop-profile-details"><div><span>Owner</span><strong>{user?.ownerName || user?.name}</strong></div><div><span>Email</span><strong>{user?.email}</strong></div><div><span>Phone</span><strong>{user?.phone || 'Not added'}</strong></div><div><span>Opening hours</span><strong>{hours}</strong></div><div className="profile-full-row"><span>Pickup instructions</span><strong>{instructions}</strong></div></div>}
      {saved && <p className="success-inline"><Check size={15} /> Profile updates saved.</p>}
      {user?.verificationStatus === 'REJECTED' && user?.verificationReason && <div className="shop-rejection-reason" role="note"><strong>Changes requested by LastBite</strong><p>{user.verificationReason}</p></div>}
    </section>
    <p className="notice-line"><Store size={16} />{user?.verificationStatus === 'VERIFIED' ? 'Your shop is verified and can publish public listings.' : 'Shop verification is reviewed separately from profile edits before listings can be published.'}</p>
    <div className="shop-profile-settings">
      <section className="shop-panel"><h2>Notifications</h2>
        <label className="profile-toggle"><span><strong>New reservation alerts</strong><small>When a shopper reserves a listing.</small></span><input type="checkbox" checked={preferences.newReservationAlerts ?? true} onChange={(event) => updateShopPreference({ newReservationAlerts: event.target.checked })} /></label>
        <label className="profile-toggle"><span><strong>Pickup reminders</strong><small>Before the collection window starts.</small></span><input type="checkbox" checked={preferences.pickupReminders ?? true} onChange={(event) => updateShopPreference({ pickupReminders: event.target.checked })} /></label>
        <label className="profile-toggle"><span><strong>Weekly impact summary</strong><small>Updates based on completed pickups.</small></span><input type="checkbox" checked={preferences.weeklyImpact ?? false} onChange={(event) => updateShopPreference({ weeklyImpact: event.target.checked })} /></label>
      </section>
      <section className="shop-panel"><h2>Account & support</h2><button className="profile-setting-link" onClick={() => setPasswordOpen(!passwordOpen)}><span>Password and security<small>Manage your sign-in details.</small></span><ArrowRight size={15} /></button>
        {passwordOpen && <form className="form-stack" onSubmit={changeShopPassword}><label>Current password<input name="currentPassword" type="password" autoComplete="current-password" required /></label><label>New password<input name="newPassword" type="password" autoComplete="new-password" minLength={8} required /></label><label>Confirm new password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={8} required /></label>{passwordError && <p className="form-error" role="alert">{passwordError}</p>}<button className="button button--green" type="submit">Change password</button></form>}
        <div className="profile-setting-link"><span>Food categories<small>{user?.foodCategories?.join(' · ') || 'Set by your shop profile'}</small></span></div>
        <a className="profile-setting-link" href="tel:+919487620467"><span>Help and support<small>Call +91 9487620467</small></span><ArrowRight size={15} /></a>
      </section>
      <PwaInstallSettings />
    </div>
  </>
}

export function ShopImpactPage() {
  return <Suspense fallback={<div className="chart-loading">Loading impact chart…</div>}><ShopImpactContent /></Suspense>
}