import { lazy, useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, Check, Eye, EyeOff, Leaf, MapPin, Menu, ShoppingBag, Store, X } from 'lucide-react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Brand } from '../components/Brand.jsx'
import { useApp } from '../state/useApp.js'
import { CATEGORIES, DEFAULT_CITY, TAMIL_NADU_DISTRICTS } from '../data/mockData.js'
import { GOOGLE_CLIENT_ID, decodeGoogleCredential, loadGoogleIdentityServices } from '../utils/googleOAuth.js'
import { isLocalDemoAuthEnabled } from '../utils/demoAuth.js'
import { runExclusive } from '../utils/runExclusive.js'

const heroImage = 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=2200&q=88'
const PublicShopperBrowsePage = lazy(() => import('./ShopperPages.jsx').then(({ BrowsePage }) => ({ default: BrowsePage })))
const PublicShopperListingDetailPage = lazy(() => import('./ShopperPages.jsx').then(({ ListingDetailPage }) => ({ default: ListingDetailPage })))

function PublicNav() {
  const [open, setOpen] = useState(false)
  const { user } = useApp()
  return (
    <header className="public-nav">
      <div className="public-nav-inner">
        <Brand />
        <button className="icon-button mobile-menu-toggle" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
        <nav className={`public-links${open ? ' public-links--open' : ''}`} aria-label="Main navigation">
          <a href="/#how-it-works" onClick={() => setOpen(false)}>How it works</a>
          <a href="/#for-shops" onClick={() => setOpen(false)}>For shops</a>
          <Link to="/browse" onClick={() => setOpen(false)}>Explore food</Link>
          {user?.role === 'admin' && <Link to="/admin" onClick={() => setOpen(false)}>Admin dashboard</Link>}
          <Link className="nav-sign-in" to="/sign-in" onClick={() => setOpen(false)}>Sign in</Link>
          <Link className="button button--green button--small" to="/get-started" onClick={() => setOpen(false)}>Get started <ArrowUpRight size={15} /></Link>
        </nav>
      </div>
    </header>
  )
}

function PublicFooter() {
  return (
    <footer className="public-footer">
      <div className="footer-main">
        <div className="footer-brand-block"><Brand inverse /><p>Good food, shared locally.<br />Less waste, one pickup at a time.</p></div>
        <div className="footer-column"><strong>Explore</strong><a href="/#how-it-works">How it works</a><a href="/#for-shops">For shops</a><Link to="/browse">Browse food</Link></div>
        <div className="footer-column"><strong>Good to know</strong><Link to="/legal/terms">Terms</Link><Link to="/legal/privacy">Privacy</Link></div>
      </div>
      <div className="footer-bottom"><span>© 2026 LastBite.</span><span>Impact estimates are illustrative.</span><a href="https://unsplash.com" target="_blank" rel="noreferrer">Food photography via Unsplash</a></div>
    </footer>
  )
}

export function LandingPage() {
  return (
    <div className="public-page">
      <PublicNav />
      <main>
        <section className="landing-hero">
          <div className="landing-hero-content">
            <p className="hero-location"><MapPin size={15} /> Surplus from local shops</p>
            <h1>Good food.<br /><span>Ready for pickup.</span></h1>
            <p className="hero-copy">Browse surplus from nearby shops, reserve a listing, then collect it during the pickup window shown.</p>
            <div className="hero-actions"><Link className="button button--green" to="/browse">Browse listings <ArrowRight size={17} /></Link><Link className="button button--outline-dark" to="/get-started">Get started <ArrowUpRight size={16} /></Link></div>
            <div className="hero-footnote"><span className="hero-footnote-dot" /> Local food listings <span className="hero-footnote-divider">·</span> Shop-set pickup windows</div>
          </div>
          <div className="landing-hero-visual"><img src={heroImage} alt="Fresh produce at a local market" /></div>
        </section>

        <section className="intro-strip" id="how-it-works">
          <div className="intro-strip-heading"><span>Better by the end of the day</span><h2>Good food shouldn’t<br />have to go to waste.</h2></div>
          <div className="intro-strip-copy"><p>LastBite brings nearby shops and hungry neighbors together around the food that’s still good, just waiting for a home.</p><Link className="text-link" to="/get-started">Find your first rescue <ArrowRight size={16} /></Link></div>
        </section>

        <section className="steps-section">
          <div className="section-heading"><span>Three easy steps</span><h2>From surplus to supper.</h2></div>
          <div className="steps-grid">
            <article className="step-item"><span className="step-index">01</span><ShoppingBag size={21} /><h3>Shops list surplus</h3><p>Each listing shows the food, price, and pickup window set by the shop.</p></article>
            <article className="step-item"><span className="step-index">02</span><Check size={21} /><h3>Reserve a listing</h3><p>Choose a listing that works for you and reserve it through LastBite.</p></article>
            <article className="step-item"><span className="step-index">03</span><Leaf size={21} /><h3>Collect from the shop</h3><p>Pick up your reservation during the window shown on the listing.</p></article>
          </div>
        </section>

        <section className="shopper-benefits">
          <div className="benefits-intro"><span>For your table</span><h2>Find nearby food.<br />Check the price first.</h2><p>Compare the listed price and pickup details before you reserve food from a local shop.</p></div>
          <div className="benefit-list"><article><strong>01</strong><div><h3>Better value, plainly shown</h3><p>See the original and LastBite price before you reserve.</p></div></article><article><strong>02</strong><div><h3>Pickup that fits today</h3><p>Each listing shows its collection window and shop location up front.</p></div></article><article><strong>03</strong><div><h3>Local finds, not mystery bags</h3><p>Know what’s inside, what allergens are listed, and how much is left.</p></div></article></div>
        </section>

        <section className="landing-market" id="for-shops">
          <div className="market-image"><img src="https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=1200&q=85" alt="Freshly baked bread on a bakery counter" loading="lazy" /></div>
          <div className="market-copy"><span>For neighborhood shops</span><h2>List surplus for local pickup.</h2><p>Add food that is available, set its price and pickup window, and let shoppers reserve it for collection from your shop.</p><Link className="button button--green" to="/register/shop">List surplus <ArrowRight size={16} /></Link><div className="market-note"><Store size={17} /><span>For bakeries, grocers, cafés, and more.</span></div></div>
        </section>

        <section className="impact-band"><div><span>Pickup and impact</span><h2>Track the impact of your pickups.</h2></div><div className="impact-band-stat"><span>Your account includes</span><strong><Leaf size={22} /> Pickup impact estimates</strong><p>Your impact view tracks rescued weight, savings, and estimated emissions avoided. Demo values are clearly marked.</p><Link className="text-link text-link--light" to="/get-started">Create an account <ArrowRight size={16} /></Link></div></section>

        <section className="landing-close"><p>Browse what local shops have available.</p><Link className="button button--green" to="/browse">Browse listings <ArrowRight size={16} /></Link></section>
      </main>
      <PublicFooter />
    </div>
  )
}

export function AccountTypePage() {
  return (
    <div className="auth-page"><PublicNav /><main className="choice-wrap"><Link className="back-link" to="/"><ArrowRight size={15} className="back-arrow" /> Back to home</Link><div className="choice-title"><span>Welcome to LastBite</span><h1>How would you like<br />to join us?</h1><p>Choose the account that fits your day.</p></div><div className="choice-grid"><Link className="choice-card" to="/register/shopper"><span className="choice-icon choice-icon--lime"><ShoppingBag size={22} /></span><span className="choice-card-text"><strong>I’m here to shop</strong><span>Discover local surplus, reserve a pickup, and save on good food.</span></span><ArrowUpRight size={19} /></Link><Link className="choice-card" to="/register/shop"><span className="choice-icon choice-icon--amber"><Store size={22} /></span><span className="choice-card-text"><strong>I run a local shop</strong><span>List your surplus, welcome new neighbors, and reduce waste.</span></span><ArrowUpRight size={19} /></Link></div><p className="choice-login">Already have an account? <Link to="/sign-in">Sign in</Link></p></main><PublicFooter /></div>
  )
}

export function SignInPage() {
  const { login, googleLogin, localDemoLogin } = useApp()
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const googleButtonRef = useRef(null)
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [demoLoading, setDemoLoading] = useState('')
  const [error, setError] = useState('')
  const [role, setRole] = useState(['shop', 'admin'].includes(params.get('role')) ? params.get('role') : 'shopper')
  const submitting = useRef(false)
  const demoAuthEnabled = isLocalDemoAuthEnabled({
    mode: import.meta.env.VITE_DEMO_AUTH_MODE,
    enabled: import.meta.env.VITE_ENABLE_DEMO_AUTH,
    isDev: import.meta.env.DEV,
    hostname: typeof window === 'undefined' ? '' : window.location.hostname,
  })

  useEffect(() => {
    if (role === 'admin' || demoAuthEnabled || !GOOGLE_CLIENT_ID || !googleButtonRef.current) return

    let cancelled = false
    loadGoogleIdentityServices().then(() => {
      if (cancelled || !googleButtonRef.current) return
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: ({ credential }) => {
          if (!credential) {
            toast.error('Google did not return a usable credential.')
            setGoogleLoading(false)
            return
          }
          setGoogleLoading(true)
          googleLogin(credential, role)
            .then(() => {
              toast.success('Signed in with Google.')
              const next = location.state?.from
              navigate(typeof next === 'string' && next.startsWith('/') ? next : role === 'shop' ? '/shop/profile' : '/shopper/profile')
            })
            .catch((error) => {
              if (role === 'shop' && error.status === 409 && error.message === 'Complete shop details to create your LastBite shop account.') {
                sessionStorage.setItem('lastbite_google_shop_credential', credential)
                navigate('/register/shop?oauth=google', { replace: true })
                return
              }
              toast.error(error.message || 'Google sign-in is unavailable.')
            })
            .finally(() => setGoogleLoading(false))
        },
      })
      googleButtonRef.current.replaceChildren()
      window.google.accounts.id.renderButton(googleButtonRef.current, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'pill',
        width: Math.max(280, Math.min(360, googleButtonRef.current.clientWidth || 360)),
      })
    }).catch(() => {
      if (!cancelled) toast.error('Google sign-in could not load.')
    })

    return () => { cancelled = true }
  }, [demoAuthEnabled, googleLogin, location.state?.from, navigate, role])

  async function submit(event) {
    event.preventDefault()
    if (submitting.current) return
    setError('')
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email') || '').trim()
    const password = String(form.get('password') || '')
    if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 8) return setError('Invalid email or password. Use a valid email and at least 8 password characters.')
    const remember = form.get('remember') === 'on'
    try {
      await runExclusive(submitting, setLoading, async () => {
        await login({ email, password, remember, role })
        toast.success('Welcome back.')
        const next = location.state?.from
        navigate(typeof next === 'string' && next.startsWith('/')
          ? next
          : role === 'admin' ? '/admin' : role === 'shop' ? '/shop/profile' : '/shopper/profile')
      })
    } catch (requestError) {
      setError(requestError.message || 'Sign-in failed. Please try again.')
    }
  }

  async function continueWithLocalDemo(demoRole) {
    setError('')
    setDemoLoading(demoRole)
    try {
      await localDemoLogin(demoRole)
      toast.success(`Signed in as the demo ${demoRole === 'shop' ? 'shop owner' : 'shopper'}.`)
      navigate(demoRole === 'shop' ? '/shop' : '/shopper', { replace: true })
    } catch (requestError) {
      setError(requestError.message || 'Local demo sign-in failed. Please try again.')
    } finally {
      setDemoLoading('')
    }
  }

  return <AuthFrame title="Welcome back." subtitle="Sign in to pick up where you left off."><div className="role-switch role-switch--three" role="group" aria-label="Account type"><button className={role === 'shopper' ? 'is-selected' : ''} type="button" onClick={() => setRole('shopper')}>Shopper</button><button className={role === 'shop' ? 'is-selected' : ''} type="button" onClick={() => setRole('shop')}>Shop</button><button className={role === 'admin' ? 'is-selected' : ''} type="button" onClick={() => setRole('admin')}>Admin</button></div><form className="form-stack" onSubmit={submit} aria-busy={loading}><label>Email address<input name="email" type="email" autoComplete="email" placeholder="you@example.com" required /></label><label>Password<span className="password-field"><input name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="At least 8 characters" required minLength={8} /><button type="button" className="field-action" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label><div className="form-meta"><label className="check-label"><input type="checkbox" name="remember" /> Remember me</label><Link className="link-button" to="/forgot-password">Forgot password?</Link></div>{error && <p className="form-error" role="alert">{error}</p>}<button className="button button--green button--full" type="submit" disabled={loading || googleLoading || Boolean(demoLoading)} aria-busy={loading}>{loading ? 'Signing in…' : 'Sign in'} {!loading && <ArrowRight size={16} />}</button></form>{demoAuthEnabled && role !== 'admin' ? <section className="local-demo-auth" aria-labelledby="local-demo-auth-title"><p className="local-demo-label" id="local-demo-auth-title">Local demo login</p><p className="local-demo-caption">Development-only accounts. No Google account or OAuth is used.</p><div className="local-demo-actions"><button className="button button--google button--full" type="button" onClick={() => continueWithLocalDemo('shopper')} disabled={loading || googleLoading || Boolean(demoLoading)}>{demoLoading === 'shopper' ? 'Signing in…' : 'Continue with Google as Shopper'}</button><button className="button button--google button--full" type="button" onClick={() => continueWithLocalDemo('shop')} disabled={loading || googleLoading || Boolean(demoLoading)}>{demoLoading === 'shop' ? 'Signing in…' : 'Continue with Google as Shop Owner'}</button></div></section> : role === 'admin' ? null : GOOGLE_CLIENT_ID ? <div className="google-oauth-button" ref={googleButtonRef} aria-label="Continue with Google" /> : null}<p className="auth-switch">New to LastBite? <Link to="/get-started">Create an account</Link></p></AuthFrame>
}

export function RegisterPage() {
  const { role = 'shopper' } = useParams()
  const isShop = role === 'shop'
  const [params] = useSearchParams()
  const googleShop = isShop && params.get('oauth') === 'google'
  const googleCredential = googleShop ? sessionStorage.getItem('lastbite_google_shop_credential') : null
  const googleProfile = googleCredential ? decodeGoogleCredential(googleCredential) : null
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const { register, googleRegisterShop } = useApp()
  const submitting = useRef(false)

  async function submit(event) {
    event.preventDefault()
    if (submitting.current) return
    setError('')
    if (!event.currentTarget.reportValidity()) {
      setError('Complete the required fields and check that each value is valid.')
      return
    }
    const data = Object.fromEntries(new FormData(event.currentTarget).entries())
    if (!/^\S+@\S+\.\S+$/.test(data.email)) return setError('Enter a valid email address.')
    if (!googleShop && data.password !== data.confirmPassword) return setError('Those passwords don’t match yet.')
    if (!googleShop && !/^(?=.*[A-Za-z])(?=.*\d).{8,128}$/.test(data.password)) return setError('Use at least 8 characters, including a letter and a number.')
    if (!data.terms) return setError('Please accept the terms to continue.')
    try {
      await runExclusive(submitting, setLoading, async () => {
        if (googleShop) {
          if (!googleCredential) throw new Error('Your Google sign-in expired. Please continue with Google again.')
          await googleRegisterShop({
            credential: googleCredential,
            shopName: data.shopName,
            ownerName: data.ownerName,
            phone: data.phone,
            address: data.address,
            city: data.city,
            category: data.category,
          })
          sessionStorage.removeItem('lastbite_google_shop_credential')
        } else {
          await register({ ...data, role })
        }
        toast.success('Your account has been created.')
        navigate(`/onboarding/${role}`)
      })
    } catch (requestError) {
      setError(requestError.message || 'Account creation failed. Please try again.')
    }
  }

  return <AuthFrame title={googleShop ? 'Finish setting up your shop.' : isShop ? 'Open your shop.' : 'Join the good find.'} subtitle={googleShop ? 'Add your shop details to continue with Google.' : isShop ? 'Set up your shop account to start sharing surplus.' : 'Create an account and find something good nearby.'} wide><form className="form-stack register-form" onSubmit={submit} noValidate aria-busy={loading}><div className="form-grid">{isShop && <label>Shop name<input name="shopName" required placeholder="Your shop name" autoComplete="organization" /></label>}<label>{isShop ? 'Owner name' : 'Full name'}<input name={isShop ? 'ownerName' : 'fullName'} required autoComplete="name" defaultValue={googleShop ? googleProfile?.name : undefined} placeholder="Your name" /></label><label>Email address<input name="email" type="email" required autoComplete="email" defaultValue={googleShop ? googleProfile?.email : undefined} readOnly={googleShop} placeholder="you@example.com" /></label><label>Phone number<input name="phone" type="tel" required autoComplete="tel" placeholder="(555) 000-0000" /></label>{isShop ? <><label>Shop address<input name="address" required autoComplete="street-address" placeholder="Street and neighborhood" /></label><DistrictSelect label="City" name="city" /><label>Shop category<select name="category" required defaultValue=""><option value="" disabled>Choose a category</option><option>Bakery</option><option>Grocery</option><option>Cafe</option><option>Restaurant</option><option>Farm shop</option><option>Other</option></select></label></> : <DistrictSelect label="City or district" name="city" />}{!googleShop && <><label>Password<span className="password-field"><input name="password" type={showPassword ? 'text' : 'password'} required minLength={8} autoComplete="new-password" placeholder="At least 8 characters" /><button type="button" className="field-action" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label><label>Confirm password<input name="confirmPassword" type="password" required minLength={8} autoComplete="new-password" placeholder="Enter it again" /></label></>}</div>{isShop && <p className="notice-line"><Store size={16} /> Shop accounts begin pending verification. A verified shop can publish public listings.</p>}<label className="check-label terms-check"><input type="checkbox" name="terms" /> I agree to the <Link to="/legal/terms">Terms</Link> and <Link to="/legal/privacy">Privacy Policy</Link>.</label>{error && <p className="form-error" role="alert">{error}</p>}{googleShop && !googleCredential && <p className="form-error" role="alert">Google sign-in expired. <Link to="/sign-in?role=shop">Continue with Google again</Link>.</p>}<button className="button button--green button--full" type="submit" disabled={loading || (googleShop && !googleCredential)} aria-busy={loading}>{loading ? 'Creating account…' : `Create ${isShop ? 'shop ' : ''}account`} {!loading && <ArrowRight size={16} />}</button></form><p className="auth-switch">Already have an account? <Link to={`/sign-in?role=${role}`}>Sign in</Link></p></AuthFrame>
}

export function ForgotPasswordPage() {
  const { forgotPassword } = useApp()
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    setResetToken('')
    setLoading(true)
    try {
      const result = await forgotPassword({ email })
      setMessage(result.message)
      setResetToken(result.developmentResetToken || '')
    } catch (requestError) {
      setError(requestError.message || 'Password reset could not be started.')
    } finally {
      setLoading(false)
    }
  }

  return <AuthFrame title="Reset your password." subtitle="We’ll send a secure link if that email has an account."><form className="form-stack" onSubmit={submit}><label>Email address<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>{message && <p className="success-inline" role="status">{message}</p>}{resetToken && <Link className="text-link" to={`/reset-password?token=${encodeURIComponent(resetToken)}`}>Continue to reset password</Link>}{error && <p className="form-error" role="alert">{error}</p>}<button className="button button--green button--full" disabled={loading}>{loading ? 'Sending…' : 'Send reset link'} <ArrowRight size={16} /></button><Link className="auth-switch" to="/sign-in">Back to sign in</Link></form></AuthFrame>
}

export function ResetPasswordPage() {
  const { resetPassword } = useApp()
  const [params] = useSearchParams()
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (password !== confirmPassword) {
      setError('Those passwords don’t match yet.')
      return
    }
    setLoading(true)
    try {
      await resetPassword({ token: params.get('token') || '', password })
      toast.success('Password updated. Sign in with your new password.')
      navigate('/sign-in')
    } catch (requestError) {
      setError(requestError.message || 'This password reset link is invalid or expired.')
    } finally {
      setLoading(false)
    }
  }

  return <AuthFrame title="Choose a new password." subtitle="Use at least eight characters."><form className="form-stack" onSubmit={submit}><label>New password<input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} /></label><label>Confirm password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required minLength={8} /></label>{error && <p className="form-error" role="alert">{error}</p>}<button className="button button--green button--full" disabled={loading || !params.get('token')}>{loading ? 'Updating…' : 'Update password'} <ArrowRight size={16} /></button></form></AuthFrame>
}

export function OnboardingPage() {
  const { role = 'shopper' } = useParams()
  const isShop = role === 'shop'
  const { saveShopperProfile, savePreferences, user } = useApp()
  const navigate = useNavigate()
  const [categories, setCategories] = useState(['Bakery', 'Produce'])
  const [distance, setDistance] = useState('3')
  const [notify, setNotify] = useState(true)
  const [city, setCity] = useState(user?.city || DEFAULT_CITY)
  const [openingHours, setOpeningHours] = useState('Mon–Sat, 8:00 AM–6:00 PM')
  const [pickupDuration, setPickupDuration] = useState('90 minutes')
  const [pickup, setPickup] = useState('Please ask for your LastBite order at the counter.')
  const categoryChoices = CATEGORIES.filter((category) => category !== 'All food')

  const [saving, setSaving] = useState(false)

  async function finish() {
    setSaving(true)
    try {
      if (isShop) {
        await savePreferences({
          openingHours: { daily: openingHours, pickupDuration },
          pickupInstructions: pickup,
        })
      } else {
        await saveShopperProfile({
          city,
          district: city,
          maximumDistanceKm: Number(distance),
          foodPreferences: categories,
          notificationPreferences: { nearbyFood: notify },
        })
      }
      toast.success('Your LastBite account is ready.')
      navigate(isShop ? '/shop' : '/shopper')
    } catch (error) {
      toast.error(error.message || 'Could not save your setup.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AuthFrame title={isShop ? 'Your shop, your way.' : 'Let’s find your kind of good.'} subtitle={isShop ? 'A few details help neighbors collect smoothly.' : 'Tune your local food shelf to suit you.'} wide>
      <div className="onboarding-progress"><span>SETUP</span><div><i /></div><span>1 OF 1</span></div>
      {isShop ? (
        <div className="onboarding-fields">
          <div className="profile-confirm"><span className="choice-icon choice-icon--amber"><Store size={22} /></span><div><strong>{user?.name || 'Your shop'}</strong><span>Shop details can be changed later.</span></div><Check size={18} /></div>
          <label>Typical opening hours<input type="text" value={openingHours} onChange={(event) => setOpeningHours(event.target.value)} /></label>
          <label>Pickup instructions<textarea value={pickup} onChange={(event) => setPickup(event.target.value)} rows="3" /></label>
          <label>Default pickup window<select value={pickupDuration} onChange={(event) => setPickupDuration(event.target.value)}><option>60 minutes</option><option>90 minutes</option><option>2 hours</option></select></label>
          <label className="upload-placeholder"><input type="file" accept="image/*" onChange={() => toast('Image preview will be available in a connected shop account.')} /><span>＋</span><strong>Add a shop photo</strong><small>Optional · JPG or PNG</small></label>
        </div>
      ) : (
        <div className="onboarding-fields">
          <DistrictSelect label="Your district" name="city" value={city} onChange={setCity} />
          <fieldset className="category-fieldset"><legend>What do you like to find?</legend><div className="choice-chips">{categoryChoices.map((category) => <button key={category} type="button" className={categories.includes(category) ? 'chip is-selected' : 'chip'} onClick={() => setCategories(categories.includes(category) ? categories.filter((item) => item !== category) : [...categories, category])}>{categories.includes(category) && <Check size={13} />}{category}</button>)}</div></fieldset>
          <label>How far would you travel? <span className="range-value">{distance} km</span><input type="range" min="1" max="10" value={distance} onChange={(event) => setDistance(event.target.value)} /></label>
          <label className="check-label notification-check"><input type="checkbox" checked={notify} onChange={(event) => setNotify(event.target.checked)} /> Let me know when new surplus is nearby</label>
        </div>
      )}
      <div className="onboarding-actions"><button className="button button--green" onClick={finish} disabled={saving}>{saving ? 'Saving…' : 'Finish setup'} {!saving && <ArrowRight size={16} />}</button><button className="link-button" onClick={finish} disabled={saving}>Skip for now</button></div>
    </AuthFrame>
  )
}

function AuthFrame({ children, title, subtitle, wide = false }) {
  return <div className="auth-page"><PublicNav /><main className={`auth-main${wide ? ' auth-main--wide' : ''}`}><Link className="back-link" to="/"><ArrowRight size={15} className="back-arrow" /> Back to LastBite</Link><section className="auth-panel"><div className="auth-panel-aside"><span className="auth-leaf"><Leaf size={22} /></span><p>Good food<br />is worth finding.</p><div className="auth-aside-bottom"><span>Local surplus marketplace</span><span>Coimbatore neighborhood</span></div></div><div className="auth-content"><Brand compact /><h1>{title}</h1><p className="auth-subtitle">{subtitle}</p>{children}</div></section></main><PublicFooter /></div>
}

export function PublicBrowsePage() {
  return <div className="public-page"><PublicNav /><main className="public-browse-frame"><PublicShopperBrowsePage /></main><PublicFooter /></div>
}

export function PublicListingDetailPage() {
  return <div className="public-page"><PublicNav /><main className="public-listing-frame"><PublicShopperListingDetailPage /></main><PublicFooter /></div>
}

export function LegalPlaceholderPage() {
  const { document } = useParams()
  const isPrivacy = document === 'privacy'
  return <div className="public-page"><PublicNav /><main className="legal-placeholder"><span className="section-eyebrow">LastBite · Preview</span><h1>{isPrivacy ? 'Privacy notice' : 'Terms of use'}</h1><p>LastBite stores account and marketplace records on its service. Production legal terms and privacy details must be reviewed and published before launch.</p><Link className="button button--green" to="/get-started">Get started <ArrowRight size={16} /></Link></main><PublicFooter /></div>
}

function DistrictSelect({ label, name, value, onChange, defaultValue = DEFAULT_CITY, required = true }) {
  const controlProps = value === undefined ? { defaultValue } : { value, onChange: (event) => onChange(event.target.value) }
  return <label>{label}<select name={name} required={required} {...controlProps}>{TAMIL_NADU_DISTRICTS.map((district) => <option key={district} value={district}>{district}</option>)}</select></label>
}
