# ComplianceOS UI Patterns

How to build screens in this codebase now that the design system (Release B-2) is live. Styling is inline React `CSSProperties` plus the class names in `src/components/ds/ds.css`. There is no CSS framework and no Tailwind.

Decision numbers (D-01 to D-23) refer to `.planning/phases/02-b-design-system/02-CONTEXT.md`. The look itself is specified in `.planning/phases/02.1-b-2-design-system-goes-live/02.1-UI-SPEC.md`. D-24 onward (Release B-3.1) are in `.planning/phases/02.2-b-3-screen-batches-on-the-design-system/02.2-CONTEXT.md`.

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

Hover and pressed colours are a background-image layer in `ds.css`, so they win over the inline fill without an important flag and the hover shows. A caller's `className` is merged after `ds-btn`, so a button can carry `tap-44` and still get the ds styling.

### Badges

Badges are for status only, using the four status tones. No decorative pills (D-05).

Which tone a status value gets is decided in one place, `statusTone()` in `src/components/ds/status-tone.ts`. A value that is not listed is neutral, never a status colour. The rule: green only when money is received or the obligation is discharged, amber when the exporter must act, red for a default or a rejection, and waiting states stay neutral (a sanctioned refund is not shown green as if it had been received). Release B-3.1 added these:

| Screen | Status value | Tone |
|---|---|---|
| IGST refund | `filed`, `under_processing`, `sanctioned` | neutral |
| IGST refund | `credited` | success |
| IGST refund | `deficiency_memo` | warning |
| Advance Authorisation | `active`, `surrendered` | neutral |
| Advance Authorisation | `fulfilled` | success |
| Advance Authorisation | `expired` | danger (already listed) |
| EPCG | `active`, `extended` | neutral |
| EPCG | `fulfilled` | success |
| EPCG | `defaulted` | danger |
| RoDTEP claim | `unclaimed` | warning |
| RoDTEP claim | `filed` | neutral |
| RoDTEP claim | `credited` | success |
| Any of the above | `rejected` | danger |

Release B-3.2 added a second function beside `statusTone()`, `invoiceStatusTone(status)`, for the three invoice statuses only:

| Screen | Status value | Tone |
|---|---|---|
| Invoices | `draft` | warning (amber: the exporter still has to finish and issue it) |
| Invoices | `issued` | success (green) |
| Invoices | `cancelled` | neutral (grey: cancelling is a normal outcome, not a failure) |

It is a separate map because a generic `draft` stays neutral in `statusTone()`; recolouring it there would change every live screen that shows that word. Use `invoiceStatusTone` for an invoice's status and `statusTone` for everything else. A "Default" mark on a master record (the default bank account or signatory) is a neutral Badge, not a status colour.

Release B-3.4 added two more functions beside them, again separate maps because `statusTone('active')` is neutral and must stay so:

| Function | Value | Tone |
|---|---|---|
| `ftaStatusTone(status)` (trade agreements) | `Active` (trimmed, any case) | success |
| `ftaStatusTone(status)` | `Under Negotiation` | warning |
| `ftaStatusTone(status)` | anything else, empty or missing | neutral |
| `schemeStatusTone(status, replaced)` (export schemes) | `Active` | success |
| `schemeStatusTone(status, replaced)` | any other status of a replaced scheme | neutral |
| `schemeStatusTone(status, replaced)` | any other status of a live scheme | warning |

The Badge text for a scheme is the raw status string (tests pin `Replaced by RoDTEP` and `Check current rates`); an agreement status is sentence-cased with `statusLabel()` in `FTASchemes.helpers.ts`.

Add a new status value to `status-tone.ts`, not to the screen.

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

### Message slot instead of a browser alert

A screen that used `alert()` for an outcome keeps one `message: BannerMessage | null` state and renders it as a ds `Banner` directly under the page header (the Label checker is the model). The message is cleared at the start of each action (a new scan, a new file, removing the image) so an old error never sits next to a new result. A failure from a service shows a fixed sentence and logs the real error with `console.error`; never print the raw error text. There is no modal and no retry button unless the Banner can truly retry.

### An App-derived load status when a fetch effect returns early

When a screen's data comes from an App effect that returns early (no market selected, no product), the status never settles and would read `loading` forever. Derive the status the screen gets in a small pure helper (`riskStatusFor(selectedCount, status, hasProduct)` in `src/lib/risk-load.ts` reports `ready` in that case) so the empty state can show. The screen takes `riskStatus`, `onRetryLoad` and a count as optional props, defaulting to `ready`, so every existing caller is unchanged.

### Money (D-25)

`Money` and `formatMoney` print at most two decimals (`₹6.76`, never `₹6.757`); whole rupees print as before. Preset amounts are labelled with `formatMoneyCompact(v, 'INR', { maximumFractionDigits: 0 })` (`₹5 L`, `₹1 Cr`), never a template such as `₹${v / 100000}L`.

There is one compact formatter, `formatMoneyCompact(amount, currency, opts)` in `src/lib/money.ts`. It prints INR as lakh and crore (`₹1.03 L`, `₹2.4 Cr`, with a no-break space before the unit) and every other currency exactly as `formatMoney` does, with no conversion. A missing or non-finite amount prints the em dash. `opts` is number-format options. They apply only where the full amount is printed (INR below one lakh, and any other currency), so a screen that shows whole rupees passes `{ maximumFractionDigits: 0 }`. The lakh and crore branches always print up to two decimals and ignore `opts`. Do not write a second compact formatter in a screen, and do not build a rupee amount from a template string.

### Today

`localToday()` in `src/lib/date.ts` returns the local calendar day as `yyyy-mm-dd`. Use it for "today" on every screen. `new Date().toISOString().slice(0, 10)` is the UTC day, which reads one day behind between 00:00 and 05:30 IST, and the screen contract test rejects it.

Test the boundary the way `FTASchemes.test.tsx` does: set `process.env.TZ = 'Asia/Kolkata'` in `beforeAll` (restore it in `afterAll`), use `vi.useFakeTimers({ toFake: ['Date'] })` so promises and `waitFor` still run, and set the system time to 19:00 UTC the day before. When the swap moves a rate window or a note window (a RoDTEP row, an EU GSP note), it is money logic: write the tests first, then revert each `localToday()` swap in turn and see its own test fail (CLAUDE.md rule 7), and record the four runs.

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

## Page titles (D-27)

Every page has exactly one `h1` (D-21).

All screen titles are written once, in `PAGE_TITLES` (`src/components/page-titles.ts`). It is keyed by `ViewType` and is exhaustive, so adding a view without a title is a compile error. The `TopBar` reads it for every view, and a screen that renders the ds `PageHeader` passes `PAGE_TITLES[view]` as its title. Never type a title as a literal in a screen.

On views listed in `PAGE_HEADER_VIEWS` (`src/components/page-header-views.ts`), the `PageHeader` inside the view owns the `h1` and `TopBar` hides its own title through `titleVisible`. Today that set holds `brc-firc`, `contract-review`, `doc-review`, `eu-compliance`, `fta`, `igst-tracker`, `invoices`, `label-validator`, `license-tracker`, `masters`, `risk`, `rodtep` and `shipments`. A header view that is not wrapped in `gate()` (Risk) must be named in `pageOwnsTitle` in `App.tsx` (`PAGE_HEADER_VIEWS.has(currentView) && (isPaid || currentView === 'risk')`), otherwise a free plan with the paywall on shows the top bar title and the page title together. `src/App.free-plan-header.test.tsx` holds that. On every other view the top bar title is the `h1`, and a section title inside the view is an `h2`.

When you move a view onto `PageHeader`:

1. Add its `ViewType` to `PAGE_HEADER_VIEWS` in the same commit that adds the `PageHeader` to the view. Done in two commits, the page has no `h1` or two of them in between.
2. Check there is one `h1` on the rendered `App`. `src/App.page-header.test.tsx` shows how.
3. Add the view to `VIEW_FILES` in `src/test/screens-ds-contract.test.ts` (see "Guardrail").

---

## Forms

`FormPanel` (`src/components/ds/FormPanel.tsx`) is the one vehicle for an Add or Edit form. On desktop it is a bordered panel with a focused `h2` above the list. At 640px and under, the same fields and footer sit inside the ds `Dialog` as a full-height sheet. The caller owns the form values and what a save does; `FormPanel` owns the layout, the focus, the footer and the half-typed-date guard. It imports no database client. Mount it with a new `key` each time it opens, so every field starts from the values it was opened with.

| Prop | Meaning |
|---|---|
| `title` | The panel heading (and the sheet title) |
| `dateKeys` | The date fields of the form, in form order. On Save the first unparsed one takes focus |
| `saveState` | `idle`, `saving`, `saved` or `failed`. While `saving` the fields are disabled |
| `saveLabel` | The primary button's name. Default `Save record`; say what it saves, for example `Save claim` |
| `saveDisabled` | Holds Save back (the primary gets `disabled`) until the form's required fields are set. Validation stays the caller's. Show a hint line saying why, as Shipments does (`Shipment name, product, destination and date are needed to save.`) |
| `onSave`, `onDiscard` | The caller's save, and the close. `Discard changes` closes the form and keeps what was typed (and any saved draft) |
| `children` | A function that receives `{ id, phone, saving, dateValidity, dateError }` and returns the fields as grid items |

Dates: give each `DateInput` `onValidityChange={dateValidity('key')}` and `error={dateError('key')}`. A `DateInput` only hands over an ISO date or an empty string, so a half-typed or impossible date would be dropped silently on save. `FormPanel` refuses to save while any date field holds unparsed text, shows `Enter a date as dd/mm/yyyy.` under every such field, and moves focus to the first one in `dateKeys` order. Nothing is written.

WR-01: the fields sit under a `Dialog` on a phone and under a section otherwise, so crossing 641px remounts every date field. The panel tags what it knows about unparsed text with the layout it was recorded under, so after a crossing a field that is now fine does not keep Save locked. The screen does not handle this and should not copy the date state out of the panel.

### The date guard on its own (`useDateGuard`)

The half-typed-date guard lives in `src/components/ds/useDateGuard.ts`, and `FormPanel` calls it. A form that is not a `FormPanel` calls it directly:

```ts
const { dateValidity, dateError, guard } = useDateGuard({ dateKeys, idOf })
```

`dateKeys` lists the date fields in form order, and `idOf(key)` gives the DOM id that takes focus when the guard refuses. Give each `DateInput` `onValidityChange={dateValidity('key')}` and `error={dateError('key')}`, as in `FormPanel`. Wrap every action that writes or prints from the form in `guard(() => ...)`: save, preview and issue alike. If one of those skips the guard, a half-typed date is dropped without a word. Pass `layout` only when the date fields remount at a layout change (`FormPanel` passes its phone flag); the invoice editor's fields are the same elements at every width, so it passes none.

### In-page editors

The invoice editor is a bordered section on the page with a focused `h2`, not a `FormPanel`. `FormPanel`'s panel turns into a fixed sheet at 640px, and the invoice form is too long and has too many field groups to work as a sheet. So when a form has several field groups, a line list, or a footer with more than one real action, build it as an in-page editor:

- One `section` with `aria-labelledby` its `h2`, a 1px `divider` border, `ds.radius.base`, surface background. The `h2` has `tabIndex={-1}` and takes focus when the editor opens.
- Field groups under `h3` titles in sentence case, built from `TextField`, `SelectField`, `TextAreaField` and `DateInput`.
- A header action `Back to list` (ghost) instead of a Discard button in the footer. One primary button in the footer; the other actions are secondary.
- Dates on `DateInput` behind `useDateGuard`, as above. `guard` wraps every footer action.
- Notes are `Banner`s (`info` for a standing note, `warn` for a changed value), never a hand-coloured panel.
- Asking before an irreversible action (Issue) uses `ConfirmDialog`, and nothing is saved before the user confirms.

### Returning focus (`useFocusReturn`)

`useFocusReturn(open, fallbackRef)` lives in `src/hooks/useFocusReturn.ts` and is shared by the AA and EPCG screen, Masters and the invoice editor. It remembers which control opened a form (`remember(trigger)`; `remember(null)` takes whatever has focus) and gives focus back to it when the form closes, or to the first button inside `fallbackRef` (the header Add button) when that control is gone. `remember` and `forget` are new functions on every render, so keep them out of dependency arrays.

---

## Expandable rows

`DataTable` takes `expandedKey` and `renderExpanded`. One key is open at a time. In the table the open row's detail is a second row under it with one cell across every column; on a phone it sits inside the same list item as the card. The opener is a real button (the row's name) with `aria-expanded` and `aria-controls` naming the detail id, so Enter and Space work and focus stays on it. Shipments uses this for its list; the detail is a `section` with the id `shipment-detail-{id}`.

## Toggle rows and disclosures

- An answer row (the Label checker's rules) is a native `input type="checkbox"` inside a `label` holding the rule text, so a click on the text toggles it once. The expand control is a real button outside the label with `aria-expanded`, `aria-controls` naming the detail id, and `aria-label="Show details"`. Do not put a click handler on the row and a second one on the control, and never `stopPropagation`.
- A legend or "how is this calculated" panel is a real `button type="button"` with `aria-expanded` and `aria-controls` (`RiskScoreLegend`); a `div` with `role="button"` is not used.
- A tooltip (`JargonTip`) opens on hover, focus and tap, and closes on mouse leave, blur and Escape; while open the trigger has `aria-describedby` naming the tooltip id.
- A choice among a few options (the Label checker's destination country) is a `fieldset` with a legend holding `button`s with `aria-pressed`, built like `OptionCard`: the selected one has a 2px border and a Check, with 1px less padding so the box does not move. A box shadow ring is not used (the token scanner counts it).

## Counts and nouns

`plural(n, one, many?)` in `src/lib/plural.ts` returns the count with the noun: `1 suggestion`, `3 suggestions`. Use it instead of an optional-plural form such as `bill(s)`.

## Keeping legacy panels while the chrome moves (D-26)

Shipments is split so its page, list and form are on the design system while its in-card panels (landed cost, HS mismatch, gate, deal pack, ICEGATE, TReDS) keep their old styling until Phase 4. Phase 4 moved them: the panels now live in the stages of the shipment page (see "Shipment page (Phase 4)" below) and the old opened-row detail is gone. `ShipmentsPage.tsx`, `ShipmentsList.tsx` and `ShipmentForm.tsx` are zero-token files held by the screen contract; `Shipments.tsx` keeps the panels and a baseline entry that only goes down. Move chrome into new files and let the old file shrink; do not restyle a panel on the way.

## Actions and messages (useRun)

`useRun(label)` in `src/hooks/useRun.ts` is the one wrapper for a screen's actions (a save, a delete, a print, a link). It returns `{ busy, message, setMessage, run }`.

```ts
const { busy, message, setMessage, run } = useRun('Invoices')
await run(() => deleteInvoiceDraft(id), 'Deleted')
```

- **One run at a time.** `run(fn, okText?)` returns `'ok'`, `'failed'` or `'skipped'`. A run that starts while another is in flight is skipped and touches nothing, so a double click cannot write two rows. The guard is a ref, so two clicks in the same tick are both seen. A caller that closes a dialog after the run closes it unless the result was `'skipped'`.
- **`okText`** is the success message (`Banner` kind `ok`). Leave it out when the screen shows the result itself.
- **The message is for actions only.** A failure to load the list is the screen's own `loadError` state, shown as a `Banner` with `Retry loading` in place of the list, with a loading state (`StateLoading`) before it. Do not put a load failure in the `useRun` message, and do not show the empty-state sentence under a load error.
- **Raw error text.** A failed run shows the error's own text in an `error` message and also calls `console.error('[label] action failed', error)`. Nothing is sanitised. Hiding the text would also hide useful validation messages, so whether to rewrite it is the owner's decision (it is on the backlog as an owner item). Do not add a private rewrite in a screen.
- Disable the row actions while `busy` is true. Mark write controls with `write` so a read-only scope greys them.

---

## Confirmations

Never use the browser's own dialogs (`confirm`, `prompt`, `alert`). The screen contract test fails on them.

- `ConfirmDialog` (`src/components/ds/Dialog.tsx`) asks before an action. It is destructive by default. Pass `confirmVariant="primary"` when the action is not a delete or a loss. A string `body` keeps its line breaks, so a multi-line message is one string with newlines; any other node (a list, for example) is rendered in a block. Pass `pending` while the action runs: Confirm shows loading, and Keep and Escape do nothing. Name both buttons for what they do (`Delete claim` and `Keep claim`), not `OK` and `Cancel`.
- `PromptDialog` asks for a typed reason (a cancel reason, for example). Confirm stays disabled until the trimmed text is not empty, and the text is handed back exactly as typed. The field is empty each time the dialog opens. It takes the same `confirmVariant` and `pending`.
- `useConfirm()` (`src/components/ds/use-confirm.tsx`) is for a flow that asks mid-way and then goes on. `confirm(options)` returns a promise that resolves `true` only from the confirm button. Keep, Escape, a second request while one is open, and unmount all resolve `false`, so a write that waits on it can never run on anything but a yes. Render the returned `dialog` once in the screen. Destructure `confirm` under another name (`const { confirm: askUser, dialog } = useConfirm()`), because the screen contract's native-dialog rule reads any bare `confirm(` call as the browser's.

---

## Progress

`ProgressBar` (`src/components/ds/ProgressBar.tsx`) shows one labelled share of an obligation, for example how much of an export obligation is met. The caller works out the percent; the bar clamps it to 0..100 and shows whole percents (99.6 shows as 99, so a bar is full only when the obligation is).

- Tones: grey below 100%, the success colour at 100%. Teal is for actions, so it is never used on the bar.
- Loading: with no value yet (`null` or `undefined`) it shows the en dash and an empty track and sets `aria-busy`. It never shows `0%` for data that has not loaded.
- `valueText` sets the spoken value when "45%" is not enough.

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

## Navigation (Phase 3)

- URLs are written only in `src/lib/routes.ts`. A screen is reached by its address; the address decides the screen.
- The sidebar is one list in `src/components/nav-config.ts`. A reorder is an edit to that file.
- A screen's plan rule is one entry in `src/lib/feature-access.ts`. A locked screen is shown in the sidebar with a lock and at its own URL as a locked card with Upgrade plan, never hidden. The map is presentation only; the edge functions do not read it.
- The Router lives inside the default export of `App.tsx`. Tests set the address with `history.pushState` and the shared setup resets it.
- A new view needs a path, a nav slot, an icon, a title and a plan rule. The typed records and the contract test refuse it otherwise.

---

## Shipment page (Phase 4)

- One page per shipment at `/shipments/<id>`; a list row opens it. Stages (Order, Checks, Documents, Customs, Realisation) are stacked and collapsible: the current stage is open, the others closed, and bodies stay mounted so a closed panel keeps its state.
- Every tool is a `ToolPanel` in its stage. A full screen joins a stage through `EmbeddedScope` (`ds/embedded.tsx`): no page frame, `PageHeader` draws nothing, `PageShell` is a plain container and headings sit two levels down (`ScreenHeading`). A plan-locked tool shows its locked card in place, never hidden.
- Records attach to a shipment by `shipment_id` only. A link must prove it changed exactly one unlinked row, otherwise it says so in one fixed sentence.
- Every figure is tri-state through `Figure`: an en dash while loading, one fixed failure sentence, or "No data yet". A missing figure is never drawn as a zero.
- Money and deadlines come only from the canonical functions (`brc.ts`, `brc-view-model.ts`, `rodtep-claims.ts`, `invoice-documents.ts`, `igst-figures.ts`) and through `formatMoney`; never convert or sum across currencies, and never call `toLocaleString` in a shipment file.
- One primary button per page: the current stage's next action. The same actions are secondary on other stages.
- Body text on the page is 16px at every width, set once by the `.ds-shipment-page` rule on the page root (Q12). Do not set a body size inside the page.
- Release D-1 (04-11) added the `B-4 zero guard`: every non-test file in `src/components/shipment`, `src/lib/igst-figures.ts` and `ds/embedded.tsx` must have no count in any category and no baseline entry, and the shipment files are listed under `shipments` in the screens contract test.

---

## Exporter home (Phase 5)

- Section order: Money waiting, first run, Needs you today, Shipments by stage, Compliance context last. The page owns its one h1, "Home".
- Figures come only from the canonical functions and are drawn through `Figure`: one cell per currency, never converted or summed.
- The Needs you today order (tier, days left, rupee tie-break, input order) lives only in `home/needs-today.ts`.
- An export in the unsettled realisation window with no AD-confirmed date is one undated row, never "Overdue".
- The licence validity and obligation rule lives in `src/lib/licences.ts`.
- The first run card is shown on every plan.
- The `E zero guard`: every non-test file in `src/components/home` and `src/lib/licences.ts` has no token count and no baseline entry.

---

## Guardrail

```bash
npm run check:tokens
```

The script scans every `.ts`, `.tsx` and `.css` file under `src` and counts, per file, raw hex values, emoji (including flag emoji), gradients, blur and backdrop filters, box-shadow literals, radius above 6px, and font sizes and weights that are off the scale. It compares each count with the committed baseline in `scripts/check-tokens.baseline.json`.

- It fails when a count goes up, or when a new file has any offence.
- The baseline only goes down. After a batch of screens lowers the counts, run `npm run check:tokens -- --update-baseline` to write the lower numbers. The command refuses to write a higher number.
- Run it before you commit UI work.
- The files retrofitted in Release B-3.1 are held at zero by the `B-3.1 zero guard` in `src/check-tokens.test.ts`: `IGSTTracker`, `LicenseTracker`, `RoDTEPCalculator`, `ShipmentPicker`, `ErrorBoundary`, `page-titles.ts`, `ds/FormPanel`, `ds/ProgressBar` and `ds/use-confirm` must have no count in any category and no baseline entry. Edit one of them and the test names the one that broke.
- Release B-3.2 added the `B-3.2 zero guard` in the same file: `Invoices.tsx`, `Masters.tsx`, `src/hooks/useRun.ts`, `src/hooks/useFocusReturn.ts`, `ds/useDateGuard.ts` and `ds/status-tone.ts` must have no count in any category and no baseline entry. The B-2 and B-3.1 guards are unchanged.
- Phase 3 added `src/test/navigation-contract.test.ts`: the five lists (URLs, titles, icons, navigation list, plan map) must hold the same 19 views, the five NAV-06 features stay open to every plan, and App.tsx keeps no view-state hook or per-screen paywall helper.
- Release B-3.3 added the `B-3.3 zero guard`: `ShipmentsPage.tsx`, `ShipmentsList.tsx`, `ShipmentForm.tsx` and `src/lib/plural.ts` must have no count in any category and no baseline entry. The earlier guards are unchanged.

- Release B-3.4 added the `B-3.4 zero guard`: `RiskAnalysis.tsx`, `RiskEmissionsPanel.tsx`, `FTASchemes.tsx`, `FTAScheduleTables.tsx`, `FTASavingsPanel.tsx`, `FTASchemes.helpers.ts`, `LabelValidator.tsx`, `LabelRuleRow.tsx`, `LabelValidator.helpers.ts`, `src/lib/risk-load.ts`, `GateStamp.tsx`, `JargonTip.tsx`, `RiskGauge.tsx` and `RiskScoreLegend.tsx` must have no count in any category and no baseline entry. The earlier guards are unchanged.

- Release B-3.5 (02.6) added the `B-3.5 zero guard`: the EU Compliance files (`EUCompliance.tsx`, `.helpers.ts`, `EUDocumentDrafting.tsx`, `EUGspParts.tsx`, `EUGspSection.tsx`, `EURexSection.tsx`, `EUSection.tsx`, `EUSupplyChain.tsx`, `EUDRSection.tsx`, `CSDDDSection.tsx`, `ForcedLabourSection.tsx`), `CBAMReadiness.tsx` and `.helpers.ts`, `ContractReview.tsx`, `.helpers.ts`, `ContractReviewResult.tsx`, `ReviewVerdict.tsx`, `DocumentReview.tsx` and `.helpers.ts`, and `src/lib/number.ts` must have no count in any category and no baseline entry. The earlier guards are unchanged.
- Release D-1 (Phase 4) added the `B-4 zero guard` for the shipment page files, `src/lib/igst-figures.ts` and `ds/embedded.tsx`. The earlier guards are unchanged.

### Review screens (B-3.5)

- Verdict and severity colours come from `reviewVerdictTone`, `reviewSeverityTone` and `reviewRatingTone` in `ds/status-tone.ts`; every colour carries its word. A medium red flag is information, so neutral.
- A review verdict is a bordered `section` with Badges (the shared `ReviewVerdict`), never a `Banner`, so it is not an alert. Review and request failures use the message slot: one fixed sentence in a `Banner` plus `console.error` with the real error.
- `Banner` takes a string only; a note with emphasis stays a ds-token paragraph.
- One primary per region means one per section with `aria-labelledby`.
- Contract prose and clause text use the UI face with `pre-wrap`, never the numbers face. Kilogram text comes from `formatKg` in `src/lib/number.ts` (kg is not money).
- A `ProgressBar` takes an already-rounded percent and prints the only NN%; a count beside it is written n/total.
- A date printed on a generated legal document is read with `localToday()` and gets IST boundary tests and a mutation check. Run the mutation check on the unchanged screen before the restyle.
- A radio group is a `fieldset` with a `legend`. Result sections on the legacy Tabs mount every panel, so tests use `toBeVisible` after the click.
- A new file must be zero-token from its first commit (`check-tokens.cjs` rejects any offence in a file outside the baseline), so a screen split and its restyle land together; only pure functions move first into a `.helpers.ts` file.

### Masters: one column list for the table and the cards

A ledger with a phone layout is built from one column list. `Masters.tsx` keeps one `ColumnDef` list per tab and a `cells` record per item, and builds both the `DataTable` columns and the phone `CardSpec` from them. Do not write the table and its cards as two separate pieces of markup: they drift, and a column added to one is missing from the other.

### Screen contract

`src/test/screens-ds-contract.test.ts` holds every screen in `PAGE_HEADER_VIEWS` to the same rules: built from `PageShell` and `PageHeader`, title from `PAGE_TITLES`, and none of the offences in its rule list (a native browser dialog, locale date or number formatting, a native date input, a UTC-day "today", a monospace font, an inline `svg`, `rgb()` or a named white or black, the old four-card stats class, a page wrapper of 600px or more, a hand-built rupee template, a literal `h1`, and a private `Banner` component: a screen takes `Banner` from the ds and does not define its own).

When you add a screen to the design system, add one `VIEW_FILES` entry in that file, listing the source files of the screen (relative to `src/components`). The contract then applies to it with no other edit, and a failure names the view.

### ESLint ratchet

```bash
node scripts/eslint-ratchet.mjs <base-commit>
```

For every `src` `.ts` and `.tsx` file added or modified since `<base-commit>`, it counts the ESLint problems (errors plus warnings) now and at the base. A file with more problems now than at the base is reported as `ABOVE BASE` and the command exits 1. Exit 2 means no changed file was found or the base is not a commit. It writes nothing. Run it with the commit a release started from before you close the release.

Keep pure helpers (a tone function, an icon map, a status label) in a `.helpers.ts` file next to the screen, not in the component file: `react-refresh/only-export-components` counts a component file that also exports functions as a problem (`LabelValidator.helpers.ts`, `FTASchemes.helpers.ts`).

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
