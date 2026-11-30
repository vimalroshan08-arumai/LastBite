# LastBite Design System

## Direction

A neighborhood surplus-food shelf: legible product details and familiar controls, with food photography, clipped savings labels, and clear pickup timing to make the rescue transaction feel tangible. The operating interface stays structured and practical.

## Palette

| Token | Value | Use |
| --- | --- | --- |
| `--forest` | `#184A37` | Primary navigation, buttons, headings on pale surfaces |
| `--forest-deep` | `#12392D` | Public hero and footer grounds |
| `--leaf` | `#2E7550` | Links, selected states, positive impact |
| `--mint` | `#DCEBD8` | Quiet selected and success surfaces |
| `--lime` | `#D9EF78` | Primary hero action, active markers, brand mark |
| `--cream` | `#F4F0E5` | Public market band |
| `--paper` | `#FBFAF6` | Main page background |
| `--white` | `#FFFFFF` | Forms, listing cards, workspace panels |
| `--ink` | `#242A24` | Primary text |
| `--muted` | `#737A70` | Secondary labels and helper text |
| `--line` | `#E4E6DC` | Dividers and control boundaries |
| `--amber` | `#EDB84F` | Time-sensitive and caution states |
| `--coral` | `#E9775B` | Low availability and destructive states |

## Typography

- Display: Bricolage Grotesque, used for landing and page headings.
- Interface/body: Figtree, used for labels, forms, navigation, and reading copy.
- Numeric values use tabular figures where available.
- Both faces load from Google Fonts with sans-serif fallbacks.

## Shape and spacing

- Main listing/panel radius: 6–8px. Small controls: 4–6px. Status labels: compact 3px corners.
- Spacing follows a 4px base, with 8/12/16/24/32px working increments and 48–96px section rhythm.
- Borders define repeated working surfaces; shadows are reserved for popovers and drawers.

## Components and states

- Buttons use forest green for primary actions, lime for the public hero action, and outlined white for secondary actions.
- Listing cards show image, original/discounted price, savings, quantity, expiry, pickup window, details, reserve, and favorite state.
- Status colors communicate meaning: green for active/collected, amber for pickup timing, coral for low availability/cancelled.
- Forms use visible labels, inline validation, explicit save/cancel actions, and a live price/image preview where supported.
- Charts and impact values are explicitly labeled sample data.

## Responsive behavior

- Public nav becomes an expandable menu at 720px.
- Workspaces use a desktop sidebar; mobile uses a slide-in drawer and fixed bottom navigation.
- Browse filters become a mobile drawer, food listings become a two-column grid or compact list, and detail/editor/dashboard columns stack.
- Touch controls remain at least 34px high, with primary buttons at 42–48px.

## Accessibility

Semantic landmarks and headings, labeled inputs, keyboard-operable controls, visible focus rings, status text in addition to color, image alt text, and reduced-motion support are included.

## Data integrity

Sample shops and food listings represent Coimbatore, Chennai, Madurai, Tirunelveli, Salem, and Thanjavur. Prices and order totals use Indian rupees (INR). Districts and kilometre distances are demonstration data, not live shop locations or routing. CO2e values are illustrative only and must not be presented as verified measurements.