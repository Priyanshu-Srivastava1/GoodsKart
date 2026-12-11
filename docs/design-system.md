# GoodsKart design system

Visual language taken from the reference screens (dark navy sidebar, white rounded cards, tinted icon tiles, pill badges, eyebrow + large bold headings) and re-coloured to the GoodsKart palette: white surfaces, navy text, **blue** primary actions, **green** success. The references' lime green and brand are not used.

Source of truth: `apps/mobile/src/theme/tokens.ts` (mobile) and the `@theme` block in `apps/admin/src/app/globals.css` (admin). Keep them in sync.

## Colour

| Token | Hex | Use |
| --- | --- | --- |
| primary | `#1E5EFF` | Primary buttons, active nav, links, focus rings |
| primary-pressed | `#1648CC` | Pressed / hover |
| primary-soft | `#EAF0FF` | Selected chips, icon tiles, info banners |
| navy | `#0B1B3F` | Body text, dark hero cards, admin sidebar |
| navy-soft | `#14264F` | Inputs on dark cards |
| text-muted | `#5B6B8C` | Secondary text |
| text-subtle | `#8B97B0` | Placeholders, captions |
| background / canvas | `#F5F7FB` | App background |
| surface | `#FFFFFF` | Cards, inputs |
| border / line | `#E5E9F2` | Card and input borders |
| success | `#16A34A` on `#E7F7EE` | Delivered, verified, online |
| warning | `#D97706` on `#FFF4DE` | Requested, under review |
| danger | `#DC2626` on `#FDECEC` | Errors, cancelled, sign out |
| violet | `#6D5BF5` on `#EFECFF` | In transit |
| info | `#0EA5E9` on `#E5F5FD` | System notices |

Status mapping: Requested = amber, Driver assigned = blue, In transit = violet, Delivered = green, Cancelled = red. KYC: Under review = amber, Verified = green, Rejected = red.

## Type (Inter)

| Style | Size / line | Weight |
| --- | --- | --- |
| display | 32 / 38, -0.8 tracking | 800 |
| h1 | 26 / 32 | 700 |
| h2 | 20 / 26 | 700 |
| h3 | 17 / 22 | 600 |
| body | 15 / 22 | 400 (600 strong) |
| small | 13 / 18 | 400 (600 strong) |
| caption | 12 / 16 | 500 |
| eyebrow | 12 / 16, uppercase, +1 tracking | 600, primary colour |
| stat | 26 / 30 | 700, tabular |

Heading rhythm everywhere: **eyebrow** (blue, uppercase) → **title** → **muted subtitle**.

## Space, radius, elevation

- Spacing: 4-pt scale `2 4 8 12 16 20 24 32 48`. Screen padding 20, card padding 16–20, gaps 12–16.
- Radius: 8 (small), 12 (icon tiles, inputs on web), 16 (buttons, inputs), 20 (cards), 28 (hero, tab bar), pill (badges, chips).
- Shadow: one soft navy card shadow; blue glow only on primary CTAs and the active nav item.

## Components

Mobile (`apps/mobile/src/components/ui`): AppText, Button (primary / secondary / ghost / dark / danger, loading), Card (default / dark / primary / highlight), IconTile, Badge, Avatar, StatCard, TextField (+91 prefix, icons, errors), OtpInput (SMS autofill), ChipGroup, SelectField (searchable sheet), Checkbox, StepIndicator, Banner, ListRow, Screen (safe area, scroll, pull-to-refresh, pinned footer CTA), PageTitle, SectionHeader, BackButton, Skeleton / CardSkeleton, EmptyState, ErrorState, Logo. Domain: BookingCard, RouteLine, NotificationItem, TabBar (floating bottom nav).

Admin (`apps/admin/src/components`): Button, Card / CardHeader, Badge, StatCard, DataTable (loading skeleton rows, empty, error, responsive column hiding), Pagination, SearchInput, Field, FilterSelect, PageHeader, Avatar, Skeleton / EmptyState / ErrorState; layout: Sidebar (+ mobile drawer), Topbar, Logo.

## Patterns

- Every data view has three states: skeleton while loading, a friendly empty state with a next step, and an error state with retry.
- Primary action sits in a pinned footer on mobile forms, full width, 56 px tall.
- India specifics: ₹ with Indian digit grouping (₹1,08,416; compact ₹7.9 L / Cr), +91 phone formatting, GSTIN / vehicle / DL validation, all 28 states + 8 UTs in pickers.
- Accessibility: 44 px+ touch targets, labelled inputs, `accessibilityRole` on tabs, radios, checkboxes; colour is never the only status signal (badges carry text).
