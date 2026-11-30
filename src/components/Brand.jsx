import { Leaf } from 'lucide-react'
import { Link } from 'react-router-dom'

export function Brand({ inverse = false, compact = false }) {
  return (
    <Link className={`brand${inverse ? ' brand--inverse' : ''}${compact ? ' brand--compact' : ''}`} to="/" aria-label="LastBite home">
      <span className="brand-mark" aria-hidden="true"><Leaf size={18} strokeWidth={2.5} /></span>
      {!compact && <span>lastbite<span className="brand-period">.</span></span>}
    </Link>
  )
}