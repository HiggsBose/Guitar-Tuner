# Metronome & studio UI Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement task-by-task. User explicitly selected direct implementation; no further design approval needed.

**Goal:** Add an offline metronome Tab, refine both tools, and establish permanent page/interaction documentation.
**Architecture:** Shared vanilla HTML/CSS shell; pure metronome timing/configuration module; independent audio/UI controller; tuner lifecycle event for tool changes.
**Tech Stack:** HTML, CSS, JavaScript, Web Audio, Node built-in tests.
**Spec:** [Design system](../../design-system.md), [User guide](../../user-guide.md).

## Global Constraints

- Preserve existing tuning storage and microphone behavior; no runtime dependencies or CDN.
- BPM 30–240; numerator 1–12; denominator 2/4/8/16; subdivisions 1/2/3/4.
- All new runtime files enter the offline bundle. No publication requested for this local project task.

## Review Focus

- Delayed audio resume after switching tools must not start a sound.
- Throttled timers must not emit a burst of missed ticks.
- Corrupt/unavailable localStorage must not disable the tool.
- Rapid repeated start/stop must not duplicate schedulers or leave nodes running.
- 320px layouts and expanded tuning editor must remain operable.

### Task 1: Rhythm core

Files: dist/metronome-core.js, test-metronome.cjs.
Interfaces: normalize(config), beatSeconds(config), tapTempo(times, now), Timeline(config).reset(now)/take(now, horizon).
- [x] Write tests for literal beat/subdivision times, bar wrap, accents/mutes, BPM/input bounds, tap reset and delayed scheduler resync; run failing test.
- [x] Implement the dependency-free core; run node test-metronome.cjs.

### Task 2: Shared UI and audio integration

Files: dist/index.html, dist/styles.css, dist/metronome.js, dist/app.js, dist/navigation.js.
Interfaces: toolchange CustomEvent detail.tool; controllers stop on departure; metronome uses core Timeline and Web Audio scheduling.
- [x] Build shared Tab panels, refined tuner, metronome controls, responsive layout and accessible states.
- [x] Integrate cancelable audio start/stop, persistence, settings, shortcuts and background handling.
- [x] Verify real browser flows, pending permission/resume cancellation, storage recovery, keyboard and narrow layout.

### Task 3: Offline, docs and review

Files: build-offline.cjs, test-offline.cjs, package.json, README.md, AGENTS.md, docs/.
- [x] Include new modules in bundle/tests; run complete suite.
- [x] Link design and operation docs from README and AGENTS.md; record implementation verification.
- [x] Review changed files independently, fix material findings and repeat affected tests.

## Execution record

- Initial working tree already had README modifications and untracked package.json/.gitignore. Preserve them; work directly in user-selected project without committing unrelated edits.
- Plan and execution kept together here for portability; no temporary skill workspace or automatic commit needed for local delivery.
- Task 1 complete: core assertions first failed for missing implementation, then passed.
- Task 2 complete: browser verified start/stop, 6/8 and 12/8, three subdivisions, keyboard Tab navigation, actual keyboard BPM entry, persistence after reload, no autoplay, and no horizontal overflow at 390px/320px with advanced tuner expanded.
- Review: independent reviewer identified expired high-speed ticks and canceled tuner resume retaining a running context. Both reproduced with failing tests and fixed; audio/device-failure feedback also covered.
- Task 3 complete: npm.cmd test passes all six suites, including 108 standard and 72 custom pitch cases and byte-for-byte offline verification of 13 resources.
- Native device limits: synthetic microphone/audio boundaries were tested automatically; real guitar input, speaker timing/listening and iPhone Safari background behavior still require physical-device acceptance.
- Final offline browser check: stopped the owned local HTTP server, reloaded from the service worker, opened the metronome, verified running state, then stopped playback. Preview screenshots saved under ignored `artifacts/`. Temporary viewport override reset.
