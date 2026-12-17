# orthogonal-router

A JavaScript library that computes orthogonal (90-degree) routes between nodes in a graph. It returns turn points only; you draw them (SVG, canvas, DOM, ...).

Plain ES modules, no dependencies. Works in the browser with a DOM element, and headless (Node, workers, canvas or any virtual graph) with plain dimensions.

## Prerequisites

- Node.js >= 18 (for tests and bundler-based projects)
- An ES module environment (`"type": "module"`, a bundler, or a browser `<script type="module">`)

## Current support

- Node shape: rectangles.
- Routing: built-in A* algorithm; other implementations can be supplied through `findPath(problem)` (see [docs/API.md](docs/API.md#custom-routing-algorithm)).
- Graph surface: a DOM element, or plain dimensions for canvas and virtual graphs.

## Usage

```js
import GraphRouter from 'orthogonal-router';

const router = new GraphRouter({
  graphDimensions: { scrollWidth: 1000, scrollHeight: 800 }, // or: graph: document.getElementById('diagram')
});

const { nodeId: a } = router.addNode(4, { x: 50, y: 50, width: 80, height: 40 }, 'A');
const { nodeId: b } = router.addNode(4, { x: 500, y: 300, width: 80, height: 40 }, 'B');

const turnPoints = router.getConnLinePath({ firstNodeId: a, secondNodeId: b });
const connLineId = router.addConnLine({ firstNodeId: a, secondNodeId: b, turnPoints });
// turnPoints: [{x, y, direction: 'start'}, ...corners, {x, y, direction: 'end'}]

const { updatedConnLines } = router.updateNodePosition(a, 200, 120); // re-routed lines
```

Notes:

- Lines start and end at node centers; draw them beneath the nodes.
- Use the ids returned by the router (stored with a `Routernode-` prefix).
- Errors are `RouterError` instances with a `code` (see `ErrorCode`); failed updates leave the previous state intact.

Full reference (constructor options, every method, canvas and DOM setup, custom algorithms, limits): [docs/API.md](docs/API.md).

## Development

- `npm test` runs the test suite (Node's built-in test runner).
- Serve the repository root over HTTP and open [test/playground.html](test/playground.html) for the multi-instance browser playground and its basic test button. Custom algorithm modules must default-export an instance or class with `findPath(problem)`.
- Source layout: `src/core` (router and state), `src/algorithms` (routing algorithms and the plug-in contract), `src/utils`.