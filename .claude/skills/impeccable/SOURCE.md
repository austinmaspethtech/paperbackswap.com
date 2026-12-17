# Source and license

- **Upstream:** https://github.com/pbakaus/impeccable (Paul Bakaus and contributors)
- **Pinned commit:** `476a2f7f355f3787f9239d553344305d546c070d` (skill version 4.13.16), fetched 2026-12-17
- **Copied from:** `plugin/skills/impeccable/` (`SKILL.md`, `reference/`); `LICENSE` and `NOTICE.md` from the repo root
- **License:** Apache License 2.0, full text in `LICENSE`. Third-party notices from upstream in `NOTICE.md`.

## Changes made for PaperBackSwap (Apache 2.0, section 4b)
- `SKILL.md`: added the "PaperBackSwap project rules" section near the top; rewrote the `description`; removed `live|generate` from `argument-hint`; replaced Setup step 1 (run the launcher) with reading the PBS docs; replaced the `scripts/impeccable shot` fallback with the project's own checks; dropped the `new-work-comp.md` pointer, the native-link note in the command table header, the native links, the `live` and `generate` rows, and the "Utilities: ... pin ... hooks or doctor" sentence.
- Left out the whole `scripts/` folder. Its launcher downloads and runs a native binary from the internet (checksum-pinned, but code we can't read), and upstream documents usage telemetry, so nothing from this skill runs code or reaches the network.
- Removed reference files that work only with that engine, write Claude settings, or are for native apps: `hooks.md`, `doctor.md`, `live.md`, `live-setup.md`, `generate.md`, `ios.md`, `android.md`, `adapt.native.md`, `audit.native.md`, `component-review.md`, `region-map.md`, `new-work-comp.md`, `visualize.md`, `degraded/asset-producer.md`, `degraded/manual-edit-applier.md`. Links to them inside other reference files are left as upstream wrote them.
- Many kept playbooks (for example `new-work*.md`, `critique.md`, `polish.md`, `routing.md`, `init.md`, `audit.md`, `animate.md`, `degraded/*.md`) still mention engine commands or `.impeccable/` files; with no engine they are inert, and the PBS section says to skip them.
- Every other file is byte-identical to the pinned commit.
- `NOTICE.md` is upstream's, kept for completeness. None of its entries (the iOS/Android references, extension fonts and consent rules) are in this copy. Upstream's README says Impeccable began from Anthropic's frontend-design skill.

## Vetting (2026-12-17)
Read `SKILL.md` and searched every reference file for network calls, installs, credential or key use, settings or hook changes, and instructions that try to override the user or project. The risky parts (downloads, telemetry, hook installs) were all in the removed engine and hook files. A few kept files still tell the agent to run engine steps or to "adopt only this file's instructions"; the PBS section overrides both.

To update: compare a newer upstream commit's `plugin/skills/impeccable/` against this folder, keep the PBS section and removals, re-vet, and change the commit above.
