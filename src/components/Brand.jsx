import { Link } from 'react-router-dom'

export function Brand({ inverse = false, compact = false }) {
  return (
    <Link className={`brand${inverse ? ' brand--inverse' : ''}${compact ? ' brand--compact' : ''}`} to="/" aria-label="LastBite home">
      <img
        className={compact ? 'brand-image brand-image--mark' : 'brand-image'}
        src={compact ? '/brand/lastbite-mark.png' : '/brand/lastbite-logo-horizontal.png'}
        alt=""
      />
    </Link>
  )
}
