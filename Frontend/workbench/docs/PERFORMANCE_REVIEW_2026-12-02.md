# Interaction performance review — December 2, 2026

## Scope and measurement conditions

Reviewed point switching, Instrument Overview/Uncertainty Budget tab switching,
section collapse/expand, point-value editor open/close, and instrument-library
open/search/clear/close. The browser fixture used the actual workbench shell and
Uncertalytics components with an isolated in-memory session: 60 points, 20 ranges
per instrument, and 80 shared-library instruments. No SharePoint data was changed.

Measurements used development React, Vite, and offscreen Electron with software
rendering on the shared Windows host. Concurrent focused tests and a busy software
GPU process caused substantial contention. Wall-clock latency and React timings
from that run are **not representative production benchmarks** and do not establish
an end-to-end speedup. The final unit-picker locator was outdated, so that interaction
was not measured. This was a representative interaction review, not every possible
workflow or a release performance gate.

## Baseline observations

Counts below cover the complete interaction through two animation frames. Rect
reads count `getBoundingClientRect`; style reads count `getComputedStyle`.

| Interaction | Rect reads | Style reads | DOM clones |
| --- | ---: | ---: | ---: |
| First point selection, opening its detail view | 2,100 | 1,507 | 217 |
| Subsequent point selection, three samples | 1,323–1,325 | 263–264 | 0 |
| Switch to Instrument Overview | 1,542 | 547 | 0 |
| Switch back to Uncertainty Budget | 781 | 325 | 0 |
| Collapse / expand instrument section | 2 / 82 | 1 / 37 | 0 |
| Open / close point-value editor | 3,249 / 3,249 | 393 / 381 | 3 / 3 |
| Open library | 47 | 20 | 0 |
| Search / clear library search | 24 / 24 | 2 / 2 | 0 |
| Close library | 2 | 1 | 0 |

The first detail view performs expected mounting and sizing work. Later point
selections still reread every measurement row and cell to draw the selection
outline, even when most rows have not changed. Editor handoffs also legitimately
refresh geometry because field widths and row heights can change.

Source review also confirmed existing per-point risk/diagnostic caches, sidebar
intrinsic-width caching, instrument layout scheduling, and selection/hover mutation
filters. These were retained. The library observations show comparatively few
geometry reads; its remaining work is primarily rendering. No speculative deep
memoization was added to its live editing, selection, or review state.

## Targeted change

`PointSelectionOutline` retains geometry for unchanged rows during selection-only
updates. It remeasures each changed row, including its cells and computed style.
If a row moves or grows, it falls back to measuring the full list. Edits, column
changes, theme/font changes, resize, and scrolling also refresh full geometry.

This preserves selection behavior, merged-cell outlines, column guides, colors,
and editor alignment. It changes no calculations, persistence, or displayed data.

The deterministic 80-row, five-column regression compares the incremental SVG
against a forced full measurement, including a merged-cell selection and a
row-height change within a fixed outer viewport:

| Selection outline work | Before | After |
| --- | ---: | ---: |
| Rect reads when selection moves between two rows | 481 | 13 |
| Computed-style reads for that selection update | 160 | 2 |
| Rows whose cell geometry is measured | 80 | 2 |
| Full geometry fallback after a row moves/grows | Yes | Yes |
| SVG paths and column guides | Reference | Exact match |

A separate controlled browser comparison loaded the original and updated
components with the actual app CSS in the same Electron process. Four selection
moves each reproduced 481 versus 13 rect reads and 160 versus two style reads.
Every SVG path and guide matched exactly, and the before/after screenshots were
visually identical. The two-animation-frame observations stayed near display
cadence (17–34 ms before, 24–33 ms after); this small fixture does not demonstrate
a reliable wall-time change.

The 97.3% reduction applies only to this outline geometry-read count. It is not
a claim of a 97.3% reduction in point-switch latency. Point switching still mounts
and renders its analysis view. Production timing on representative lab hardware,
with real session sizes and without competing validation processes, remains a
separate measurement.

## Focused validation

`src/modules/uncertainty/components/common/PointSelectionOutline.test.jsx` checks
hover, selection, merged cells, column changes, text edits, resizing, scrolling,
theme changes, unchanged sibling geometry, and the full-layout fallback. No full
test suite, release build, or remote pipeline was run for this performance review.
The focused two-test file passed, followed by the controlled browser comparison.
