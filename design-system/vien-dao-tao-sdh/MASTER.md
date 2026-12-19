# Design System Master — Viện Đào tạo Sau Đại học (SDH)

> **Design Intent:** An authoritative, high-density institutional academic operations system (*Institutional Swiss Slate*) combining `ui-ux-pro-max` App Shell / Swiss Modernism 2.0 (Density 8/10) with `design-system-claude` token discipline, flat surfaces, and WCAG 2.2 AA accessibility.

---

## 1. Context & Goals
- **Product:** Internal University Postgraduate Training Management System (Viện Đào tạo Sau Đại học — VMU).
- **Users:** Academic officers, exam/scheduling coordinators, department administrators, lecturers, and postgraduate learners.
- **Primary UX Goal:** Maximize scan speed, keyboard throughput, and reading comfort during long operational sessions while strictly preserving A4 printable/exportable documents and user font-size scaling (`90%–150%`).

---

## 2. Design Tokens & Foundations

### Color Tokens (`:root` & `theme.js`)
| Role | Token | Value | Contrast / Notes |
| :--- | :--- | :--- | :--- |
| Primary Action | `--primary` | `#00658A` | White text: `6.3:1` (AAA) |
| Primary Hover | `--primary-dark` | `#004D6B` | White text: `8.8:1` (AAA) |
| Primary Tint | `--primary-light` | `#EBF5FB` | Active/selected background |
| Institutional Navy | `--secondary` | `#173E75` | Headings, brand anchors (`10.6:1`) |
| Canvas Background | `--canvas-bg` | `#F7F8FA` | Soft cool slate page backdrop |
| Surface / Card | `--surface-bg` | `#FFFFFF` | Primary cards, dialogs, tables |
| Muted Surface | `--muted-surface` | `#F1F5F9` | Toolbars, footers, subtle headers |
| Primary Text | `--text-primary` | `#102333` | `15.4:1` on `#FFFFFF` |
| Secondary Text | `--text-secondary` | `#354959` | `9.2:1` on `#FFFFFF` |
| Muted / Placeholder | `--text-muted` | `#526576` | `6.0:1` on `#FFFFFF` |
| Control Border | `--border-color` | `#7C90A3` | `3.3:1` on `#FFFFFF` (WCAG AA UI) |
| Subtle Divider | `--border-light` | `#CBD5E1` | Internal separators, table rows |
| Table Outer Frame | `--table-border-color` | `#94A6B8` | Crisp table outer frame |
| Table Header Fill | `--table-header-bg` | `#E8F0F7` | `#102333` text: `13.4:1` |
| Table Row Hover | `--table-hover-bg` | `#EFF6FC` | Clear row tracking |
| Focus Ring | `--focus-ring` | `#00658A` | `2px solid`, `2px` offset |
| Semantic Status | `--success` / `--warning` / `--danger` | `#137B3B` / `#934B0D` / `#B52D2D` | Always paired with tinted bg & icon |

### Shape & Elevation
- **Controls, Cards, Dialogs, Menus, Alerts, Chips:** `border-radius: 4px` (`--control-radius: 4px`).
- **Data Table Grids & Cells:** `border-radius: 0px` (`--table-radius: 0px`).
- **Switches & Circular Indicators:** `50%` / `999px`.
- **Elevation:** Flat 1px borders (`--border-light` / `--border-color`) for cards and tables; subtle elevation reserved strictly for floating overlays (`Menu`, `Popper`, `Dialog`).

### Typography & Spacing
- **UI Font:** `"Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", Arial, sans-serif` (Vietnamese diacritic safe).
- **Monospace / Codes:** `"JetBrains Mono", "Cascadia Mono", Consolas, monospace` for codes, IDs, and technical fields.
- **Tabular Numbers:** `font-variant-numeric: tabular-nums` required on scores, credits, fees, counts, and timestamps.
- **Spacing Scale:** `4px`, `8px`, `12px`, `16px`, `24px`, `32px` (`--space-1` .. `--space-8`).

---

## 3. Accessibility Acceptance Criteria (WCAG 2.2 AA)
1. **Contrast:** Body text ≥ `4.5:1`, large text & interactive borders ≥ `3:1`.
2. **Focus Visible:** Every focusable control must show a `2px` focus ring on `:focus-visible`.
3. **Focus Not Obscured:** `html` sets `scroll-padding-top` to clear sticky headers/toolbars.
4. **Reduced Motion:** `@media (prefers-reduced-motion: reduce)` disables non-essential transitions/animations globally.
5. **Icon Semantics:** No emojis as UI icons; decorative SVGs use `aria-hidden="true"`; icon-only buttons require `aria-label`.

---

## 4. Guardrails (Non-Negotiable)
- **A4 Print Isolation:** All screen polish rules must stay scoped to `@media screen` and exclude `.report-preview`, `.a4-paper-sheet`, `.transcript-print-document`, `.gradebook-document`, `.exam-print-sheet`, `.sl-print-sheet`, `#printable-a4-sheet`.
- **Font Scaling (`90%–150%`):** Preserve `[data-font-size]` scaling in `appearance.css`.
- **Security:** Never expose Level 5 credentials/secrets or alter data access controls.
