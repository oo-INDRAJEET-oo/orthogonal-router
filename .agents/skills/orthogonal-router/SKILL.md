---
name: orthogonal-router
description: 'Knowledge of the orthogonal-router codebase: a library that computes orthogonal (90-degree) connection-line paths between two nodes (currently A* routing on a grid, rectangular nodes). USE FOR: modifying or debugging GraphRouter (GraphRouter.js), the A* search (AStarAlgorithm.js), the priority queue (BinaryPriorityQueue.js), node/conn-line lifecycle, obstacle grid, bend penalty, intersections, and ToDo.md items.'
---

# Orthogonal Router

Library for computing orthogonal (90-degree) routes between two nodes in a graph. Currently supports A* routing and rectangular nodes.

Vanilla ES-module JavaScript, no build, no dependencies. Tests: `npm test` (`node --test`, files in `test/`). Runs in a browser (uses `getBoundingClientRect`; debug utils use `Blob`, `document`) or headless via `graphDimensions`.

## Files

| File | Role |
|---|---|
| [index.js](../../../src/index.js) | Package entry; exports `GraphRouter` (default and named), `RoutingAlgorithm`, `AStarAlgo` |
| [GraphRouter.js](../../../src/core/GraphRouter.js) | `GraphRouter` (default export): public API, state, overlap detection; algorithm-agnostic |
| [RoutingAlgorithm.js](../../../src/algorithms/RoutingAlgorithm.js) | The contract every algorithm follows: `findPath(problem) -> turnPoints` (problem and result shape documented in the file) |
| [AStarAlgorithm.js](../../../src/algorithms/AStarAlgorithm.js) | `AStarAlgo extends RoutingAlgorithm`: owns `gridSize`, `gridCost`, `bendPenalty` and the (cell, direction) search |
| [GridHelpers.js](../../../src/algorithms/GridHelpers.js) | Reusable grid code for grid-based algorithms: obstacle grid, blocked-cell check, cell path -> axis-aligned turn points |
| [BinaryPriorityQueue.js](../../../src/utils/BinaryPriorityQueue.js) | `PriorityQueue` (named export): indexed min-heap (O(log n) update), ties broken by a secondary value |
| [GridDebug.js](../../../src/utils/GridDebug.js) | Debug helpers (`printObstacles`, `exportGridVisualization`); not exported from the entry |
| [graphRouter.test.js](../../../test/graphRouter.test.js) | `node:test` suite covering routing, state integrity, relations, validation |
| [ToDo.md](../../../docs/ToDo.md) | Library-level done items and constraints |
| [plan.md](../../../docs/plan.md) | Fixed flaws, deferred items, release readiness and remaining work |

Dependency: `GraphRouter.js` -> `AStarAlgorithm.js` (default algorithm only) -> `RoutingAlgorithm.js`, `GridHelpers.js`, `BinaryPriorityQueue.js`. The router never calls algorithm internals; it only calls `algorithm.findPath(problem)`.

## Constructor

`new GraphRouter({ bufferMargin=10, algorithm, gridSize, gridCost, bendPenalty, graph, graphDimensions, allowIntersections=true, autoUpdateConnLine=true, debug=false })`

- One of `graph` (DOM element or jQuery-like collection) or `graphDimensions` (`{left, top, scrollLeft, scrollTop, scrollWidth, scrollHeight}`) is required, otherwise throws.
- `algorithm`: any object with `findPath(problem)` (extend `RoutingAlgorithm`). Omitted -> `new AStarAlgo({gridSize=8, gridCost=1, bendPenalty=50})`. Passing `gridSize`/`gridCost`/`bendPenalty` together with `algorithm` throws; configure the custom algorithm itself.
- `bufferMargin` must be >= 0 (router-level; sent to the algorithm in the problem).
- `graph` takes precedence in `_getGraphObject()`.

## State

- `nodeList[nodeId] = { noOfEdges, xPosition, yPosition, width, height, nodeId, connLines:Set<connLineId> }` (positions are graph-local, not screen).
- `connLineList[connLineId] = { firstNodeId, secondNodeId, lineWidth, turnPoints:[{x,y,direction?}], isUniDirectional }`.
- `nodeIdCounter` for auto node ids, `connLineIdCounter` for conn line ids.

## ID conventions

- Node id: `Routernode-<n>` (auto) or `Routernode-<custom>`. `addNode` returns the final id; all other APIs take that final id (no re-prefixing).
- Conn line id: `connLine-<firstNodeId>-<secondNodeId>[-<custom>]-<count>` where `<count>` is a monotonic counter (`_getUniqueConnLineId`), so ids stay unique after removals.
- Obstacle sources in the grid: `body:<nodeId>` (solid node body), `node:<nodeId>` (soft buffer: body + `bufferMargin`) and `<connLineId>` (only when `allowIntersections` is false).

## Public API

| Method | Behavior / return |
|---|---|
| `addNode(4, {x,y,width,height}, nodeId?)` | Only 4-edge nodes. Input x/y are screen coords; converted with `x + scrollLeft - graph.left`. Throws if size invalid, out of graph bounds, duplicate id, or overlapping another node. Reroutes conn lines overlapping the node (if `autoUpdateConnLine`); if that fails the node is not added. Returns `{nodeId, updatedConnLines}` |
| `updateNodePosition(nodeId, x, y)` | Screen coords, clamped to graph. Rejects overlap with another node. Reroutes the node's own conn lines and conn lines overlapping its new area in one atomic batch; on failure the old position and paths are restored. Returns `{updatedConnLines}` (`{connId: turnPoints}`, or an id array when `autoUpdateConnLine` is false) |
| `removeNode(nodeId)` | Removes its conn lines and the node. Returns `getAllRelations` snapshot taken before removal |
| `getConnLinePath({firstNodeId, secondNodeId, outgoingNodeId, incomingNodeId})` | Pure path calculation (no state change). Endpoints are the exact node centers. Every segment is axis-aligned; only corners are kept. Returns `[{x,y,direction:'start'}, ..., {x,y,direction:'end'}]`. Throws for a self connection and `"No path found to the target cell."` |
| `addConnLine({...ids, lineWidth=1, turnPoints}, customId?)` | Registers a conn line using caller-supplied `turnPoints` (min 2; usually from `getConnLinePath`). Returns conn line id |
| `updateConnLine(connLineId, update=true)` | Recomputes one path (the line's own old path is not an obstacle). With `update=true` also stores it |
| `updateConnLineList(idOrArray)` | Recomputes and commits one by one; if any fails, all are restored and the error is thrown. Returns `{connId: turnPoints}` |
| `updateNodeConnLine(nodeId)` | Reroutes all lines of a node via `updateConnLineList` |
| `getAllRelations(nodeId)` | `{incoming:{connId:nodeId}, outgoing:{...}, Bidirectional:{...}}` |
| `haveRelation(n1, n2)` | Boolean |
| `getRelatedNodes(connId)` | Uni: `{outgoingNodeId, incomingNodeId}`; bi: `{nodeId1, nodeId2}` |
| `removeConnLine({connLineId} or {nodeId1,nodeId2})` | Removes from list and both nodes' sets; by node pair it removes every line between them. Returns the same shape as `getRelatedNodes` (the last one removed), or `{}` |
| `clearRouter()` | Resets nodes, conn lines and both id counters |

Direction: passing `outgoingNodeId`/`incomingNodeId` sets `isUniDirectional=true` (outgoing becomes `firstNodeId`, incoming `secondNodeId`); otherwise use `firstNodeId`/`secondNodeId` (bidirectional).

## Routing flow

Router side (`_calculateConnLinePath`, behind `getConnLinePath` / `updateConnLine`): resolve the node centers, validate they lie inside the graph, build the routing problem (`start`, `end`, `startNodeId`, `endNodeId`, `bounds`, `bufferMargin`, `nodes`, `connLines`) and return `algorithm.findPath(problem)`. `connLines` is empty unless `allowIntersections` is false, and never contains the line being rerouted. The exact problem and result shapes are documented in `RoutingAlgorithm.js`; a new algorithm only has to honor that contract.

Default algorithm (`AStarAlgo.findPath`):
1. `buildObstacleGrid` (GridHelpers): `Map<"col,row", Set<sourceId>>`, cells via `Math.floor(coord / gridSize)`, grid size `ceil(size / gridSize)`.
   - Every node gets a soft buffer (`node:<id>`, body + `bufferMargin`) and a solid body (`body:<id>`).
   - Conn lines in the problem are marked too (padded by `bufferMargin + lineWidth/2`).
2. `createCellBlockedCheck`: out of bounds is blocked; a cell is blocked by another node's body; a cell holding another node's buffer or a conn line is blocked unless it also lies in either endpoint node's body or buffer.
3. `_searchCellPath`: state = (cell, entry direction). Start state is enqueued first; the start cell is never re-entered; reversing is skipped.
   - `gn = cells * gridCost + bends * bendPenalty`; `h = manhattan distance in cells * gridCost` (admissible); ties are broken by smaller `h`.
   - Stops when the end cell is dequeued; throws `"No path found to the target cell."` if the open set empties (or start and end share a cell).
4. `buildTurnPoints` (GridHelpers): keeps corner cells as cell centers, slides the first and last runs onto the exact start/end points (every segment axis-aligned, ends at the exact node centers), then drops repeated and collinear points.

## Reroute-on-change flow

`addNode` / `updateNodePosition` -> `_getConnLineOverlaps(node)` (pure geometry: ids of lines whose padded segments touch the node's padded rectangle; no grid involved) -> `updateConnLineList(ids)` -> returned map `{connId: newTurnPoints}` for the caller to redraw. If `autoUpdateConnLine` is `false`, the returned list is just the affected ids (an array), and the caller must reroute.

## Typical usage

```js
import GraphRouter from './src/index.js';

const router = new GraphRouter({ graphDimensions: { scrollWidth: 1000, scrollHeight: 800 } });
const { nodeId: a } = router.addNode(4, { x: 50, y: 50, width: 100, height: 60 });
const { nodeId: b } = router.addNode(4, { x: 400, y: 300, width: 100, height: 60 });
const turnPoints = router.getConnLinePath({ outgoingNodeId: a, incomingNodeId: b });
const connId = router.addConnLine({ outgoingNodeId: a, incomingNodeId: b, turnPoints });
router.updateNodePosition(b, 500, 400); // returns { updatedConnLines }
```

## PriorityQueue

Min-heap of `{value, priority, tieBreaker}` plus `valueToNodeMapper` (`value -> node payload`) and `valueToHeapIndex`. `enqueue(value, priority, node, tieBreaker)` sets `node.fn`; `dequeue` returns the payload (not the heap entry); `updatePriority` is O(log n) and only raises priority; also `contains`, `getNode`, `isEmpty`, `print`, `getOpenSetKeyList`.

## Known limitations (see docs/plan.md for the full list)

- Conn lines run from node center to node center; the consumer draws them under the nodes.
- Lines sharing a corridor overlap exactly (no lane separation).
- Errors are plain `Error`s with message text only (no codes); no read accessors for single nodes/lines.
- `_isEmpty` treats `0`, empty objects and empty `Set`s as empty; never use it on a `Set` (use `.size`).
- The obstacle grid is rebuilt on every route; moving a node that reroutes many lines can take hundreds of ms.
- Only `graphDimensions` mode is covered by tests; the DOM `graph` mode needs a browser check.
- `GridDebug.js` downloads need a browser DOM (they return the text in Node).

## Constraints (from ToDo.md)

Current support only (not the library's purpose): rectangular nodes and A* as the only routing algorithm; node resize unsupported; no ranked/weighted graph; silent execution (errors are thrown, minimal logging). Console logging exists in add/update/remove methods.

## Writing user-facing docs (README.md, docs/API.md)

- Describe the library by its purpose (orthogonal routes between nodes), not by its current implementation.
- State today's rectangle-only nodes in "Current support" and the gaps in "Current limits", so users know it is the present scope and not the design.
- Keep README and API docs focused on router APIs and the `findPath(problem)` contract; do not mention specific routing implementations or their configuration in these user-facing docs.
- `docs/ToDo.md` and `docs/plan.md` are private dev references. Never link to, quote, or mention them (or flaw ids, release status, perf measurements) in README or API docs. Put users-relevant gaps under "Current limits" in plain words.
- Keep README short (purpose, prerequisites, usage, development); detail belongs in `docs/API.md`.

## Conventions when editing

- Keep the public API shape (`{nodeId, updatedConnLines}`, `{updatedConnLines}`, turn point objects).
- Private helpers are prefixed `_`.
- Coordinates: public methods taking x/y expect screen coords; internal state is graph-local; turn points are graph-local.
- Changes to A* cost/heuristic or obstacle marking change routing output for all callers; run `npm test` and extend `test/graphRouter.test.js` for new behavior.
