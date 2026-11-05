# ComplianceOS UI Patterns

How to build screens in this codebase now that the design system (Release B-2) is live. Styling is inline React `CSSProperties` plus the class names in `src/components/ds/ds.css`. There is no CSS framework and no Tailwind.

Decision numbers (D-01 to D-23) refer to `.planning/phases/02-b-design-system/02-CONTEXT.md`. The look itself is specified in `.planning/phases/02.1-b-2-design-system-goes-live/02.1-UI-SPEC.md`.

---

## Imports

New code takes tokens from `@theme/ds` and components from `src/components/ds`.

```ts
import { ds } from '@theme/ds'
import { Button, Banner, Badge, PageHeader, EmptyState } from '...'   // see "Which path" below
import { Num, Money, DateText } from '@/components/ds/Num'
import { CountryChip } from '@/components/ds/Chip'
import { DsIcon } from '@/components/ds/icons'
```

`src/theme/ds.ts` is the single source of design values. It is the only place under `src/` that holds colour hex values for UI work (the other exception is `documentColors`, see "Generated documents").

The older import still works and is still used by about 77 files:

```ts
import { colors, spacing, borderRadius, fontSize, fontWeight, fontFamily, shadow } from '@theme/index'
```

Every key in `@theme/index` is now derived from `ds.ts`, so those files already show the new look. Use the legacy keys when you are editing a file that already uses them. Use `ds` in new files. Do not add a new key to `@theme/index`.

### Which path for the shared components

The live shared components keep their old paths and props so no screen had to change imports. Some of them are now the ds component, some are restyled in place:

| Import path | What it is now |
|---|---|
| `src/components/Banner` | Re-export of `ds/Banner` |
| `src/components/PageHeader` | Re-export of `ds/PageHeader` |
| `src/components/Button`, `Badge`, `Card`, `EmptyState` | Restyled in place on ds tokens. Same props. All 14 Badge variant names still work and map to four tones |
| `src/components/Input` (`Input`, `Textarea`), `Tabs`, `Modal`, `Toast`, `Spinner`, `LoadingSkeleton` | Restyled in place on ds tokens |
| `src/components/ds/*` | The ds originals: `Dialog`, `ConfirmDialog`, `TextField`, `SelectField`, `TextAreaField`, `DateInput`, `DataTable`, `RecordCard`, `StatStrip`, `OptionCard`, `SaveStatus`, `Skeleton`, `UsageMeter`, `LockedCard`, `ReadOnlyScope`, `SideNavItem` |

For a new screen, prefer the ds versions in `src/components/ds`. Do not fork a second copy of a shared component.

Never import from `@/styles/*` (that folder is deleted). Never write a raw hex value in a component. Never import `src/App.css` or `DesignSystemDemo`; both files are deleted.

---

## Colour

Each colour has one meaning.

| Meaning | Token | Use |
|---|---|---|
| Done, received | `ds.colors.status.done` (`text`, `bg`, `banner`, `border`) | Verified, realised, paid |
| Needs you | `ds.colors.status.needs` (`text`, `mark`, `bg`, `banner`, `border`) | Deadline close, review needed |
| Breach, blocked | `ds.colors.status.breach` (`text`, `mark`, `bg`, `banner`, `border`) | Overdue, rejected, destructive actions |
| Information | `ds.colors.status.info` | Grey. Plain notes, neutral states |
| Action | `ds.colors.accent`, `accentHover`, `accentPressed` | Buttons and links. Nothing else |

Those are the four status meanings: green is done, amber needs you, red is a breach, grey is information. Teal (`accent`) is not a status colour.

Teal is for actions only. Use it for:

- primary and call-to-action buttons (fills),
- links,
- the 2px active bar and active text in the sidebar,
- the 2px underline of the selected tab,
- the focus ring and the spinner.

Do not use teal for status, for tinted panels, for icons that only decorate, for the selected state of an option card (that is a 2px dark `ds.colors.selected` border plus a `Check` icon, D-23), or for headings.

Neutrals: `page` (page background), `surface` (cards, inputs), `surfaceMuted`, `text`, `textMuted` (secondary text), `placeholder`, `divider`, `inputBorder` (form controls, 3:1 against the surface). `disabled` is for disabled controls and non-text marks only. It fails contrast as text.

Legacy names in `@theme/index`:

- `colors.primary` is the neutral dark text colour. It is no longer navy and no longer an action colour. Use it for headings, selection borders and dark fills such as a tooltip.
- Action fills use `colors.accent` (hover `colors.accentHover`). `colors.cta` and `colors.ctaHover` resolve to the same teal pair, so old code keeps working, but write `colors.accent` in anything you touch.
- `colors.accentSurface` is grey now. Information is not teal.
- The sidebar keys describe the light sidebar.

There is no orange, no purple or indigo, and no gradient anywhere in the app (D-01, D-08).

Text on a coloured background must be the matching `text` colour from the same status group. Do not mix the background of one group with the text of another.

---

## Type

| Face | Token | Use |
|---|---|---|
| IBM Plex Sans, weights 400 and 600 | `ds.fontFamily.ui` | All UI text: body, headings, labels, buttons |
| Space Grotesk, tabular figures | `ds.fontFamily.num` | Numbers only: amounts, dates, counts, ids. Use `Num`, `Money` and `DateText` |
| JetBrains Mono | `ds.fontFamily.code` | Code blocks only (for example the ICEGATE text). Never for numbers |

In `@theme/index`, `fontFamily.sans` is the UI face, `fontFamily.mono` is the numbers face (no longer a monospace face), and `fontFamily.code` is the code face.

Sizes: 12px caption, 14px body, 18px heading, 24px display. Body is `var(--ds-fs-body, 14px)` and becomes 16px at 640px and under. Weights: 400 and 600. No 500 or 700.

Numbers: wrap every figure in `Num`, `Money` or `DateText`. They set the numbers face, tabular figures and no wrapping.

- `Money` shows one amount in the currency it was recorded in. It never converts and never sums across currencies. A negative amount prints with the sign first (`-₹99,999`). A missing or non-finite amount prints the em dash.
- `DateText` prints the one house format, `15 Jul 2026`.

Headings are left-aligned and modest in size (D-04).

---

## Shape

- Radius is 4px for controls, cards, chips, badges and tables, and 6px for overlays (modal, menu, tooltip, toast). Nothing is rounder than 6px, except the 50% radius used for a spinner or a dot.
- Cards and tables have a 1px `divider` border and no shadow.
- There is one shadow in the system, `ds.shadow.overlay`, and it is for overlays only. In `@theme/index`, `shadow.none` and the overlay shadow are the only meaningful values.
- No hover lift. Do not use `translateY`, a scale, or a growing shadow on hover. Change the background or border colour instead.
- Prefer rows and thin dividers over stacks of cards on desktop (D-02).

---

## States

### Banner

`Banner` takes a `kind` of `error`, `ok`, `warn` or `info`, a `text`, and optionally `onRetry` and `retryLabel`. It prints only the text you give it. Never pass raw database error text to a Banner.

Retry labels:

- On a screen that has not been restyled yet, leave the default label `Retry`.
- On a restyled screen, say what the retry does: `Retry loading` for a load failure, `Retry saving` for a save failure.

### Save status

`SaveStatus` shows `idle`, `saving`, `saved` or `failed`. In the failed state it offers `Retry saving`. The retry control is a write control, so it greys out in a read-only scope.

### Skeleton and loading

Use `Skeleton` or `StateLoading` for a screen that is loading. Bars are visible grey, the container has `aria-busy`, and the pulse stops under reduced motion. While data loads, a figure shows the en dash (see "Dashes"), never `0` or an empty string.

### Empty state

`EmptyState` is a left-aligned column with a title, a short description, a primary action and an optional ghost secondary action. Say what is missing and what to do next. The `icon` prop is still accepted but deprecated, and it is not drawn.

### Read-only

Wrap write areas in `ReadOnlyScope`. A control with the `write` prop is greyed (not removed) while the scope is read-only or still loading. The note reads "View only - ask the owner". This is presentation only; access is enforced on the server.

### Buttons

One primary button per area. Variants: `primary` (solid teal), `secondary`, `outline`, `ghost`, `danger`. `cta` is accepted as an alias of `primary`. A loading or write-locked button does not call `onClick` and cannot submit a form.

### Badges

Badges are for status only, using the four status tones. No decorative pills (D-05).

---

## Dashes

Two different dashes mean two different things. Both live in `src/lib/glyphs.ts`.

| Constant | Glyph | Meaning |
|---|---|---|
| `PENDING` | en dash `–` | The value is still loading |
| `NO_VALUE` | em dash `—` | There is no value to show |

Use `PENDING` while a query is in flight, and `NO_VALUE` when the record has nothing for that field. Do not fill a missing value in from another column. `orNoValue()` in `ds/empty-value.ts` turns `null`, `undefined`, `false` and `''` into the em dash and leaves `0` alone.

The usage meter keeps the en dash while it loads, so its loading text reads `– of –`. The owner chose the en dash for loading at the Release B-1 review (item 5). That choice supersedes the Copywriting row in the Release B-1 UI-SPEC that drew an em dash for the meter. Known limitation (e) from the B-1 notes is settled this way.

`NBSP` (no-break space) keeps a figure and its unit on one line.

---

## Phone

At 640px and under (`ds.layout.phoneMax`):

- Body text becomes 16px (the `--ds-fs-body` variable).
- Tables become a bordered `RecordCard` per row: 1px border, 4px radius, no shadow, label and value lines inside (D-10). `DataTable` does this from its `card` spec. Card labels do not wrap; values may break.
- `StatStrip` becomes 2 by 2.
- Controls and tap targets are at least 44px high. Use the `ds-tap` class or a ds control rather than setting a height.
- A form that opens as a side panel on desktop opens as a full-width `Dialog` sheet with a sticky footer.
- Cards stay flat. The phone card is the only place D-02's "no stacks of cards" rule bends.

Do not set an inline `min-height` on a button. The `.ds-btn` rule in `ds.css` owns the heights (32, 36, 44px).

---

## Icons

Icons are lucide line icons drawn through `DsIcon` in `src/components/ds/icons.tsx`.

- Stroke width is 1.5, set by `DsIcon`.
- Sizes: 16px inline with text, 20px in the sidebar. No other size.
- The icon takes the surrounding text colour. No coloured circle or tinted square behind it.
- An icon sits next to a text label. It stands alone only for close and menu, and then it has an `aria-label`.
- Navigation icons come from `NAV_ICONS` in `src/components/ds/icon-map.ts`. Each of the 18 sidebar items has its own icon. Add a new view there, not in `Sidebar.tsx`.
- No emoji, no dingbats (the `✕` style marks) and no flag emoji, anywhere in the app (D-17).

---

## Country chips

A country is shown with `CountryChip` from `src/components/ds/Chip.tsx`: a grey outlined chip with a 1px border, 4px radius, and the two-letter code as plain text. It is never a status colour and never a flag.

```tsx
<CountryChip code={alert.country} name={alert.countryName} />
```

`toCountryCode()` in `ds/country.ts` turns stored values (`UK`, `UAE`, `Japan`, `EU`) into one code. A missing country prints the em dash. A native `<option>` cannot hold a chip, so use the country name as text there.

---

## Page title (D-21)

Every page has exactly one `h1`.

On views listed in `PAGE_HEADER_VIEWS` (`src/components/page-header-views.ts`), the `PageHeader` inside the view owns the `h1` and `TopBar` hides its own title through `titleVisible`. Today that set holds `brc-firc`. On every other view the top bar title is the `h1`, and a section title inside the view is an `h2`.

When you move a view onto `PageHeader`:

1. Add its `ViewType` to `PAGE_HEADER_VIEWS`.
2. Check there is one `h1` on the rendered `App`. `src/App.page-header.test.tsx` shows how.

---

## Live BRC / FIRC screen

`BRCFIRCTracker` is now a container (about 95 lines). It keeps the Supabase queries, the 0-row-checked writes and the loading rules, and renders the ds `BRCFIRCView`. That is the model for converting a screen: the container owns data and writes, the view owns presentation, and the view imports no data module (`no-data-import.test.ts` enforces this).

Two owner decisions apply on this screen:

- **cr01-a:** a USD or EUR invoice dated on or after 1 Oct 2026 is due 9 months after its basis date. Only an INR invoice keeps 12 months. `src/lib/brc.ts` is not changed.
- **in05-a:** the second stat is labelled "Fully realised".

Deadlines use the local calendar day (`localToday()`), not the UTC day.

---

## Generated documents (D-22)

Documents built in `src/lib` (EU and customs documents, invoice documents, the LC template, RoDTEP and CBAM reports, the deal pack) are excluded from the design system. They keep their own colours in `documentColors` (exported from `src/theme/index.ts`), and their snapshots under `src/lib/__snapshots__` must not change. Do not move them onto `ds` tokens, and do not change `documentColors` values.

Token scans skip these files.

---

## The `?demo` preview

`?demo` renders `Preview`, which shows every component in every state with Meridian dummy data. `?demo=brc` renders the BRC / FIRC screen from the same data. Both are lazy chunks.

- The page is `noindex, nofollow` (a meta tag, plus an `X-Robots-Tag` header in `vercel.json`).
- It is not linked from the app or the landing page.
- It reads no database. `no-data-import.test.ts` keeps data modules out of `src/components/ds`.

If an `X-Frame-Options` or `frame-ancestors` policy is ever added to the site, `?demo` must stay frameable from its own origin, because the preview embeds a same-origin frame (the phone-width section). This is known limitation (f). `src/components/ds/vercel-config.test.ts` and the guardrail work in plan 02.1-11 enforce it.

---

## Guardrail

```bash
npm run check:tokens
```

The script scans every `.ts`, `.tsx` and `.css` file under `src` and counts, per file, raw hex values, emoji (including flag emoji), gradients, blur and backdrop filters, box-shadow literals, radius above 6px, and font sizes and weights that are off the scale. It compares each count with the committed baseline in `scripts/check-tokens.baseline.json`.

- It fails when a count goes up, or when a new file has any offence.
- The baseline only goes down. After a batch of screens lowers the counts, run `npm run check:tokens -- --update-baseline` to write the lower numbers. The command refuses to write a higher number.
- Run it before you commit UI work.

---

## Anti-patterns

Do not add any of these (D-01):

- Purple or indigo, gradients on buttons, text or backgrounds, glow, blur, glassmorphism.
- Emoji, flag emoji, sparkle icons.
- Icon-in-coloured-circle stat cards.
- A drop shadow on every card, or a lift on hover.
- Orange, or any "upgrade" colour. Upgrade is a normal teal button.
- A navy block anywhere, including the sidebar.
- Marketing copy inside the app (D-06: plain sentences that say what happened and what to do next).

And these as well:

- Raw hex values, raw `rgb()` values or off-scale font sizes in a component.
- Teal on anything that is not an action.
- Numbers in the UI face, or JetBrains Mono for anything but code.
- A second `h1` on a page, or an `h1` in `TopBar` on a `PAGE_HEADER_VIEWS` view.
- Showing `0` or an empty cell while data is loading.
- Removing a feature to make a screen simpler. The app is an exporter pipeline; restyle the screen, do not cut it.
