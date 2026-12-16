import { test } from 'node:test';
import assert from 'node:assert/strict';
import GraphRouter, { RoutingAlgorithm, AStarAlgo, RouterError, ErrorCode } from '../src/index.js';

const DEFAULT_GRAPH = { scrollWidth: 1000, scrollHeight: 800 };

function createRouter(options = {}) {
    return new GraphRouter({ graphDimensions: DEFAULT_GRAPH, ...options });
}

function addNodeAt(router, name, x, y, width = 40, height = 40) {
    return router.addNode(4, { x, y, width, height }, name).nodeId;
}

function connect(router, outgoingNodeId, incomingNodeId) {
    let turnPoints = router.getConnLinePath({ outgoingNodeId, incomingNodeId });
    return router.addConnLine({ outgoingNodeId, incomingNodeId, turnPoints });
}

function isAxisAligned(points) {
    return points.slice(1).every((point, i) => point.x === points[i].x || point.y === points[i].y);
}

function hasRedundantPoints(points) {
    return points.slice(1).some((point, i) => point.x === points[i].x && point.y === points[i].y)
        || points.slice(1, -1).some((point, i) =>
            (points[i].x === point.x && point.x === points[i + 2].x) || (points[i].y === point.y && point.y === points[i + 2].y));
}

function passesThroughRectangle(points, rectangle) {
    for (let i = 0; i < points.length - 1; i++) {
        let minX = Math.min(points[i].x, points[i + 1].x);
        let maxX = Math.max(points[i].x, points[i + 1].x);
        let minY = Math.min(points[i].y, points[i + 1].y);
        let maxY = Math.max(points[i].y, points[i + 1].y);
        if (maxX > rectangle.x && minX < rectangle.x + rectangle.width && maxY > rectangle.y && minY < rectangle.y + rectangle.height) {
            return true;
        }
    }
    return false;
}

test('path is axis-aligned, clean, and ends exactly on the node centers', () => {
    let layouts = [
        [[50, 53, 100, 61], [400, 301, 100, 61]],
        [[50, 50, 40, 40], [600, 500, 40, 40]],
        [[603, 500, 41, 43], [53, 57, 40, 40]],
        [[50, 301, 40, 40], [600, 301, 40, 40]],
        [[301, 50, 40, 40], [301, 600, 40, 40]],
        [[50, 50, 33, 33], [57, 300, 33, 33]],
    ];

    for (let [firstRect, secondRect] of layouts) {
        let router = createRouter();
        let firstNodeId = addNodeAt(router, 'A', ...firstRect);
        let secondNodeId = addNodeAt(router, 'B', ...secondRect);

        let points = router.getConnLinePath({ outgoingNodeId: firstNodeId, incomingNodeId: secondNodeId });

        assert.ok(isAxisAligned(points), `not axis-aligned: ${JSON.stringify(points)}`);
        assert.ok(!hasRedundantPoints(points), `redundant points: ${JSON.stringify(points)}`);
        assert.deepEqual([points[0].x, points[0].y, points[0].direction], [firstRect[0] + firstRect[2] / 2, firstRect[1] + firstRect[3] / 2, 'start']);
        let last = points[points.length - 1];
        assert.deepEqual([last.x, last.y, last.direction], [secondRect[0] + secondRect[2] / 2, secondRect[1] + secondRect[3] / 2, 'end']);
    }
});

test('unobstructed diagonal route is a single L (minimum bends)', () => {
    let router = createRouter();
    let firstNodeId = addNodeAt(router, 'A', 50, 50);
    let secondNodeId = addNodeAt(router, 'B', 600, 500);

    let points = router.getConnLinePath({ outgoingNodeId: firstNodeId, incomingNodeId: secondNodeId });

    assert.equal(points.length, 3);
});

test('path goes around a node placed in the way', () => {
    let router = createRouter();
    let firstNodeId = addNodeAt(router, 'A', 50, 300);
    addNodeAt(router, 'C', 300, 290, 60, 60);
    let secondNodeId = addNodeAt(router, 'B', 600, 300);

    let points = router.getConnLinePath({ outgoingNodeId: firstNodeId, incomingNodeId: secondNodeId });

    assert.ok(!passesThroughRectangle(points, { x: 300, y: 290, width: 60, height: 60 }));
});

test('path never crosses a node body that sits inside an endpoint buffer zone', () => {
    let router = createRouter();
    let firstNodeId = addNodeAt(router, 'A', 100, 100, 60, 60);
    addNodeAt(router, 'C', 175, 100);
    let secondNodeId = addNodeAt(router, 'B', 600, 500);

    let points = router.getConnLinePath({ outgoingNodeId: firstNodeId, incomingNodeId: secondNodeId });

    assert.ok(!passesThroughRectangle(points, { x: 175, y: 100, width: 40, height: 40 }));
});

test('unreachable target throws instead of hanging', () => {
    let router = createRouter();
    let firstNodeId = addNodeAt(router, 'A', 50, 300);
    let secondNodeId = addNodeAt(router, 'B', 800, 300);
    for (let y = 0; y < 800; y += 50) {
        addNodeAt(router, `Wall${y}`, 400, y, 40, 50);
    }

    assert.throws(() => router.getConnLinePath({ outgoingNodeId: firstNodeId, incomingNodeId: secondNodeId }), /No path found/);
});

test('a node cannot be connected to itself', () => {
    let router = createRouter();
    let nodeId = addNodeAt(router, 'A', 50, 300);

    assert.throws(() => router.getConnLinePath({ firstNodeId: nodeId, secondNodeId: nodeId }), /itself/);
    assert.throws(() => router.addConnLine({ firstNodeId: nodeId, secondNodeId: nodeId, turnPoints: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }), /itself/);
});

test('overlapping nodes are rejected on add and on move, leaving state unchanged', () => {
    let router = createRouter();
    addNodeAt(router, 'A', 50, 50, 100, 100);
    let movableNodeId = addNodeAt(router, 'B', 500, 500, 100, 100);

    assert.throws(() => addNodeAt(router, 'C', 60, 60, 100, 100), /overlaps/);
    assert.equal(router.nodeList['Routernode-C'], undefined);

    assert.throws(() => router.updateNodePosition(movableNodeId, 60, 60), /overlaps/);
    assert.deepEqual([router.nodeList[movableNodeId].xPosition, router.nodeList[movableNodeId].yPosition], [500, 500]);
});

test('addNode that makes a reroute impossible is rolled back', () => {
    let router = createRouter({ graphDimensions: { scrollWidth: 300, scrollHeight: 100 } });
    let firstNodeId = addNodeAt(router, 'A', 10, 40, 20, 20);
    let secondNodeId = addNodeAt(router, 'B', 260, 40, 20, 20);
    let connLineId = connect(router, firstNodeId, secondNodeId);
    let turnPointsBefore = JSON.parse(JSON.stringify(router.connLineList[connLineId].turnPoints));

    assert.throws(() => router.addNode(4, { x: 140, y: 0, width: 20, height: 100 }, 'Wall'), /No path found/);

    assert.equal(router.nodeList['Routernode-Wall'], undefined);
    assert.deepEqual(router.connLineList[connLineId].turnPoints, turnPointsBefore);
});

test('updateNodePosition that makes a reroute impossible restores the node and lines', () => {
    let router = createRouter({ graphDimensions: { scrollWidth: 300, scrollHeight: 100 } });
    let firstNodeId = addNodeAt(router, 'A', 10, 40, 20, 20);
    let secondNodeId = addNodeAt(router, 'B', 100, 40, 20, 20);
    let wallNodeId = addNodeAt(router, 'Wall', 250, 0, 20, 100);
    let connLineId = connect(router, firstNodeId, secondNodeId);
    let turnPointsBefore = JSON.parse(JSON.stringify(router.connLineList[connLineId].turnPoints));

    assert.throws(() => router.updateNodePosition(wallNodeId, 60, 0), /No path found/);

    assert.deepEqual([router.nodeList[wallNodeId].xPosition, router.nodeList[wallNodeId].yPosition], [250, 0]);
    assert.deepEqual(router.connLineList[connLineId].turnPoints, turnPointsBefore);
});

test('moving a node reroutes its own lines and returns them', () => {
    let router = createRouter();
    let firstNodeId = addNodeAt(router, 'A', 50, 50);
    let secondNodeId = addNodeAt(router, 'B', 500, 500);
    let connLineId = connect(router, firstNodeId, secondNodeId);

    let { updatedConnLines } = router.updateNodePosition(secondNodeId, 700, 300);

    assert.deepEqual(Object.keys(updatedConnLines), [connLineId]);
    assert.deepEqual(router.connLineList[connLineId].turnPoints, updatedConnLines[connLineId]);
    let last = updatedConnLines[connLineId].at(-1);
    assert.deepEqual([last.x, last.y], [720, 320]);
});

test('adding a node onto an existing line reroutes that line around it', () => {
    let router = createRouter();
    let firstNodeId = addNodeAt(router, 'A', 50, 300);
    let secondNodeId = addNodeAt(router, 'B', 600, 300);
    let connLineId = connect(router, firstNodeId, secondNodeId);

    let { updatedConnLines } = router.addNode(4, { x: 300, y: 290, width: 60, height: 60 }, 'C');

    assert.deepEqual(Object.keys(updatedConnLines), [connLineId]);
    assert.ok(!passesThroughRectangle(updatedConnLines[connLineId], { x: 300, y: 290, width: 60, height: 60 }));
});

test('autoUpdateConnLine=false returns affected conn line ids as an array from both add and move', () => {
    let router = createRouter({ autoUpdateConnLine: false });
    let firstNodeId = addNodeAt(router, 'A', 50, 300);
    let secondNodeId = addNodeAt(router, 'B', 600, 300);
    let connLineId = connect(router, firstNodeId, secondNodeId);

    let addResult = router.addNode(4, { x: 300, y: 290, width: 60, height: 60 }, 'C');
    let moveResult = router.updateNodePosition(secondNodeId, 600, 400);

    assert.deepEqual(addResult.updatedConnLines, [connLineId]);
    assert.deepEqual(moveResult.updatedConnLines, [connLineId]);
});

test('conn line ids stay unique after a removal', () => {
    let router = createRouter();
    let firstNodeId = addNodeAt(router, 'A', 50, 50);
    let secondNodeId = addNodeAt(router, 'B', 500, 500);
    let removedConnLineId = connect(router, firstNodeId, secondNodeId);
    let keptConnLineId = connect(router, firstNodeId, secondNodeId);

    router.removeConnLine({ connLineId: removedConnLineId });
    let newConnLineId = connect(router, firstNodeId, secondNodeId);

    assert.equal(new Set([removedConnLineId, keptConnLineId, newConnLineId]).size, 3);
});

test('relations: query, remove by id and by node pair, removeNode snapshot', () => {
    let router = createRouter();
    let a = addNodeAt(router, 'A', 50, 50);
    let b = addNodeAt(router, 'B', 500, 500);
    let c = addNodeAt(router, 'C', 50, 600);
    let connAB = connect(router, a, b);
    let connCA = connect(router, c, a);

    assert.ok(router.haveRelation(a, b));
    assert.ok(!router.haveRelation(b, c));
    assert.deepEqual(router.getRelatedNodes(connAB), { outgoingNodeId: a, incomingNodeId: b });
    assert.deepEqual(router.getAllRelations(a), { incoming: { [connCA]: c }, outgoing: { [connAB]: b }, Bidirectional: {} });

    assert.deepEqual(router.removeConnLine({ nodeId1: a, nodeId2: b }), { outgoingNodeId: a, incomingNodeId: b });
    assert.ok(!router.haveRelation(a, b));

    let snapshot = router.removeNode(a);
    assert.deepEqual(snapshot.incoming, { [connCA]: c });
    assert.equal(router.nodeList[a], undefined);
    assert.deepEqual(router.connLineList, {});
    assert.equal(router.nodeList[c].connLines.size, 0);
});

test('bidirectional lines are reported as Bidirectional', () => {
    let router = createRouter();
    let a = addNodeAt(router, 'A', 50, 50);
    let b = addNodeAt(router, 'B', 500, 500);
    let connLineId = router.addConnLine({ firstNodeId: a, secondNodeId: b, turnPoints: router.getConnLinePath({ firstNodeId: a, secondNodeId: b }) });

    assert.deepEqual(router.getRelatedNodes(connLineId), { nodeId1: a, nodeId2: b });
    assert.deepEqual(router.getAllRelations(b).Bidirectional, { [connLineId]: a });
});

test('clearRouter empties all state and resets id counters', () => {
    let router = createRouter();
    let a = addNodeAt(router, 'A', 50, 50);
    let b = addNodeAt(router, 'B', 500, 500);
    connect(router, a, b);

    router.clearRouter();

    assert.deepEqual(router.nodeList, {});
    assert.deepEqual(router.connLineList, {});
    assert.equal(router.addNode(4, { x: 10, y: 10, width: 20, height: 20 }).nodeId, 'Routernode-1');
});

test('updateNodeConnLine reroutes every line of a node', () => {
    let router = createRouter();
    let a = addNodeAt(router, 'A', 50, 50);
    let b = addNodeAt(router, 'B', 500, 500);
    let c = addNodeAt(router, 'C', 50, 600);
    let connAB = connect(router, a, b);
    let connAC = connect(router, a, c);

    assert.deepEqual(Object.keys(router.updateNodeConnLine(a)).sort(), [connAB, connAC].sort());
});

test('allowIntersections=false: a line reroutes past its own old path and a node can host a second line', () => {
    let router = createRouter({ allowIntersections: false });
    let a = addNodeAt(router, 'A', 50, 300);
    let b = addNodeAt(router, 'B', 600, 300);
    let d = addNodeAt(router, 'D', 600, 600);
    let connAB = connect(router, a, b);

    let reroutedPoints = router.updateConnLine(connAB, false);
    let secondLinePoints = router.getConnLinePath({ outgoingNodeId: a, incomingNodeId: d });

    assert.equal(reroutedPoints.length, 2);
    assert.ok(isAxisAligned(secondLinePoints));
});

test('screen coordinates are converted to graph coordinates using scroll and offset', () => {
    let router = new GraphRouter({ graphDimensions: { left: 100, top: 50, scrollLeft: 20, scrollTop: 10, scrollWidth: 1000, scrollHeight: 800 } });

    let { nodeId } = router.addNode(4, { x: 200, y: 150, width: 40, height: 40 });

    assert.deepEqual([router.nodeList[nodeId].xPosition, router.nodeList[nodeId].yPosition], [120, 110]);
});

test('invalid input is rejected', () => {
    assert.throws(() => new GraphRouter({}), /graph/);
    assert.throws(() => createRouter({ gridSize: 0 }), /gridSize/);
    assert.throws(() => createRouter({ bendPenalty: -1 }), /bendPenalty/);

    let router = createRouter();
    assert.throws(() => router.addNode(3, { x: 0, y: 0, width: 10, height: 10 }), /rectangular/);
    assert.throws(() => router.addNode(4, { x: 0, y: 0, width: 0, height: 10 }), /positive/);
    assert.throws(() => router.addNode(4, { x: 990, y: 0, width: 40, height: 10 }), /exceeds graph bounds/);
    addNodeAt(router, 'A', 50, 50);
    assert.throws(() => addNodeAt(router, 'A', 300, 300), /already exists/);
    assert.throws(() => router.addConnLine({ firstNodeId: 'Routernode-A', secondNodeId: 'Routernode-Missing', turnPoints: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }), /do not exist/);
});

test('addConnLine validates and copies turn points', () => {
    let router = createRouter();
    let a = addNodeAt(router, 'A', 50, 50);
    let b = addNodeAt(router, 'B', 500, 500);

    assert.throws(() => router.addConnLine({ firstNodeId: a, secondNodeId: b, turnPoints: [{ x: 0, y: 0 }] }), /at least two/);
    assert.throws(() => router.addConnLine({ firstNodeId: a, secondNodeId: b, turnPoints: [{ x: 0, y: 0 }, { x: 'a', y: 1 }] }), /numeric/);

    let turnPoints = router.getConnLinePath({ firstNodeId: a, secondNodeId: b });
    let originalX = turnPoints[0].x;
    let connLineId = router.addConnLine({ firstNodeId: a, secondNodeId: b, turnPoints });
    turnPoints[0].x = 999;
    assert.equal(router.connLineList[connLineId].turnPoints[0].x, originalX);
});

test('routing stays fast on a busy graph', () => {
    let seed = 123456789;
    let nextRandom = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
    let router = new GraphRouter({ graphDimensions: { scrollWidth: 3000, scrollHeight: 2000 } });

    let placed = [];
    for (let i = 0; i < 30; i++) {
        let x, y;
        do {
            x = 40 + Math.floor(nextRandom() * 2800);
            y = 40 + Math.floor(nextRandom() * 1800);
        } while (placed.some(other => Math.abs(other.x - x) < 120 && Math.abs(other.y - y) < 100));
        placed.push({ x, y });
        router.addNode(4, { x, y, width: 80, height: 60 }, `N${i}`);
    }

    let startedAt = Date.now();
    for (let i = 0; i < 40; i++) {
        let first = Math.floor(nextRandom() * 30);
        let second = (first + 1 + Math.floor(nextRandom() * 29)) % 30;
        let points = router.getConnLinePath({ outgoingNodeId: `Routernode-N${first}`, incomingNodeId: `Routernode-N${second}` });
        assert.ok(isAxisAligned(points));
    }

    assert.ok(Date.now() - startedAt < 5000, 'routing 40 paths took too long');
});

class RecordingAlgorithm extends RoutingAlgorithm {
    problems = [];

    findPath(problem) {
        this.problems.push({ ...problem, start: { ...problem.start }, end: { ...problem.end } });
        let points = problem.start.x === problem.end.x || problem.start.y === problem.end.y
            ? [problem.start, problem.end]
            : [problem.start, { x: problem.end.x, y: problem.start.y }, problem.end];
        points[0].direction = 'start';
        points.at(-1).direction = 'end';
        return points;
    }
}

test('a custom algorithm receives the routing problem and its result is used as-is', () => {
    let algorithm = new RecordingAlgorithm();
    let router = createRouter({ algorithm, bufferMargin: 6 });
    let a = addNodeAt(router, 'A', 50, 50);
    let b = addNodeAt(router, 'B', 500, 500);

    let turnPoints = router.getConnLinePath({ outgoingNodeId: a, incomingNodeId: b });

    assert.deepEqual(turnPoints, [{ x: 70, y: 70, direction: 'start' }, { x: 520, y: 70 }, { x: 520, y: 520, direction: 'end' }]);
    assert.deepEqual(algorithm.problems.at(-1), {
        start: { x: 70, y: 70 },
        end: { x: 520, y: 520 },
        startNodeId: a,
        endNodeId: b,
        bounds: { width: 1000, height: 800 },
        bufferMargin: 6,
        nodes: [
            { nodeId: a, x: 50, y: 50, width: 40, height: 40 },
            { nodeId: b, x: 500, y: 500, width: 40, height: 40 },
        ],
        connLines: [],
    });
});

test('existing lines go to the algorithm only when intersections are not allowed, never the line being rerouted', () => {
    let algorithm = new RecordingAlgorithm();
    let router = createRouter({ algorithm, allowIntersections: false });
    let a = addNodeAt(router, 'A', 50, 50);
    let b = addNodeAt(router, 'B', 500, 500);
    let c = addNodeAt(router, 'C', 50, 600);
    let connAB = connect(router, a, b);
    let connAC = connect(router, a, c);

    router.updateConnLine(connAB, false);

    assert.deepEqual(algorithm.problems.at(-1).connLines.map(line => line.connLineId), [connAC]);
});

test('any object with findPath works as an algorithm', () => {
    let router = createRouter({ algorithm: { findPath: ({ start, end }) => [
        { x: start.x, y: start.y, direction: 'start' },
        { x: end.x, y: start.y },
        { x: end.x, y: end.y, direction: 'end' }
    ] } });
    let a = addNodeAt(router, 'A', 50, 50);
    let b = addNodeAt(router, 'B', 500, 500);

    assert.deepEqual(router.getConnLinePath({ outgoingNodeId: a, incomingNodeId: b }), [
        { x: 70, y: 70, direction: 'start' },
        { x: 520, y: 70 },
        { x: 520, y: 520, direction: 'end' }
    ]);
});

test('invalid algorithm settings are rejected', () => {
    assert.throws(() => createRouter({ algorithm: {} }), /findPath/);
    assert.throws(() => createRouter({ algorithm: new AStarAlgo(), gridSize: 4 }), /custom algorithm/);
    assert.throws(() => new RoutingAlgorithm().findPath({}), /must implement findPath/);
});

test('an algorithm failure during a reroute rolls the router back', () => {
    let shouldFail = false;
    let router = createRouter({
        algorithm: {
            findPath: ({ start, end }) => {
                if (shouldFail) throw new Error('No path found to the target cell.');
                return [{ x: start.x, y: start.y, direction: 'start' }, { x: end.x, y: end.y, direction: 'end' }];
            }
        }
    });
    let a = addNodeAt(router, 'A', 50, 300);
    let b = addNodeAt(router, 'B', 600, 300);
    connect(router, a, b);

    shouldFail = true;

    assert.throws(() => addNodeAt(router, 'C', 300, 290, 60, 60), /No path found/);
    assert.deepEqual(Object.keys(router.nodeList), [a, b]);
});

test('public APIs reject malformed options, dimensions, flags, and non-finite moves', () => {
    assert.throws(() => new GraphRouter({ graphDimensions: 42 }), /graph dimension object/);
    assert.throws(() => createRouter({ graphDimensions: { scrollWidth: 0, scrollHeight: 800 } }), /positive/);
    assert.throws(() => createRouter({ graphDimensions: { scrollWidth: 1000, scrollHeight: NaN } }), /finite/);
    assert.throws(() => createRouter({ allowIntersections: 1 }), /must be booleans/);
    assert.throws(() => createRouter({ autoUpdateConnLine: 'yes' }), /must be booleans/);
    assert.throws(() => createRouter({ algorithm: null }), /findPath/);
    assert.throws(() => new GraphRouter({ graph: {} }), /DOM element/);

    let router = createRouter();
    let a = addNodeAt(router, 'A', 50, 50);
    let b = addNodeAt(router, 'B', 500, 500);
    assert.throws(() => router.addNode(4, null), /dimensions/);
    assert.throws(() => router.updateNodePosition(a, NaN, 100), /finite numbers/);
    assert.deepEqual([router.nodeList[a].xPosition, router.nodeList[a].yPosition], [50, 50]);
    assert.throws(() => router.updateNodePosition({}, 100, 100), /Node id/);
    assert.throws(() => router.getConnLinePath(null), /options/);
    assert.throws(() => router.addConnLine(null), /options/);
    assert.throws(() => router.removeConnLine(null), /options/);
    assert.throws(() => router.haveRelation(a, 'Routernode-Missing'), /does not exist/);

    let validPath = router.getConnLinePath({ outgoingNodeId: a, incomingNodeId: b });
    assert.throws(() => router.addConnLine({ outgoingNodeId: a, incomingNodeId: b, lineWidth: 0, turnPoints: validPath }), /lineWidth/);
    assert.throws(() => router.addConnLine({ outgoingNodeId: a, incomingNodeId: b, turnPoints: [{ x: 70, y: 70 }, { x: 520, y: 520 }] }), /axis-aligned/);
    let connLineId = router.addConnLine({ outgoingNodeId: a, incomingNodeId: b, turnPoints: validPath });
    assert.throws(() => router.updateConnLine(connLineId, 'yes'), /boolean/);
    assert.throws(() => router.updateConnLineList(null), /must be provided/);
    assert.throws(() => router.updateConnLine(''), /non-empty string/);
    assert.throws(() => router.updateConnLineList(['missing-line']), /does not exist/);
});

test('custom algorithm output is checked against the route contract', () => {
    let a = 'Routernode-A';
    let b = 'Routernode-B';
    let invalidRoutes = [
        () => [{ x: 70, y: 70, direction: 'start' }, { x: 520, y: 520, direction: 'end' }],
        () => [{ x: 70, y: 70, direction: 'start' }, { x: 520, y: 70 }, { x: 520, y: 520 }],
        () => [{ x: 70, y: 70, direction: 'start' }, { x: 520, y: 70 }, { x: 520, y: 520, direction: 'end' }, { x: 520, y: 520, direction: 'end' }],
        () => [{ x: 70, y: 70, direction: 'start' }, { x: Infinity, y: 70 }, { x: 520, y: 520, direction: 'end' }],
        () => [{ x: 71, y: 70, direction: 'start' }, { x: 520, y: 70 }, { x: 520, y: 520, direction: 'end' }],
    ];

    for (let createInvalidRoute of invalidRoutes) {
        let router = createRouter({ algorithm: { findPath: () => createInvalidRoute() } });
        addNodeAt(router, 'A', 50, 50);
        addNodeAt(router, 'B', 500, 500);
        assert.throws(() => router.getConnLinePath({ firstNodeId: a, secondNodeId: b }));
    }
});

test('exported A* validates direct routing problems', () => {
    let algorithm = new AStarAlgo();
    assert.throws(() => algorithm.findPath(null), /must be an object/);
    assert.throws(() => algorithm.findPath({}), /start and end/);

    let problem = {
        start: { x: 50, y: 50 },
        end: { x: 200, y: 50 },
        bounds: { width: 300, height: 100 },
        startNodeId: 'A',
        endNodeId: 'B',
        bufferMargin: 0,
        nodes: [
            { nodeId: 'A', x: 40, y: 40, width: 20, height: 20 },
            { nodeId: 'B', x: 190, y: 40, width: 20, height: 20 },
        ],
        connLines: [{ connLineId: 'line', lineWidth: 1, turnPoints: [{ x: 60, y: 50 }, { x: 120, y: 60 }, { x: 200, y: 50 }] }],
    };
    assert.throws(() => algorithm.findPath(problem), /valid ids, widths and turn points/);
});

test('router logs are silent by default and emit lifecycle messages only in debug mode', () => {
    let originalLog = console.log;
    let output = [];
    console.log = (...args) => output.push(args.join(' '));

    try {
        let quietRouter = createRouter();
        let quietA = addNodeAt(quietRouter, 'QuietA', 50, 50);
        let quietB = addNodeAt(quietRouter, 'QuietB', 500, 500);
        let quietLine = connect(quietRouter, quietA, quietB);
        quietRouter.removeConnLine({ connLineId: quietLine });
        assert.deepEqual(output, []);

        let debugRouter = createRouter({ debug: true });
        let a = addNodeAt(debugRouter, 'DebugA', 50, 50);
        let b = addNodeAt(debugRouter, 'DebugB', 500, 500);
        let line = connect(debugRouter, a, b);
        debugRouter.updateConnLine(line);
        debugRouter.removeConnLine({ connLineId: line });
        debugRouter.clearRouter();
    } finally {
        console.log = originalLog;
    }

    assert.ok(output.some(message => message.startsWith('Node added:')));
    assert.ok(output.some(message => message.startsWith('Connection line added:')));
    assert.ok(output.some(message => message.startsWith('Connection line updated:')));
    assert.ok(output.some(message => message.startsWith('Connection line removed:')));
    assert.ok(output.includes('Router cleared.'));
});

test('errors carry a typed code', () => {
    let router = createRouter();
    let a = addNodeAt(router, 'A', 50, 50, 100, 100);
    let b = addNodeAt(router, 'B', 500, 500);
    let expectCode = (action, code) => assert.throws(action, error => error instanceof RouterError && error.code === code);

    expectCode(() => addNodeAt(router, 'C', 60, 60, 100, 100), ErrorCode.NODE_OVERLAP);
    expectCode(() => addNodeAt(router, 'D', 990, 0, 40, 10), ErrorCode.OUT_OF_BOUNDS);
    expectCode(() => addNodeAt(router, 'A', 300, 300), ErrorCode.DUPLICATE_ID);
    expectCode(() => router.addNode(3, { x: 0, y: 0, width: 10, height: 10 }), ErrorCode.UNSUPPORTED_SHAPE);
    expectCode(() => router.addNode(4, null), ErrorCode.INVALID_ARGUMENT);
    expectCode(() => router.getConnLinePath({ firstNodeId: a, secondNodeId: a }), ErrorCode.SELF_CONNECTION);
    expectCode(() => router.getConnLinePath({ firstNodeId: a, secondNodeId: 'Routernode-Missing' }), ErrorCode.NODE_NOT_FOUND);
    expectCode(() => router.updateConnLine('missing-line'), ErrorCode.CONN_LINE_NOT_FOUND);
    expectCode(() => router.addConnLine({ firstNodeId: a, secondNodeId: b, turnPoints: [{ x: 0, y: 0 }] }), ErrorCode.INVALID_ROUTE);
    expectCode(() => new GraphRouter({}), ErrorCode.INVALID_ARGUMENT);
    expectCode(() => createRouter({ gridSize: 0 }), ErrorCode.INVALID_ARGUMENT);
});

test('no-path failures are coded, and other algorithm failures are wrapped', () => {
    let wallRouter = createRouter();
    let first = addNodeAt(wallRouter, 'A', 50, 300);
    let second = addNodeAt(wallRouter, 'B', 800, 300);
    for (let y = 0; y < 800; y += 50) {
        addNodeAt(wallRouter, `Wall${y}`, 400, y, 40, 50);
    }
    assert.throws(() => wallRouter.getConnLinePath({ firstNodeId: first, secondNodeId: second }), error => error.code === ErrorCode.NO_PATH);

    let failure = new Error('boom');
    let customRouter = createRouter({ algorithm: { findPath: () => { throw failure; } } });
    let a = addNodeAt(customRouter, 'A', 50, 50);
    let b = addNodeAt(customRouter, 'B', 500, 500);
    assert.throws(() => customRouter.getConnLinePath({ firstNodeId: a, secondNodeId: b }),
        error => error.code === ErrorCode.ALGORITHM_ERROR && error.message === 'boom' && error.cause === failure);
});

test('read accessors return copies of nodes and conn lines', () => {
    let router = createRouter();
    let a = addNodeAt(router, 'A', 50, 50, 40, 20);
    let b = addNodeAt(router, 'B', 500, 500);
    let connLineId = connect(router, a, b);

    let node = router.getNode(a);
    assert.deepEqual(node, { nodeId: a, x: 50, y: 50, width: 40, height: 20, connLineIds: [connLineId] });
    node.x = 999;
    node.connLineIds.push('x');
    assert.equal(router.getNode(a).x, 50);
    assert.deepEqual(router.getNode(a).connLineIds, [connLineId]);

    let connLine = router.getConnLine(connLineId);
    assert.deepEqual(connLine, {
        connLineId,
        firstNodeId: a,
        secondNodeId: b,
        lineWidth: 1,
        isUniDirectional: true,
        turnPoints: router.connLineList[connLineId].turnPoints
    });
    connLine.turnPoints[0].x = 999;
    assert.notEqual(router.connLineList[connLineId].turnPoints[0].x, 999);

    assert.deepEqual(router.getAllNodes().map(item => item.nodeId), [a, b]);
    assert.deepEqual(router.getAllConnLines().map(item => item.connLineId), [connLineId]);

    assert.throws(() => router.getNode('Routernode-Missing'), error => error.code === ErrorCode.NODE_NOT_FOUND);
    assert.throws(() => router.getConnLine('missing-line'), error => error.code === ErrorCode.CONN_LINE_NOT_FOUND);
});
