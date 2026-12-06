# ADR 0009 — Modern visual direction (replaces the Windows 95 look)

**Status:** Accepted — 2026-12-05
**Context:** The UI was built with a Windows 95 aesthetic (navy title bars with `_ □ X`, 3D bevel borders, MS Sans Serif 12px, no rounded corners). It was documented in the README "Branding & Design" section, not in an ADR. Before onboarding real consultants, the owner asked for a look that people want to use every day, coherent with the tool they already live in (HubSpot) without copying its brand.

## Decision

1. **Follow the same design principles as HubSpot's UI, not its brand.** Clarity first, clean white cards on a light neutral page, generous spacing, clear type hierarchy, one accent color, soft status colors, explicit states. No HubSpot logo, no HubSpot orange (`#FF7A59`) or other proprietary colors, no copied components.
2. **Tokens** live in `src/app/globals.css` (CSS variables exposed to Tailwind v4 via `@theme inline`), with light and dark values:
   - Page `#F6F7F9`, cards `#FFFFFF`, border `#E4E7EC` / strong `#D0D5DD`.
   - Text `#1D2433`, muted `#5B6474` (≥ 4.5:1 on white).
   - Accent indigo `#4558D6` (one accent only), soft accent `#EEF0FB`.
   - Status pairs (text on soft background): success, warning, danger.
   - The Windows 95 aliases (`border-light/dark/darker`, `text-disabled`) were kept during the rollout and removed in step 6.
3. **Type:** Inter (UI) and JetBrains Mono (IDs only) via `next/font`, base 14px. Scale: 24 page title, 16–15 card title, 14 body, 13 secondary, 12 labels.
4. **Shape:** cards `rounded-xl` (12px), buttons and inputs `rounded-lg` (8px), 1px borders, almost no shadow, spacing on a 4px grid.
5. **Components:** keep Tailwind; build a small set of our own components in `src/components/ui/` (Button with variants, Panel/card, badges, table, etc.) following shadcn/ui patterns, **without** adding shadcn/Radix now. Icons: `lucide-react` when needed. Revisit adding Radix primitives only when we need complex accessible widgets (menus, dialogs, comboboxes).
6. **Rollout in small PRs, one area each:** (1) foundation, (2) app shell, (3) Clients + HubSpot portals, (4) Workspace + Initiative, (5) task chat, (6) usage, dark mode, accessibility. Existing flows must keep working (permission-update notice, Reconnect button, "conectado por", write approval with dry-run and target portal).

## Consequences

- PR 1 changes global tokens, so every screen changes at once; old 3D bevel classes were flattened mechanically to `border border-border`. Some screens will look "in between" until their own PR.
- Dark mode is kept and re-tuned with the same token names. All text/background pairs used by badges, alerts and buttons pass WCAG AA (≥ 4.5:1) in light and dark.
- Motion respects `prefers-reduced-motion`.
- The README "Branding & Design" section now points here instead of describing Windows 95.

## Alternatives considered

- **Install shadcn/ui now.** Rejected for now: adds Radix dependencies and many generated files to maintain, with no immediate need; our screens are mostly cards, tables, buttons and forms.
- **Use HubSpot's own UI kit / colors.** Rejected: brand and proprietary design; we want coherence of principles, not imitation.
