# API Guide

`orthogonal-router` computes and stores orthogonal (90-degree) connection lines between nodes. It does not draw anything: it returns lists of points and you render them (SVG, canvas, DOM, WebGL, ...).

## Current support

- Node shape: rectangles.
- Routing: built-in A* algorithm; other implementations can be supplied through `findPath(problem)` (see [Custom routing algorithm](#custom-routing-algorithm)).
- Graph surface: a DOM element, or plain dimensions for canvas and virtual graphs.

See [Current limits](#current-limits) for what is not supported yet.

## Contents

- [Current support](#current-support)
- [Concepts](#concepts)
- [Quick start](#quick-start)
- [Graph surface: DOM element, canvas or virtual graph](#graph-surface-dom-element-canvas-or-virtual-graph)
- [Constructor options](#constructor-options)
- [Nodes](#nodes)
- [Connection lines](#connection-lines)
- [Relations](#relations)
- [Return shapes](#return-shapes)
- [Errors](#errors)
- [Custom routing algorithm](#custom-routing-algorithm)
- [Current limits](#current-limits)

## Concepts

- **Graph surface**: a rectangle `scrollWidth x scrollHeight` the router works inside. Nothing can be placed or routed outside it.
- **Coordinates**: every returned point is graph-local, origin `(0, 0)` at the top-left of the surface. Units are whatever you choose (pixels, world units).
- **Node**: an axis-aligned rectangle `{ x, y, width, height }`. Nodes cannot overlap.
- **Connection line (conn line)**: a route between two nodes, stored as `turnPoints`. Lines start and end at the **centers** of the two nodes, so draw lines beneath nodes.
- **Turn points**: `[{ x, y, direction: 'start' }, ...corners, { x, y, direction: 'end' }]`. Every segment is axis-aligned.
- **Ids**: node ids are stored as `Routernode-<id>`; conn line ids as `connLine-<first>-<second>-<id>-<counter>`. Always use the id the router returns, not the one you passed in.
- **Buffer margin**: free space the router keeps around every node.

## Quick start

```js
import GraphRouter from 'orthogonal-router';

const router = new GraphRouter({
  graphDimensions: { scrollWidth: 1000, scrollHeight: 800 },
});

const { nodeId: a } = router.addNode(4, { x: 50, y: 50, width: 80, height: 40 }, 'A');
const { nodeId: b } = router.addNode(4, { x: 500, y: 300, width: 80, height: 40 }, 'B');

// 1. compute the route, 2. store it
const turnPoints = router.getConnLinePath({ firstNodeId: a, secondNodeId: b });
const connLineId = router.addConnLine({ firstNodeId: a, secondNodeId: b, turnPoints });

// Move a node: lines that need a new route are re-routed and returned
const { updatedConnLines } = router.updateNodePosition(a, 200, 120);
// updatedConnLines = { [connLineId]: [ {x, y, direction}, ... ] }
```

Omitting `algorithm` uses the built-in A* router. See [Constructor options](#constructor-options) to tune it.

## Graph surface: DOM element, canvas or virtual graph

Pass **one** of `graph` or `graphDimensions` to the constructor.

### Virtual graph / canvas / headless (`graphDimensions`)

No DOM is touched, so this works in Node, web workers, canvas apps and game-like scenes.

```js
new GraphRouter({
  graphDimensions: { scrollWidth: 4000, scrollHeight: 3000 },
});
```

| Key | Default | Meaning |
|---|---|---|
| `scrollWidth` | required, `> 0` | Surface width |
| `scrollHeight` | required, `> 0` | Surface height |
| `left`, `top` | `0` | Surface origin in the coordinate space of the `x`/`y` you pass to `addNode` / `updateNodePosition` |
| `scrollLeft`, `scrollTop` | `0` | Scroll offset added to the `x`/`y` you pass in |

Node positions are converted as `localX = x + scrollLeft - left`. With the defaults, the `x`/`y` you pass are already graph-local.

Canvas tips:

- Use your canvas **world** coordinates, not screen coordinates. Pan and zoom are your concern; the router only sees world space.
- If the canvas is larger than the visible area, set `scrollWidth` / `scrollHeight` to the full world size.
- The world cannot have negative coordinates. Shift your origin so the top-left is `(0, 0)`, or use `left` / `top` to map it.
- Match `gridSize` to your coordinate units; the default `8` suits pixel-like units.
- `graphDimensions` is read once at construction. To resize the world, create a new router and re-add nodes and lines.

### Browser DOM element (`graph`)

```js
new GraphRouter({ graph: document.getElementById('diagram') });
```

Accepts a DOM element or a jQuery-like collection. Size and scroll are read live from the element (`getBoundingClientRect`, `scrollWidth`, `scrollHeight`, `scrollLeft`, `scrollTop`), so pass viewport coordinates (for example `event.clientX`) to `addNode` / `updateNodePosition` and the router converts them. Returned points are relative to the element's scrollable content.

## Constructor options

```js
new GraphRouter({ graph | graphDimensions, ...options })
```

| Option | Default | Description |
|---|---|---|
| `graph` | - | DOM element or jQuery-like collection. Required unless `graphDimensions` is given |
| `graphDimensions` | - | See above. Required unless `graph` is given |
| `bufferMargin` | `10` | Free space kept around nodes. Number `>= 0` |
| `allowIntersections` | `true` | When `false`, a new route may not touch existing lines |
| `autoUpdateConnLine` | `true` | When `true`, lines are re-routed automatically when a node is added, moved or collides with a line. When `false`, the affected ids are returned and you call `updateConnLineList` yourself |
| `debug` | `false` | Logs router actions to the console |
| `algorithm` | built-in A* | Routing implementation with `findPath(problem)`; see [Custom routing algorithm](#custom-routing-algorithm) |
| `gridSize` | `8` | Built-in A* only. Cell size; smaller is more precise and slower |
| `gridCost` | `1` | Built-in A* only. Cost of one cell step |
| `bendPenalty` | `50` | Built-in A* only. Extra cost per bend; higher favors fewer turns |

`gridSize`, `gridCost`, and `bendPenalty` configure the built-in algorithm and cannot be passed alongside a custom `algorithm`.

## Nodes

### `addNode(noOfEdges, dimensions, nodeId?)`

Adds a rectangle. `noOfEdges` must be `4`. `dimensions` is `{ x, y, width, height }`. `nodeId` (string or number) is optional; if omitted an id is generated.

Returns `{ nodeId, updatedConnLines }`. `updatedConnLines` is `{ [connLineId]: turnPoints }` when `autoUpdateConnLine` is `true` (existing lines that passed through the new node are re-routed), or an id array when `false`.

Throws if the node is outside the graph, overlaps another node, or the id is taken.

### `updateNodePosition(nodeId, x, y)`

Moves a node. The position is clamped inside the graph. Returns `{ updatedConnLines }` (same shape rule as above), covering the node's own lines and lines the node now crosses. If rerouting fails, the node and all lines roll back and the error is thrown.

### `removeNode(nodeId)`

Removes the node and all its lines. Returns the node's [relations](#getallrelationsnodeid) as they were before removal.

## Connection lines

### `getConnLinePath(options)`

Computes a route without storing it.

Options: `{ firstNodeId, secondNodeId }` for an undirected line, or `{ outgoingNodeId, incomingNodeId }` for a directed one. Returns `turnPoints`.

### `addConnLine(options, connLineId?)`

Stores a line. Options:

| Option | Description |
|---|---|
| `firstNodeId`, `secondNodeId` | Undirected line |
| `outgoingNodeId`, `incomingNodeId` | Directed line (outgoing is the source) |
| `turnPoints` | Required. Usually the result of `getConnLinePath`. Must be axis-aligned, with at least two points, starting and ending at the node centers |
| `lineWidth` | Default `1`. Used when `allowIntersections` is `false` and for overlap detection |

Returns the stored `connLineId`. A node cannot be connected to itself. Duplicate lines between the same pair are allowed; check with `haveRelation` first if you want to prevent them.

### `updateConnLine(connLineId, update = true)`

Re-routes one line. With `update = false` it only returns the new route without storing it. Returns `turnPoints`.

### `updateNodeConnLine(nodeId)`

Re-routes every line of a node. Returns `{ [connLineId]: turnPoints }`.

### `updateConnLineList(connLineIds)`

Re-routes a list of lines. All succeed or none change. Returns `{ [connLineId]: turnPoints }`. Use this after `autoUpdateConnLine: false` operations.

### `removeConnLine(options)`

Either `{ connLineId }`, or `{ nodeId1, nodeId2 }` to remove every line between two nodes. Returns the nodes of the removed line (the last one removed, when removing by pair): `{ nodeId1, nodeId2 }` for undirected, `{ outgoingNodeId, incomingNodeId }` for directed. Returns `{}` if the id was unknown.

### `clearRouter()`

Removes all nodes and lines and resets id counters.

## Relations

### `getAllRelations(nodeId)`

```js
{
  incoming:      { [connLineId]: otherNodeId },
  outgoing:      { [connLineId]: otherNodeId },
  Bidirectional: { [connLineId]: otherNodeId }, // undirected lines
}
```

### `haveRelation(nodeId1, nodeId2)`

`true` if any line connects the two nodes, in either direction.

### `getRelatedNodes(connLineId)`

`{ nodeId1, nodeId2 }` for undirected lines, `{ outgoingNodeId, incomingNodeId }` for directed lines.

## Return shapes

```js
// a point of a route
{ x: number, y: number, direction?: 'start' | 'end' | ... }

// addNode
{ nodeId: string, updatedConnLines: { [connLineId]: Point[] } | string[] }

// updateNodePosition
{ updatedConnLines: { [connLineId]: Point[] } | string[] }
```

Read state directly from `router.nodeList` and `router.connLineList` if you need to render or save it (`xPosition`, `yPosition`, `width`, `height`, `turnPoints`, `lineWidth`, `isUniDirectional`). Treat them as read-only.

## Errors

All failures are thrown as `Error`. There are no error codes yet; errors from a custom routing implementation propagate to the caller.

| Situation | Message contains |
|---|---|
| No route found by the built-in algorithm | `No path found to the target cell.` |
| Node overlaps another | `overlaps with node` |
| Node outside the graph | `exceeds graph bounds` |
| Unknown node / line | `does not exist` |

Mutating calls that re-route (`addNode`, `updateNodePosition`, `updateConnLineList`) restore the previous state when they throw.

## Custom routing algorithm

Pass any object with `findPath(problem)` as `algorithm`, or extend `RoutingAlgorithm`:

```js
import GraphRouter from 'orthogonal-router';

const router = new GraphRouter({
  graphDimensions: { scrollWidth: 1000, scrollHeight: 800 },
  algorithm: routingAlgorithm,
});
```

Your `routingAlgorithm.findPath(problem)` receives graph-local `start` and `end` points, `bounds`, `startNodeId`, `endNodeId`, `bufferMargin`, `nodes`, and `connLines` (existing lines to avoid). Return turn points starting and ending at the exact node centers, with axis-aligned segments and endpoint directions `start` and `end`. Throw an `Error` if no route exists. The full contract is in [RoutingAlgorithm.js](../src/algorithms/RoutingAlgorithm.js).

## Current limits

- Rectangular nodes only; no node resize API.
- A* is the only algorithm supplied with the package; custom algorithms can be plugged in.
- No ports: lines always attach at node centers.
- Lines sharing a corridor overlap exactly.
- The A* node obstacle grid is cached per algorithm instance and updated incrementally when nodes move, are added, or are removed. Connection-line obstacles and route searches are rebuilt for each route, so rerouting every mouse-move can still be slow on busy graphs.
