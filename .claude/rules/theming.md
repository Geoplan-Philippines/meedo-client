You must follow the project theme. The source of truth is:

- `src/app/app.preset.ts` — PrimeNG `AppPreset` (primary palette, color scheme)
- `src/styles.css` — CSS variables + Tailwind `@theme` token mapping + fonts

## Colors

- Use Tailwind tokens from the `@theme` block in `src/styles.css`: `bg-primary`, `bg-primary-hover`, `text-primary-foreground`, `bg-primary-soft`, `text-primary-soft-foreground`, `bg-secondary`, `text-body`, `text-heading`, `border-border`, `bg-background`, `bg-destructive`, `bg-muted-destructive`, `bg-success`, `bg-muted-success`, `ring-ring`, etc.
- Or use the underlying CSS vars directly: `var(--primary)`, `var(--text-body)`, `var(--border)`, etc.
- The action color is Geoplan Cobalt: `#0B4EA2` in light, `#6396FA` in dark (`--primary`, `--ring`). There is no second accent color.
- Raw Tailwind palette colors (`bg-blue-500`, `text-red-600`, etc.) are allowed, but whenever you use one outside the theme tokens, leave a brief inline note so devs reviewing can decide whether to promote it into the theme.
- NEVER hardcode hex colors in components or templates. Hex literals only belong in `app.preset.ts` and `styles.css`. One exception: `onboarding-presentation/presentation-theme.css` holds the staff orientation deck's own fixed palette, lazy-loaded with that page.
- For status UI use `destructive` / `muted-destructive` / `success` / `muted-success` tokens — do not invent new red/green shades.

### Surfaces

Surfaces are neutral and matte. Depth comes from this ramp plus 1px borders, not from shadows on content:

| Token | Use |
| --- | --- |
| `--chrome` | App chrome: sidebar, phone top bar, bottom tab bar |
| `--page` | Content canvas inside the workspace frame |
| `--raised` | Small lifted items on the page: board cards, stat tiles |
| `--subtle` | Quiet fills: segmented tracks, skeletons, drop zones |
| `--hover` | Row hover |
| `--selected` | Selected row, active nav item |

- `--text-muted` meets WCAG AA across all light and dark surfaces. `--text-faint` is for icons and decorative glyphs only, never running text.
- `--shadow-frame`, `--shadow-sheet` and `--overlay-scrim` are for floating layers (popovers, sheets, scrims) only.

## PrimeNG

- Rely on `AppPreset` semantic tokens — do not override PrimeNG component colors inline.
- If a new shade is needed, extend `app.preset.ts` (semantic block) rather than patching components.

## Typography

- UI text is **DM Sans**: headings (`h1`–`h6`) through `font-heading`, body, buttons and inputs through `font-body`. Both are already applied globally in `styles.css`; do not re-import or override.
- Data is **JetBrains Mono**: `font-mono`, `var(--font-mono)`, or `.ds-mono` (adds tabular figures). Use it for timestamps, live timers, ticket IDs, work orders, coordinates and hours. Not for prose or labels.
- Do NOT import additional Google Fonts or font families.

## Radius & spacing

- Border radius: use `var(--radius)` / `rounded-base` (6px) for controls and `var(--card-radius)` / `rounded-card` (8px) for cards and popovers. `--frame-radius` (10px) is the workspace frame. Avoid arbitrary `rounded-lg` / `rounded-xl` unless intentional.
- Spacing: Tailwind defaults are fine — no custom scale.

## Viewport & safe areas

- Full-height layouts use `100dvh` (`h-dvh` / `min-h-dvh`), never `100vh` / `h-screen`: mobile browser bars would cover the bottom of the page.
- `index.html` sets `viewport-fit=cover`, so anything pinned to a screen edge must add its inset: `env(safe-area-inset-top)`, `env(safe-area-inset-bottom)`. `body` already handles left and right.
- Below 1024px a 56px tab bar sits at the bottom of the app shell. Page content scrolls above it, so `position: sticky; bottom: 0` works as is; `position: fixed` elements must clear it.
