# LastBite

LastBite is a local food-rescue marketplace prototype. Neighborhood shops list surplus food near its expiry time; shoppers reserve discounted items and collect them during a pickup window.

## Demo status

This repository contains a frontend prototype only. Authentication, listings, reservations, preferences, and shop actions use browser-local demo state. No credentials are sent to a server or saved with account profiles. There is no live payment, map, shop verification, notification service, or backend. All shops, listings, reservations, prices, and impact figures are sample data; CO2e values are illustrative and not scientifically verified.

## Run locally

Requires Node.js and pnpm.

```sh
pnpm install
pnpm dev
```

Vite prints the local URL in the terminal.

The Google button opens a remembered local demo profile so the shopper flow can be tried without credentials. It does not connect to Google OAuth; production sign-in needs an OAuth client and backend.

```sh
pnpm build    # Production build
pnpm preview  # Preview production build
pnpm lint     # Oxlint
```

## Route map

| Area | Route | Purpose |
| --- | --- | --- |
| Public | `/` | Introduction, how it works, shopper/shop benefits |
| Public | `/get-started` | Choose Shopper or Shop |
| Public | `/sign-in` | Local demo sign-in and role selection |
| Public | `/register/shopper`, `/register/shop` | Separate account forms |
| Public | `/onboarding/shopper`, `/onboarding/shop` | Role-specific first-run setup |
| Public | `/browse` | Browse sample surplus without signing in |
| Public | `/listing/:listingId` | Listing details and collection information |
| Shopper | `/shopper` | Nearby rescue shelf and sample impact summary |
| Shopper | `/shopper/browse` | Filter and sort listings in the shopper workspace |
| Shopper | `/shopper/listing/:listingId` | Listing details inside the workspace |
| Shopper | `/shopper/reserve/:listingId` | Choose a pickup window and quantity |
| Shopper | `/shopper/reservation-success` | Collection code and pickup summary |
| Shopper | `/shopper/orders`, `/shopper/orders/:orderId` | Order list, details, cancel, and status timeline |
| Shopper | `/shopper/favorites`, `/shopper/impact`, `/shopper/profile` | Saved food, sample impact, and preferences |
| Shop | `/shop` | Shop dashboard and quick actions |
| Shop | `/shop/listings`, `/shop/listings/new` | Listing management, editor, preview, and drafts |
| Shop | `/shop/orders` | Search reservations and mark ready/collected |
| Shop | `/shop/impact`, `/shop/profile` | Sample reporting and shop settings |
| Planned | `/admin` | Admin tools placeholder; no admin actions are available |
| Legal placeholder | `/legal/terms`, `/legal/privacy` | Prototype notices, not production legal documents |

Routes under `/shopper` and `/shop` are role-protected. Reserving from public browse redirects to shopper sign-in.

## User flows

- Public visitor: introduction → explore nearby food or choose an account type → register/sign in → role onboarding.
- Shopper: browse/search/filter → inspect price, allergens, expiry, and pickup → select quantity and window → reserve → show collection code → manage orders and sample impact.
- Shop: register/onboard → create or draft listing → manage active/paused/sold-out listings → mark reservation ready → confirm collection → review sample impact and shop settings.

## Component and folder map

```text
src/
	components/
		Brand.jsx             Shared wordmark
		ListingCard.jsx       Food listing card and save action
		Workspace.jsx         Role guard, desktop sidebar, mobile navigation
	data/
		mockData.js           Sample shops, food listings, orders, impact
	pages/
		PublicPages.jsx       Landing, account choice, auth, onboarding, legal
		ShopperPages.jsx      Browse, details, reservation, orders, impact, profile
		ShopPages.jsx         Dashboard, listings, editor, orders, impact, profile
	state/
		AppContext.jsx        Local app state and persistence
		appContext.js         Context definition
		useApp.js             Shared state hook
	utils/
		currency.js           en-IN rupee formatting
	App.css                 Components, pages, responsive rules
	index.css               Design tokens and global styles
	main.jsx                React entry point
```

## Currency and location

Listings, order totals, savings, shop revenue, and CSV reports use Indian rupees (INR) with Indian number formatting. Sample listings cover Coimbatore, Chennai, Madurai, Tirunelveli, Salem, and Thanjavur. The district picker scopes nearby results; “All Tamil Nadu” shows the full sample set. District distances are illustrative, not live routing data.

## Design system

See [DESIGN.md](DESIGN.md) for the token palette, typography, component patterns, and responsive behavior. The interface uses leaf-green navigation/actions, white working surfaces, warm cream grounding, charcoal text, lime selection, and amber time-sensitive states. Food photography is sourced from Unsplash; marketplace content and all metrics are synthetic.

## Responsive behavior

- Public navigation collapses to a menu on narrow screens; landing sections stack and food photography remains a primary visual.
- Shopper/shop workspaces use a fixed desktop sidebar and switch to a thumb-reachable bottom bar plus slide-in navigation on mobile.
- Listing grids reduce columns by viewport; filters move from a desktop sidebar to a mobile drawer; listing editor and impact panels stack.
- Keyboard focus, labeled controls, semantic headings, visible status labels, and reduced-motion handling are included.

## Implementation checklist

- [x] Public introduction, how-it-works, shopper/shop benefits, footer links, and mobile menu
- [x] Shopper/shop account choice, sign-in, registration validation, and role onboarding
- [x] Shopper browse, filters, sorting, grid/list view, details, favorites, reservation, and collection code
- [x] Shopper orders, order details, sample impact chart, and profile preferences
- [x] Shop dashboard, listing create/edit/draft/pause/delete, reservation management, sample impact, and profile
- [x] Role-aware navigation, browser-local state, empty states, confirmation prompts, and toast feedback
- [x] Planned admin placeholder and legal placeholders clearly labeled
- [ ] Production services: backend, real authentication, payments, maps, notifications, verification, verified environmental calculations, and legal documents

## Sample accounts

The demo sign-in accepts a valid email address and a password of at least six characters, then opens the selected role. Registration stores only profile fields locally; password values are not persisted.

No backend configuration or secrets are required for local development.

