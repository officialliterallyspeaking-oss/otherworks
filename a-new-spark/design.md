# A New Spark — Design System (`design.md`)

Visual design specification inspired by editorial architectural minimalism: warm alabaster stone, frosted translucent glass, espresso charcoal ink, and muted bronze accents framing full-bleed celebration photography.

---

## 1. Color & Surface System

| Role | Token | Value | Usage |
| :--- | :--- | :--- | :--- |
| **Canvas (Alabaster)** | `--canvas` | `#ece7df` | Outer viewport & primary light surface |
| **Surface Light** | `--surface` | `#f6f3ee` | Cards, inputs, secondary containers |
| **Frosted Glass** | `--glass` | `rgba(248, 245, 240, 0.80)` | Floating sidebar rail, dock cards, modals (`backdrop-filter: blur(22px)`) |
| **Glass Border** | `--glass-line` | `rgba(255, 255, 255, 0.72)` | Subtle inner highlight on frosted containers |
| **Espresso Ink (Primary)** | `--ink` | `#211d19` | Headings, active controls, primary dark capsules |
| **Charcoal Muted** | `--ink-muted` | `#6c635b` | Subtitles, metadata, secondary labels |
| **Hairline Border** | `--line` | `rgba(33, 29, 25, 0.11)` | Dividers, inactive control borders |
| **Warm Bronze Accent** | `--bronze` | `#8c5d34` | Two-tone serif emphasis, editorial highlights |
| **Soft Gold Highlight** | `--bronze-light` | `#c59a64` | Dark-card accents & active indicators |
| **Espresso Dark Surface** | `--surface-dark` | `#231f1c` | Spotlight dock card, primary pills, lightbox |
| **On Dark Primary** | `--on-dark` | `#f6f2eb` | Text on dark surfaces |
| **On Dark Muted** | `--on-dark-muted` | `rgba(246, 242, 235, 0.68)` | Supporting copy on dark cards |

---

## 2. Typography

- **Display Serif**: `"Cormorant Garamond"` (weights `400`, `500`, `600`, italic `400/500`), falling back to `"Playfair Display"` and `Georgia`.
  - Hero Headline: `clamp(2.85rem, 5.4vw, 4.75rem)`, `line-height: 0.98`, `letter-spacing: -0.025em`.
  - Two-tone emphasis: Primary line in `--ink` (`#211d19`), focal word in `--bronze` (`#8c5d34`).
- **UI & Micro-Copy Sans**: `"Plus Jakarta Sans"` (weights `400`, `500`, `600`, `700`).
  - Eyebrows & vertical tags: `11px`, `letter-spacing: 0.18em`, `text-transform: uppercase`, `font-weight: 600`.
  - Metrics & counters: `font-variant-numeric: tabular-nums`.

---

## 3. Navigation Architecture

1. **Floating Vertical Rail Sidebar (`>= 900px`)**:
   - Centered vertically on the left edge (`width: 62px`, `border-radius: 999px`, frosted stone glass).
   - Contains strictly four navigation items: **Home** (`#/`), **All Photos** (`#/all`), **Couples Directory** (`#/couples`), and **View Reels** (launching the fullscreen lightbox reel), with active route rendered inside a circular `--ink` (`#211d19`) pill and accessible hover labels.
   - Mobile (`< 900px`) uses a compact top bar with the brand monogram and a fullscreen frosted drawer matching those same four links.
2. **Minimal Top Brand Strip**:
   - Left: Geometric monogram + tracked uppercase `A NEW SPARK` wordmark.
   - Right: Circular couple-search button (`#/couples`) + dark capsule CTA (`Find Your Photos` with circular white arrow badge).
   - No horizontal multi-link nav clutter; **"The Evening"** is omitted.

---

## 4. Home Hero & Bottom Bento Dock

- **Full-Bleed Atmospheric Hero**:
  - Left side fades cleanly from solid warm alabaster (`#ece7df`) into the full-bleed evening photograph on the right so dark espresso typography maintains high contrast (`>= 7:1`).
  - Top-right stacked architectural attributes (`23 COUPLES`, `118 PORTRAITS`, `FULL-RES ZIP`, `LOKOJA 2026`).
  - Primary dark pill (`Explore All Photos ->`) + circular outline button (`Watch Slideshow`).
- **Bottom 2-Card Bento Dock**:
  1. **Featured Couple Card (Frosted Glass)**: Square-rounded portrait preview, stacked couple avatars, `01 / 06` slide index, couple names, `View Couple ->` link, segmented indicator dashes, and circular `<-` / `->` navigation arrows cycling both the card and hero backdrop.
  2. **Dark Spotlight Card (`#231f1c`)**: Circular preview portrait, top-right circular `↗` button linking to `#/couples`, bold light headline (`Find Your Couple`), and short subtitle.
- **Zero Lower Bands or Footer**: Home remains strictly focused on the full-viewport hero and bento dock.

---

## 5. Sub-Pages & Lightbox

- **All Photos (`#/all`)**: Warm alabaster page header, frosted segmented filter tabs (`All Moments`, `Couple Portraits`, `Celebration & Candid`, `Wide Frames`), shuffle toggle, and multi-column masonry grid with subtle hover captions and direct full-res downloads.
- **Couples Directory (`#/couples`)**: Frosted search bar, A–Z surname filter bar, and rounded museum portrait cards (`aspect-ratio: 3/4`).
- **Couple Detail (`#/couple/:id`)**: Split hero with portrait cover, one-click `Download all (ZIP)`, `Copy couple link`, justified gallery rows, and previous/next couple cards.
- **Lightbox (`#lightbox`)**: Deep espresso backdrop (`rgba(22, 18, 16, 0.95)`), zoom toggle (`Z`), couple profile links, full-res download, and horizontal thumbnail filmstrip rail.

---

## 6. Surface Material Finishes & Mobile Responsiveness

- **Glassmorphism & Frosted / Acrylic UI**: Translucent stone panels (`--glass`, `backdrop-filter: blur(26px) saturate(165%)`) across `.topbar.is-solid`, `.mobile-menu`, `.dock-featured`, `.couple-card`, `.empty`, `.lightbox`, and `.lightbox__top`.
- **Liquid Glass / Spatial UI**: Inner specular refraction (`--liquid-rim`) and elevated separation on `.sidebar-rail`, dock cards, `.topbar__search`, `.menu-btn`, and `.couple-hero__cover`.
- **Neumorphism (Soft UI)**: Dual opposing soft light/shadow (`--neu-raised` / `--neu-pressed`) on `.btn`, `.circle-arrow`, `.alpha-btn`, `.rail-btn:hover`, and debossed `.segmented` / `.search` wells.
- **Claymorphism**: Pillowy 3D volume (`--clay-dark` / `--clay-light`) on `.cta-pill`, `.cta-pill__circle`, active `.rail-btn`, `.rail-play`, `.showreel-btn__circle`, `.circle-arrow--dark`, `.dock-avatar-plus`, `.couple-card__index`, `.masonry__dl`, and `.lb-btn--gold`.
- **Holographic / Iridescent UI**: Champagne-rose-opal-bronze sheen (`--holo-sheen`) across `.page-progress`, `.cta-pill:hover::before`, `.dock-featured::before`, `.dock-dark::before`, `.dock-dark__rule`, `.couple-card:hover::after`, and `.lightbox__progress span`.
- **Mobile Responsiveness**: `overflow-x: clip`, `env(safe-area-inset-top/bottom)` padding, fluid mobile type (`clamp(2.55rem, 10.2vw, 5.15rem)` hero display), `16/10` `.dock-featured__media` below `520px`, horizontally scrollable `.segmented` and `.alpha-bar` controls, capped `.couple-hero__cover`, full-width stacked `.couple-nav__link`, and compact mobile lightbox controls (`38px` arrows, `10px` side stage padding).
