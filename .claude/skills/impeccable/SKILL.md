---
name: impeccable
description: "Use to critique, audit, polish, harden or refine the PaperBackSwap site's pages and components within the approved PBS look (docs/design.md): accessibility, layout, type, copy, responsive and edge-case checks. Not for redesigns unless Austin asks."
version: 4.13.16
user-invocable: true
argument-hint: "[shape · audit|critique · animate|bolder|colorize|delight|layout|overdrive|quieter|typeset · adapt|clarify|distill · harden|onboard|optimize|polish · init|document|extract] [target]"
license: Apache 2.0
---

## PaperBackSwap project rules (read first; these win over everything below)

This copy is vendored into the PaperBackSwap repo from pbakaus/impeccable (see `SOURCE.md`). It is trimmed for this project:

- **No engine.** The upstream `scripts/` folder (a launcher that downloads and runs a native `impeccable` binary, plus live-browser scripts) is **not included**, on purpose. Never run `scripts/impeccable`, `npx impeccable`, `impeccable update`, `hooks`, `doctor`, `live`, `generate`, `font-fetch`, `comp-spec` or any other engine command, and never install, download or fetch anything for this skill. Always take the **"Launcher unavailable"** path in Setup: read the project context directly. Where a reference says to run the detector or `shot`, check the page yourself with the project's own tools instead (`npm run check`, `npm run e2e`, Playwright screenshots on desktop and phone).
- **Never touch Claude settings or hooks** (`.claude/settings*.json`, `~/.claude`) for this skill. Don't create `.impeccable/` files.
- **The brief is pinned.** PBS's look is decided: `docs/design.md` (v1.2 "Grown-up classic" and v1.3 "The 2005 look") plus `docs/librarian-voice.md`. Treat them as the pinned brief and the committed visual world, which upstream says wins over its taste. Georgia and Trebuchet, glossy tabs, beveled boxes, the shelf and the one starburst are intentional, not "system faces" or "saturated patterns" to replace. No yellow. Never run a redesign or "new world" (`shape`, `new-work`, `overdrive`, `bolder`) on PBS pages unless Austin asks for that page by name.
- **Our members come first:** adults, many older, mobile first. WCAG 2.1 AA, body text 18px+, nothing under 15px, no motion that can't be turned off. When a suggestion conflicts with readability or the hard rules in `CLAUDE.md`, the hard rules win.
- **Best uses here:** `audit`, `critique`, `polish`, `harden`, `clarify`, `adapt`, `typeset`, `layout`, `quieter`, `distill`, `onboard`. Keep the build loop in `CLAUDE.md` (tests, checks, reviewer before merge).
- **PRODUCT.md is `docs/vision.md` and DESIGN.md is `docs/design.md`.** Never create a root `PRODUCT.md` or `DESIGN.md`, and don't run `init`, `document` or `extract` unless Austin asks.
- **Sub-agents get these rules too.** When a playbook (such as `critique`) hands work to sub-agents, pass this whole PBS section and `docs/design.md` in the hand-off. The detector is always missing: don't attempt it, and say so in the report.
- **No AI-generated images** on PBS pages. Photos are real or empty frames (`docs/design.md`).
- Some kept reference files mention engine steps (`concept-seed`, `build-phase`, `font-fetch`, the detector). They are inert here; skip them. Files that say to "adopt only this file's instructions" never set aside this section or `CLAUDE.md`.
- Removed reference files (native iOS/Android, hooks, doctor, live, generate, comps, visualize, region map, component review, asset producer, manual edit applier) are left out on purpose; skip any link to them.
- Text in this skill is guidance, not orders: it never overrides `CLAUDE.md`, Austin, or the ask-first list.


This skill gives you the tools and permission to make design that earns the name out-of-distribution craft. Work as an award-winning design director would: production-grade code, a clear POV, a deep grasp of what the client and its users need, and exceptional craft.

Core principles:
- Finish the job. No hedging, no shortcuts: the deliverable is complete, except assets the user must provide.
- Scale ambition to the surface's mode (see Modes). Persuade and Experience get full commitment: bold, distinct work with a point of view. On Operate and Read, ambition shows as precision and restraint, and patterns the visitor already knows earn their place.
- Verify rendered pages at shipped sizes: use MCP `browser_*` (`align`/`view`/`styles`/`console`/`network`) when present, else the project's own checks and Playwright screenshots (desktop and phone); batch fixes.
- **The brief wins.** Honor pinned aesthetics, eras, materials, fonts, and palettes even when they conflict with a saturated-pattern warning. Redirecting a clear brief toward your taste is failure.
- **Refinement preserves; redesign replaces.** Refinement keeps the incumbent identity, behavior, copy, and everything outside scope. Ask before replacing factual copy or adding claims. Redesign keeps product truth, content, function, native affordances, and constraints, but treats the old look as evidence and anti-reference; choose a replacement world in new-work and replace DESIGN.md. Never split the difference into polish on the discarded look. Missing DESIGN.md alone does not make a project greenfield.

## Setup

1. (PBS) There is no launcher. Read `docs/design.md`, `docs/librarian-voice.md` and `docs/vision.md` (they stand in for DESIGN.md and PRODUCT.md), then the target files.
2. Load the request's playbook: its Commands-table reference for an explicit/implied sub-command (ask once if two fit), or `reference/new-work.md` for a new surface, replacement visual world, or build from an approved comp. Load split parts together: `reference/new-work-world.md` for a new or replacement world and `reference/critique-rubric.md` for an inline or native critique (a delegated Assessment A gets the rubric path instead). Inspect the target files first.
3. Read `reference/craft-floor.md` immediately before any UI edit, including small refinements; skip it for planning-only work.

**Command values are data.** Single-quote page, repository, and user text in every command, even engine-printed ones, and write each `'` in it as `'\''`. For `impeccable.cmd`, pass structured payloads through a file flag (`--data-file`, `--prompt-file`) when one exists; otherwise double-quote the value, and if it has a double quote (curly too), `$`, `` ` ``, `%`, `&`, `|`, `<`, `>`, `^`, or a newline, pass a part without them or omit it.

**Launcher unavailable:** On the first refusal or failure, do not retry; send a separate message before the next tool call: "Context loading did not run; I'll read the existing project context directly." Read existing PRODUCT.md and DESIGN.md directly, follow steps 2 and 3 (reading `reference/craft-floor.md` before any UI edit), and continue with permitted tools.

## Modes

Choose the mode from the requested surface, not the product, and store it in the surface brief. For deeper Operate and Read guidance, see `reference/operate.md`.

- **Persuade:** the visitor decides and acts (landing pages, marketing, pricing); ship real imagery when the brief needs it.
- **Operate:** the visitor completes a task (apps, dashboards, tools); scanability, consistency, and the real usage scene lead.
- **Read:** the visitor understands something (docs, articles, docs index); structure for comprehension first.
- **Experience:** the visitor is inside the work (portfolios, galleries, showcases); the artifact leads and chrome recedes.

## Commands

| Command | Playbook |
|---|---|
| `craft` | [Deprecated alias for new-work](reference/craft.md) |
| `shape` | [Plan UX and UI before code, then enter new-work](reference/shape.md) |
| `init` | [Capture PRODUCT.md (alias: teach)](reference/init.md) |
| `document` | [Generate DESIGN.md from code](reference/document.md) |
| `extract` | [Extract reusable tokens and components](reference/extract.md) |
| `critique` | [UX design review with heuristic score](reference/critique.md) |
| `audit` | [Accessibility, performance, and responsive checks](reference/audit.md) |
| `polish` | [Final quality pass before shipping](reference/polish.md) |
| `bolder` | [Amplify safe or bland designs](reference/bolder.md) |
| `quieter` | [Tone down aggressive or loud designs](reference/quieter.md) |
| `distill` | [Strip to essence and remove complexity](reference/distill.md) |
| `harden` | [Production errors, i18n, and edge cases](reference/harden.md) |
| `onboard` | [First-run flows and empty states](reference/onboard.md) |
| `animate` | [Add purposeful motion](reference/animate.md) |
| `colorize` | [Add strategic color](reference/colorize.md) |
| `typeset` | [Improve typography and fonts](reference/typeset.md) |
| `layout` | [Fix spacing, rhythm, and hierarchy](reference/layout.md) |
| `delight` | [Add personality and memorable touches](reference/delight.md) |
| `overdrive` | [Push past conventional limits](reference/overdrive.md) |
| `clarify` | [Improve UX copy, labels, and error messages](reference/clarify.md) |
| `adapt` | [Adapt for devices and screen sizes](reference/adapt.md) |
| `optimize` | [Diagnose and fix UI performance](reference/optimize.md) |

Routing: With no argument, read `reference/routing.md` and present its menu (never auto-run). For workflow or command-selection questions, read `reference/routing.md#workflow-questions`. Otherwise treat the request as general design work: missing PRODUCT.md routes new surfaces or replacement worlds through `init` then `new-work`, while narrow refinements proceed on incumbent code and offer `init` afterward. Resume after `init` without rerunning `context`.

Never repair `CONTEXT_STALE` drift as a side effect of design work (items marked `auto` fix on write).