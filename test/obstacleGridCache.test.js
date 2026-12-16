import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AStarAlgo } from '../src/index.js';

test('A* incrementally updates cached node obstacles when nodes move, appear, and disappear', () => {
    let algorithm = new AStarAlgo({ gridSize: 10 });
    let nodes = [
        { nodeId: 'A', x: 10, y: 10, width: 10, height: 10 },
        { nodeId: 'B', x: 50, y: 10, width: 10, height: 10 }
    ];
    let problem = { nodes, bufferMargin: 0 };
    let obstacleGrid = algorithm._getNodeObstacleGrid(problem);

    assert.strictEqual(algorithm._getNodeObstacleGrid(problem), obstacleGrid);
    assert.ok(obstacleGrid.get('5,1').has('body:B'));

    nodes[1].x = 80;
    assert.strictEqual(algorithm._getNodeObstacleGrid(problem), obstacleGrid);
    assert.equal(obstacleGrid.has('5,1'), false);
    assert.ok(obstacleGrid.get('8,1').has('body:B'));

    nodes.push({ nodeId: 'C', x: 120, y: 10, width: 10, height: 10 });
    algorithm._getNodeObstacleGrid(problem);
    assert.ok(obstacleGrid.get('12,1').has('body:C'));

    nodes.splice(1, 1);
    algorithm._getNodeObstacleGrid(problem);
    assert.equal(obstacleGrid.has('8,1'), false);

    let rebuiltGrid = algorithm._getNodeObstacleGrid({ nodes, bufferMargin: 5 });
    assert.notStrictEqual(rebuiltGrid, obstacleGrid);
    assert.ok(rebuiltGrid.get('0,0').has('node:A'));
});
