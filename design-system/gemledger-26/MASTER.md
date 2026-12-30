# Design System Master File

> **LOGIC:** When building a specific page, first check `design-system/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** GemLedger-26
**Generated:** 2026-12-22 22:50:26
**Category:** Banking/Traditional Finance
**Token files:** `tokens.json` (W3C Design Tokens Community Group JSON).
Token files are master-level only; `--page` overrides do not emit tokens.

---

## Global Rules

### Color Palette

| Role | Hex | CSS Variable |
|------|-----|--------------|
| Primary | `#0F172A` | `--color-primary` |
| On Primary | `#FFFFFF` | `--color-on-primary` |
| Secondary | `#1E3A8A` | `--color-secondary` |
| On Secondary | `#FFFFFF` | `--color-on-secondary` |
| Accent/CTA | `#A16207` | `--color-accent` |
| On Accent/CTA | `#FFFFFF` | `--color-on-accent` |
| Background | `#F8FAFC` | `--color-background` |
| Foreground | `#020617` | `--color-foreground` |
| Card | `#FFFFFF` | `--color-card` |
| Card Foreground | `#020617` | `--color-card-foreground` |
| Muted | `#E8ECF1` | `--color-muted` |
| Muted Foreground | `#475569` | `--color-muted-foreground` |
| Border | `#E2E8F0` | `--color-border` |
| Destructive | `#DC2626` | `--color-destructive` |
| On Destructive | `#FFFFFF` | `--color-on-destructive` |
| Ring | `#0F172A` | `--color-ring` |

**Color Notes:** Trust navy + premium gold [Accent adjusted from #CA8A04]

### Typography

- **Heading Font:** IBM Plex Sans
- **Body Font:** IBM Plex Sans
- **Mood:** financial, trustworthy, professional, corporate, banking, serious
- **Google Fonts:** [IBM Plex Sans + IBM Plex Sans](https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@300;400;500;600;700&display=swap)

**CSS Import:**
```css
@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@300;400;500;600;700&display=swap');
```

### Spacing Variables

| Token | Value | Usage |
|-------|-------|-------|
| `--space-xs` | `4px` / `0.25rem` | Tight gaps |
| `--space-sm` | `8px` / `0.5rem` | Icon gaps, inline spacing |
| `--space-md` | `16px` / `1rem` | Standard padding |
| `--space-lg` | `24px` / `1.5rem` | Section padding |
| `--space-xl` | `32px` / `2rem` | Large gaps |
| `--space-2xl` | `48px` / `3rem` | Section margins |
| `--space-3xl` | `64px` / `4rem` | Hero padding |

### Shadow Depths

| Level | Value | Usage |
|-------|-------|-------|
| `--shadow-sm` | `0 1px 2px rgba(0,0,0,0.05)` | Subtle lift |
| `--shadow-md` | `0 4px 6px rgba(0,0,0,0.1)` | Cards, buttons |
| `--shadow-lg` | `0 10px 15px rgba(0,0,0,0.1)` | Modals, dropdowns |
| `--shadow-xl` | `0 20px 25px rgba(0,0,0,0.15)` | Hero images, featured cards |

---

## Component Specs

### Buttons

```css
/* Primary Button */
.btn-primary {
  background: #A16207;
  color: #FFFFFF;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}

.btn-primary:hover {
  opacity: 0.9;
  transform: translateY(-1px);
}

/* Secondary Button */
.btn-secondary {
  background: transparent;
  color: #0F172A;
  border: 2px solid #0F172A;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}
```

### Cards

```css
.card {
  background: #F8FAFC;
  border-radius: 12px;
  padding: 24px;
  box-shadow: var(--shadow-md);
  transition: all 200ms ease;
  cursor: pointer;
}

.card:hover {
  box-shadow: var(--shadow-lg);
  transform: translateY(-2px);
}
```

### Inputs

```css
.input {
  padding: 12px 16px;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  font-size: 16px;
  transition: border-color 200ms ease;
}

.input:focus {
  border-color: #0F172A;
  outline: none;
  box-shadow: 0 0 0 3px #0F172A20;
}
```

### Modals

```css
.modal-overlay {
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
}

.modal {
  background: white;
  border-radius: 16px;
  padding: 32px;
  box-shadow: var(--shadow-xl);
  max-width: 500px;
  width: 90%;
}
```

---

## Style Guidelines

**Style:** Minimalism & Swiss Style

**Keywords:** Clean, simple, spacious, functional, white space, high contrast, geometric, sans-serif, grid-based, essential

**Best For:** Enterprise apps, dashboards, documentation sites, SaaS platforms, professional tools

**Key Effects:** Subtle hover (200-250ms), smooth transitions, sharp shadows if any, clear type hierarchy, fast loading

### Page Pattern

**Pattern Name:** Trust & Authority + Conversion

- **Conversion Strategy:** Security badges. Case studies. Transparent pricing. Low-friction form. Provide pause/stop and stop the logo carousel on focus, hover, and reduced motion. Previous/next controls provide the keyboard equivalent; pause offscreen/hidden and render a static logo set under reduced motion.
- **CTA Placement:** Contact Sales / Get Quote (primary) + Nav
- **Section Order:** Hero (mission/credibility) > Proof (logos, certs, stats) > Solution overview > Clear CTA path

---

## Anti-Patterns (Do NOT Use)

- ❌ Playful design
- ❌ Poor security UX
- ❌ AI purple/pink gradients

### Additional Forbidden Patterns

- ❌ **Emojis as icons** — Use SVG icons (Heroicons, Lucide, Simple Icons)
- ❌ **Missing cursor:pointer** — All clickable elements must have cursor:pointer
- ❌ **Layout-shifting hovers** — Avoid scale transforms that shift layout
- ❌ **Low contrast text** — Maintain 4.5:1 minimum contrast ratio
- ❌ **Instant state changes** — Always use transitions (150-300ms)
- ❌ **Invisible focus states** — Focus states must be visible for a11y

---

## Pre-Delivery Checklist

Before delivering any UI code, verify:

- [ ] No emojis used as icons (use SVG instead)
- [ ] All icons from consistent icon set (Heroicons/Lucide)
- [ ] `cursor-pointer` on all clickable elements
- [ ] Hover states with smooth transitions (150-300ms)
- [ ] Light mode: text contrast 4.5:1 minimum
- [ ] Focus states visible for keyboard navigation
- [ ] `prefers-reduced-motion` respected
- [ ] Responsive: 375px, 768px, 1024px, 1440px
- [ ] No content hidden behind fixed navbars
- [ ] No horizontal scroll on mobile

---

## GemLedger-26 Implementation Amendments & Stack Guidelines

> **NOTE:** The amendments below override the generic palette defaults above to align with the approved GemLedger-26 multi-theme architecture (`fintech` new default, plus polished `cyberpunk` and `chiikawa` presets) and verified React Native 0.76 + Expo 52 + Web constraints.

### Theme 1 — `fintech` (New Default · 俐落高對比 Fintech)
Full minimalist high-contrast Fintech styling: **zero HUD reticles**, **zero background particles**, streamlined single-row AI Quick Add header, no duplicate confirm buttons (`一鍵全部寫入` only for ≥ 2 drafts), and no debug/model badges in standard cards.

#### Light Mode
| Token | Value | Notes |
|-------|-------|-------|
| `background` | `#F8FAFC` | Crisp slate canvas |
| `card` | `#FFFFFF` | High-contrast elevated card |
| `surfaceElevated` | `#F1F5F9` | Recessed/nested surface |
| `border` | `#E2E8F0` | Hairline divider |
| `text` | `#0F172A` | Primary ink |
| `textSecondary` | `#475569` | Secondary copy (≥ 7:1 on white) |
| `textMuted` | `#64748B` | Captions/hints (≥ 4.5:1 on white) |
| `primary` | `#047857` | Emerald 700 (≥ 5.4:1 contrast with `#FFFFFF` `onPrimary`) |
| `onPrimary` | `#FFFFFF` | Text/icons on primary |
| `accent` | `#0F172A` | Trust Navy |
| `income` | `#047857` | Semantic income |
| `expense` | `#DC2626` | Semantic expense |
| `heroGradient` | `#0F172A -> #1E293B -> #064E3B` | Net Worth hero card gradient |

#### Dark Mode
| Token | Value | Notes |
|-------|-------|-------|
| `background` | `#0B0F17` | Deep charcoal-navy canvas |
| `card` | `#131926` | Card layer |
| `surfaceElevated` | `#1C2436` | Elevated/modal layer |
| `border` | `#263147` | Subtle border |
| `text` | `#F8FAFC` | Primary ink |
| `textSecondary` | `#94A3B8` | Secondary copy |
| `textMuted` | `#64748B` | Captions/hints |
| `primary` | `#10B981` | Emerald 500 |
| `onPrimary` | `#052E16` | Deep emerald ink on primary |
| `accent` | `#38BDF8` | Sky highlight |
| `income` | `#34D399` | Semantic income |
| `expense` | `#F87171` | Semantic expense |
| `heroGradient` | `#0F172A -> #132238 -> #064E3B` | Net Worth hero card gradient |

#### Radius & Typography
- **Radius:** `sm: 8`, `md: 12`, `lg: 16`, `card: 16`, `tabBar: 20`, `fab: 28`
- **Typography:** `IBM Plex Sans` / system sans + `fontVariant: ['tabular-nums']` monospace for all monetary figures, exchange rates, and summary metrics.

---

### Theme 2 — `cyberpunk` (Legacy Identity Preserved)
- **Identity kept intact:** Preserve the full original neon HUD aesthetic — `CyberNeuralBackground` (flowing aurora + neural constellation), `HudReticle` corner reticles, sharp `6–10px` corners, and vibrant neon cyan/magenta accents.
- **Surgical readability fixes only:**
  - **Light:** Crisp opaque `#FFFFFF` cards on `#F4F7FB` canvas (replacing stacked semi-transparent surfaces) with WCAG AA secondary text (`#334155`).
  - **Dark:** Slightly toned-down border opacity where text readability suffers (`rgba(0, 240, 255, 0.22)` on dense surfaces), keeping primary cyan `#00F0FF` glow on key figures/CTAs.

---

### Theme 3 — `chiikawa` (Legacy Identity Preserved)
- **Identity kept intact:** Preserve 100% of original Chiikawa charm — `ChiikawaWarmBackground`, `ChiikawaCharacterSprite` mascots, speech bubbles, star collection rewards, warm pastel palette, and `12–27px` rounded corners.
- **Surgical WCAG AA contrast fixes only:**
  - **Light:** Improve light Hero text contrast (`#3E2718` dark cocoa copy on soft warm gradient or deepened warm gradient stop) to hit ≥ 4.5:1 WCAG AA without stripping the warm pastel character.
  - **Dark:** Brighten `textMuted` to `#B89F8B` and preserve clear warm elevation steps (`#1E1612` / `#2B201A` / `#382A22`).

---

### Unified Theme Token Architecture
Replace scattered `isChiikawa ? ... : ...` conditional branches across screens and components with semantic theme tokens:
- `radius` (`sm`, `md`, `lg`, `card`, `tabBar`, `fab`)
- `borderWidth` (card/input stroke weight per preset)
- `showHudReticle` (boolean decoration gate, `true` only on `cyberpunk`)
- `cardShadow` (elevation/shadow profile per preset and mode)

---

### Verified React Native 0.76 + Expo 52 + Web UX & Accessibility Guidelines
- **Touch targets:** iOS `44pt` / Android `48dp` / Web ≥ `24px` with ≥ `8px` spacing between adjacent interactive elements.
- **AI Quick-Add performance (Option A · 精簡對話流):**
  - Decouple composer `TextInput` state into its own component to prevent full chat-list re-renders on every keystroke.
  - Lazy-mount the inactive Manual / AI mode view instead of mounting both heavy trees on modal open.
  - Render chat messages with `FlatList` and wrap `AIDraftCard` with `React.memo`.
  - Display a stable skeleton draft card and staged status feedback (`aria-busy` on Web, `accessibilityLiveRegion="polite"` on native) while AI parses.
- **Keyboard & Accessibility:**
  - Proper `KeyboardAvoidingView` handling on iOS (`padding`) and Android (`height` / window resize) so composer bars are never obscured.
  - Explicit `accessibilityRole` and `accessibilityLabel` on all interactive and icon-only controls (`lucide-react-native`, no emojis as structural icons).
  - Respect `prefers-reduced-motion` on Web and `AccessibilityInfo.isReduceMotionEnabled()` on native for skeleton shimmer, reticle pulses, and spring transitions.

