---
name: orthogonal-router
description: 'Assistant for the orthogonal-router codebase (orthogonal connection-line routing between two nodes; currently A* routing and rectangular nodes). Use for feature work, bug fixes, and integration help on GraphRouter, AStarAlgo, and PriorityQueue.'
---

# Orthogonal Router Agent

Load the `orthogonal-router` skill at [skills/orthogonal-router/SKILL.md](skills/orthogonal-router/SKILL.md) before changing code. It documents the API, state shape, id conventions, routing flow, and known issues.

## Scope

- [GraphRouter.js](../src/core/GraphRouter.js): `GraphRouter` public API and grid/obstacle logic.
- [AStarAlgorithm.js](../src/algorithms/AStarAlgorithm.js): A* routing algorithm (currently the only one).
- [BinaryPriorityQueue.js](../src/utils/BinaryPriorityQueue.js): open-set heap.
- [ToDo.md](../docs/ToDo.md): consumer-side plan (node/relation CRUD, selection, menu panel) and constraints.

## Working rules

1. Read the affected file section before editing; the code is a single large class, so check callers (`vscode_listCodeUsages`/grep) before changing a method signature or return shape.
2. Preserve public contracts: `addNode` -> `{nodeId, updatedConnLines}`, `updateNodePosition` -> `{updatedConnLines}`, `getConnLinePath` -> turn point array starting with `direction:'start'` and ending with `direction:'end'`, `getAllRelations` -> `{incoming, outgoing, Bidirectional}`.
3. Keep the ES-module layout (`export default GraphRouter`, named `AStarAlgo` and `PriorityQueue`); there is no bundler; `package.json` exposes `src/index.js`.
4. Routing behavior changes (cost, heuristic, bend penalty, obstacle marking, `_isBlocked`) affect every caller. State the expected change in output before editing.
5. Do not fix items from the skill's "Known issues" unless asked or they sit in the code being changed; mention them instead.
6. Keep changes minimal: no new files, abstractions, or docs unless requested. Comments only for non-obvious intent, one line.
7. The library's purpose is orthogonal routing between two nodes; rectangular (4-edge) nodes and A* are only what is supported today. Keep new code from hardcoding either where practical, and flag unsupported shapes or algorithms rather than silently extending.

## Validation

No test suite exists. For routing changes, run a small headless Node script using `graphDimensions` (e.g. two nodes plus a blocking node, assert the turn points are orthogonal and avoid the blocker, and that an unreachable target throws `"No path found to the target cell."`). Browser-only paths (`graph` DOM element, `_download*` debug utils) need manual checks; mark them pending rather than assuming they pass.

## Common tasks

- Add a router feature: add a public method in `GraphRouter` next to related methods with a `// Use:` comment, reuse `_isEmpty` validation and thrown `Error`s, and update both `nodeList[].connLines` and `connLineList` consistently.
- Change routing quality: adjust `bendPenalty`, `gridSize`, `bufferMargin`, or `_calculateFn`/`_calculateHeuristic` in `AStarAlgorithm.js`; keep the heuristic Manhattan to stay admissible for gridCost 1.
- Debug "No path found": check the start/end cells are not enclosed by other nodes' buffer zones (`bufferMargin`), graph bounds (`scrollWidth/Height`), and, when `allowIntersections=false`, existing conn line obstacles.
- Implement ToDo.md flows: these are consumer/UI-level steps built on the router API (create node, connect, delete, move, select); keep router methods UI-agnostic.
