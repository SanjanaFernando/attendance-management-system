# ADR-009: shadcn/ui on Radix, design tokens and CSS-only motion

- Status: Accepted
- Date: 2027-01-01

## Context

The frontend was built with hand-written Tailwind components and no component library (architecture §5.1). As screens were added, styles diverged: two accents (slate and amber), the same filter form written out on four pages, plain "Loading…" text instead of skeletons, and `window.confirm` for destructive actions, which cannot be styled and differs per browser. The UI redesign (T30–T37) needs one visual language and accessible overlays (focus trap, Esc, focus return, ARIA) that are costly to get right by hand.

Constraints: the redesign must not change behaviour, API contracts or auth, must not slow the app down, and every dependency needs a justification (CLAUDE.md).

## Decision

- **shadcn/ui** (new-york style) as the component source. Its components are copied into `frontend/src/components/ui/` and owned by this repo, not imported from a package. They were added with the pinned CLI (`npx shadcn@4.24.1 add …`), which is not a dependency. `components.json` records the aliases.
- **Runtime dependencies added**, each for a specific need:
  - `radix-ui`: accessible primitives behind AlertDialog, Sheet (a Dialog), Label and Slot. Tree-shaken, so only the primitives that are used ship. Components that ended up unused (dropdown-menu, dialog, tabs, tooltip, separator) were deleted; `npx shadcn@4.24.1 add <name>` brings one back when a screen needs it.
  - `class-variance-authority`, `clsx`, `tailwind-merge`: component variants and class merging (`cn()` in `lib/utils.ts`).
  - `lucide-react`: one icon set, imported per icon.
  - `sonner`: brief success toasts. Errors stay inline next to the action that failed.
- **Dev dependency** `tw-animate-css`: CSS keyframes for Radix `data-state` enter/exit animations. Build-time only, like `tailwindcss`.
- **Design tokens** are CSS variables on `:root` in `globals.css`, with shadcn's names, mapped to Tailwind colours in `@theme inline`. Palette: navy `#172B4D` (brand), blue `#2563EB` (primary), teal `#0D9488` (secondary accent), slate neutrals, and success/warning/destructive. Teal, success and warning fail WCAG AA as small text on white, so they are used for fills, dots and icons, and text uses the darker `*-text` tokens.
- **No dark theme yet.** Tailwind's `dark:` variant is tied to a `.dark` class that nothing sets, so shadcn's `dark:` classes don't react to the OS setting.
- **Motion is CSS only**: transitions and `tw-animate-css`, 150–250 ms, transform and opacity only. A global `prefers-reduced-motion: reduce` rule shortens every animation and transition.

## Consequences

- One consistent set of primitives with keyboard and screen-reader support, including styled confirmation dialogs instead of `window.confirm`.
- **Measured cost** (first-load JS per route, gzipped, production build): signed-in pages went from 141–147 KB to 166–175 KB (about +26 KB; dashboard 146 → 172 KB), and `/login` from 138 to 152 KB. The remaining cost is mostly `tailwind-merge`, icons, Sonner and the new app components.
- A first version loaded the overlays with every page and cost about +70 KB. Two changes brought it down: the account menu became plain sidebar links (a DropdownMenu brought about 24 KB of positioning code to every page for two actions, so `dropdown-menu` was removed), and the overlays now load on demand with `React.lazy`: the mobile navigation sheet (preloaded on pointer or focus), the confirmation dialog (on the first `confirm()`), and the admin part of the dashboard.
- Component tests that stubbed `window.confirm` click the dialog's buttons instead. No jsdom polyfills were needed.
- The copied components are ours to maintain. Upgrades are re-running the CLI and reviewing its diff.
- The CLI once resolved the `utils` alias to an unrelated npm package named `cn`. It was removed and the imports point to `@/lib/utils`. Review the CLI's `package.json` changes every time it runs.

## Alternatives considered

- **Keep hand-written components**: no new dependencies, but accessible dialogs, menus and sheets would have to be rebuilt and tested by hand.
- **Framer Motion**: about 35–50 KB gzipped for effects that CSS and Radix `data-state` already cover.
- **Full shadcn set** (`Form` with react-hook-form, `Calendar`/`Popover` with react-day-picker, Radix `Select`, TanStack Table): rejected. The existing validation works and is tested, native date and month inputs are lighter and better on phones, a styled native `<select>` keeps the native mobile picker, and paging happens on the server.
