import { ArrowUpRight, Clock3, Heart, MapPin } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useApp } from '../state/useApp.js'
import { formatINR } from '../utils/currency.js'

export function ListingCard({ listing, list = false }) {
  const { favorites, setFavorites } = useApp()
  const location = useLocation()
  const routeBase = location.pathname === '/browse' || location.pathname.startsWith('/listing/') ? '' : '/shopper'
  const detailPath = `${routeBase}/listing/${listing.id}`
  const reservePath = `${routeBase}/reserve/${listing.id}`
  const isSaved = favorites.includes(listing.id)
  const discount = Math.round((1 - listing.price / listing.originalPrice) * 100)
  const low = listing.quantity <= 2

  function toggleFavorite(event) {
    event.preventDefault()
    event.stopPropagation()
    setFavorites(isSaved ? favorites.filter((id) => id !== listing.id) : [...favorites, listing.id])
    toast.success(isSaved ? 'Removed from saved food.' : 'Saved for later.')
  }

  return (
    <article className={`listing-card${list ? ' listing-card--list' : ''}`}>
      <div className="listing-image-wrap"><Link to={detailPath} tabIndex={-1} aria-hidden="true"><img className="listing-image" src={listing.image} alt={listing.name} loading="lazy" /></Link><span className="discount-tag">{discount}% less</span><button className={`save-listing${isSaved ? ' is-saved' : ''}`} type="button" aria-label={isSaved ? 'Remove from saved food' : 'Save listing'} aria-pressed={isSaved} onClick={toggleFavorite}><Heart size={17} fill={isSaved ? 'currentColor' : 'none'} /></button></div>
      <div className="listing-card-content"><div className="listing-shop-line"><span>{listing.shopName} · {listing.district}</span><span><MapPin size={12} /> {listing.distance.toFixed(1)} km</span></div><Link className="listing-title" to={detailPath}>{listing.name}</Link><div className="listing-price-row"><span className="listing-price">{formatINR(listing.price)}</span><del>{formatINR(listing.originalPrice)}</del><span className="price-save">Save {formatINR(listing.originalPrice - listing.price)}</span></div><div className="listing-card-foot"><span className={low ? 'pickup-soon' : ''}><Clock3 size={13} /> {listing.expiryHours}h left</span><span>{low ? `Only ${listing.quantity} left` : `${listing.quantity} available`}</span></div><div className="listing-pickup-window"><Clock3 size={12} /> Pickup {listing.pickupWindow}</div><div className="listing-card-actions"><Link className="listing-card-action" to={detailPath}>Details <ArrowUpRight size={14} /></Link><Link className="button button--green button--small" to={reservePath}>Reserve</Link></div></div>
    </article>
  )
}