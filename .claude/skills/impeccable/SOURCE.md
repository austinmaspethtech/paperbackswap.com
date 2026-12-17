# Source and license

- **Upstream:** https://github.com/pbakaus/impeccable (Paul Bakaus and contributors)
- **Pinned commit:** `476a2f7f355f3787f9239d553344305d546c070d` (skill version 4.13.16), fetched 2026-12-17
- **Copied from:** `plugin/skills/impeccable/` (`SKILL.md`, `reference/`)
- **License:** Apache License 2.0, full text in `LICENSE`. Third-party notices from upstream in `NOTICE.md`.

## Changes made for PaperBackSwap (Apache 2.0, section 4b)
- Added the "PaperBackSwap project rules" section near the top of `SKILL.md` and rewrote its `description` for this project.
- Left out the whole `scripts/` folder. Its launcher downloads and runs a native binary from the internet (checksum-pinned, but still code we can't read) and the engine sends usage pings, so nothing from this skill runs code or reaches the network.
- Removed the reference files that only work with that engine or with native apps: `hooks.md` (it writes Claude hook settings), `doctor.md`, `live.md`, `live-setup.md`, `generate.md`, `ios.md`, `android.md`, `adapt.native.md`, `audit.native.md`, and their rows in the `SKILL.md` command table. Links to them inside other reference files are left as upstream wrote them.
- Every other file is unchanged from the pinned commit.

## Vetting (2026-12-17)
Read `SKILL.md` and searched every reference file for network calls, installs, credential or key use, settings or hook changes, and instructions that try to override the user or project. Nothing in the kept text does any of those; the risky parts were all in the removed engine and hook files.

To update: compare a newer upstream commit's `plugin/skills/impeccable/` against this folder, keep the PBS section and removals, re-vet, and change the commit above.
