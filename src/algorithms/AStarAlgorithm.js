import { RoutingAlgorithm } from './RoutingAlgorithm.js';
import { PriorityQueue } from '../utils/BinaryPriorityQueue.js';
import { buildNodeObstacleGrid, buildConnLineObstacleGrid, addNodeObstacle, removeNodeObstacle, createCellBlockedCheck, buildTurnPoints } from './GridHelpers.js';
import { RouterError, ErrorCode } from '../utils/RouterError.js';

const MOVES = [
    { direction: 'down', colStep: 0, rowStep: 1 },
    { direction: 'up', colStep: 0, rowStep: -1 },
    { direction: 'right', colStep: 1, rowStep: 0 },
    { direction: 'left', colStep: -1, rowStep: 0 },
];

const OPPOSITE_DIRECTION = { down: 'up', up: 'down', left: 'right', right: 'left' };

// Grid-based A* router. A search state is a cell plus the direction it was entered in, so bends are priced correctly.
class AStarAlgo extends RoutingAlgorithm {

    gridSize;
    gridCost;
    bendPenalty;
    nodeObstacleGrid;
    nodeObstacleCells;
    cachedNodeSnapshots;
    cachedGridSize;
    cachedBufferMargin;

    constructor({ gridSize = 8, gridCost = 1, bendPenalty = 50 } = {}) {
        super();

        if (!Number.isFinite(gridSize) || gridSize <= 0) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "gridSize must be a positive number.");
        }
        if (!Number.isFinite(gridCost) || gridCost <= 0) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "gridCost must be a positive number.");
        }
        if (!Number.isFinite(bendPenalty) || bendPenalty < 0) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "bendPenalty must be a number that is zero or more.");
        }

        this.gridSize = gridSize;
        this.gridCost = gridCost;
        this.bendPenalty = bendPenalty;
    }

    findPath(problem) {
        this._validateProblem(problem);
        let { start, end, bounds, startNodeId, endNodeId } = problem;

        let totalCols = Math.ceil(bounds.width / this.gridSize);
        let totalRows = Math.ceil(bounds.height / this.gridSize);

        let nodeObstacleGrid = this._getNodeObstacleGrid(problem);
        let connLineObstacleGrid = buildConnLineObstacleGrid(problem, this.gridSize);
        let isCellBlocked = createCellBlockedCheck(nodeObstacleGrid, totalCols, totalRows, startNodeId, endNodeId, connLineObstacleGrid);

        let cellPath = this._searchCellPath({
            startCol: Math.floor(start.x / this.gridSize),
            startRow: Math.floor(start.y / this.gridSize),
            endCol: Math.floor(end.x / this.gridSize),
            endRow: Math.floor(end.y / this.gridSize),
            isCellBlocked
        });

        return buildTurnPoints(cellPath, start, end, this.gridSize);
    }

    _getNodeObstacleGrid(problem) {
        let nodeIds = new Set(problem.nodes.map(node => node.nodeId));
        if (nodeIds.size !== problem.nodes.length) {
            return buildNodeObstacleGrid(problem.nodes, problem.bufferMargin, this.gridSize).obstacleGrid;
        }

        if (!this.nodeObstacleGrid || this.cachedGridSize !== this.gridSize || this.cachedBufferMargin !== problem.bufferMargin) {
            let cache = buildNodeObstacleGrid(problem.nodes, problem.bufferMargin, this.gridSize);
            this.nodeObstacleGrid = cache.obstacleGrid;
            this.nodeObstacleCells = cache.nodeObstacleCells;
            this.cachedNodeSnapshots = this._createNodeSnapshots(problem.nodes);
            this.cachedGridSize = this.gridSize;
            this.cachedBufferMargin = problem.bufferMargin;
        }

        let currentNodes = new Map(problem.nodes.map(node => [node.nodeId, node]));
        for (let nodeId of this.cachedNodeSnapshots.keys()) {
            if (!currentNodes.has(nodeId)) {
                removeNodeObstacle(nodeId, this.nodeObstacleGrid, this.nodeObstacleCells);
                this.cachedNodeSnapshots.delete(nodeId);
            }
        }

        for (let node of problem.nodes) {
            let previous = this.cachedNodeSnapshots.get(node.nodeId);
            let hasChanged = !previous || previous.x !== node.x || previous.y !== node.y
                || previous.width !== node.width || previous.height !== node.height;
            if (!hasChanged) continue;

            if (previous) {
                removeNodeObstacle(node.nodeId, this.nodeObstacleGrid, this.nodeObstacleCells);
            }
            addNodeObstacle(node, problem.bufferMargin, this.gridSize, this.nodeObstacleGrid, this.nodeObstacleCells);
            this.cachedNodeSnapshots.set(node.nodeId, {
                x: node.x,
                y: node.y,
                width: node.width,
                height: node.height
            });
        }

        return this.nodeObstacleGrid;
    }

    _createNodeSnapshots(nodes) {
        return new Map(nodes.map(node => [node.nodeId, {
            x: node.x,
            y: node.y,
            width: node.width,
            height: node.height
        }]));
    }

    _validateProblem(problem) {
        if (!problem || typeof problem !== 'object' || Array.isArray(problem)) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Routing problem must be an object.");
        }

        let { start, end, bounds, startNodeId, endNodeId, bufferMargin, nodes, connLines } = problem;
        let isPoint = point => point && typeof point === 'object' && Number.isFinite(point.x) && Number.isFinite(point.y);

        if (!isPoint(start) || !isPoint(end)) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Routing problem start and end must have finite numeric coordinates.");
        }
        if (!bounds || !Number.isFinite(bounds.width) || !Number.isFinite(bounds.height) || bounds.width <= 0 || bounds.height <= 0) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Routing problem bounds must have positive finite width and height.");
        }
        if (typeof startNodeId !== 'string' || startNodeId.length === 0 || typeof endNodeId !== 'string' || endNodeId.length === 0) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Routing problem endpoint node ids must be non-empty strings.");
        }
        if (!Number.isFinite(bufferMargin) || bufferMargin < 0) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Routing problem bufferMargin must be a finite number that is zero or more.");
        }
        if (start.x < 0 || start.y < 0 || end.x < 0 || end.y < 0 || start.x >= bounds.width || end.x >= bounds.width || start.y >= bounds.height || end.y >= bounds.height) {
            throw new RouterError(ErrorCode.OUT_OF_BOUNDS, "Routing problem endpoints must lie inside its bounds.");
        }
        if (!Array.isArray(nodes) || !nodes.every(node =>
            node && typeof node.nodeId === 'string' && node.nodeId.length > 0
            && Number.isFinite(node.x) && Number.isFinite(node.y)
            && Number.isFinite(node.width) && Number.isFinite(node.height)
            && node.x >= 0 && node.y >= 0 && node.width > 0 && node.height > 0
            && node.x + node.width <= bounds.width && node.y + node.height <= bounds.height
        )) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Routing problem nodes must be valid rectangles inside its bounds.");
        }
        if (!nodes.some(node => node.nodeId === startNodeId) || !nodes.some(node => node.nodeId === endNodeId)) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Routing problem must include both endpoint nodes.");
        }
        if (!Array.isArray(connLines) || !connLines.every(connLine => {
            if (!connLine || typeof connLine.connLineId !== 'string' || connLine.connLineId.length === 0
                || !Number.isFinite(connLine.lineWidth) || connLine.lineWidth <= 0
                || !Array.isArray(connLine.turnPoints) || connLine.turnPoints.length < 2
                || !connLine.turnPoints.every(isPoint)) {
                return false;
            }

            return connLine.turnPoints.slice(1).every((point, index) => {
                let previous = connLine.turnPoints[index];
                return point.x === previous.x || point.y === previous.y;
            });
        })) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Routing problem connLines must contain valid ids, widths and turn points.");
        }
    }

    // Returns the cells from the start cell to the end cell, each as { col, row, direction }.
    _searchCellPath({ startCol, startRow, endCol, endRow, isCellBlocked }) {

        if (startCol === endCol && startRow === endRow) {
            throw new RouterError(ErrorCode.NO_PATH, "No path found to the target cell.");
        }

        let openSet = new PriorityQueue();
        let closedSet = new Map();

        let startState = { key: this._getStateKey(startCol, startRow, undefined), col: startCol, row: startRow, direction: undefined, gn: 0, parent: undefined };
        openSet.enqueue(startState.key, 0, startState, 0);

        let endState = undefined;
        while (!openSet.isEmpty()) {
            let current = openSet.dequeue();

            if (closedSet.has(current.key)) continue;
            closedSet.set(current.key, current);

            if (current.col === endCol && current.row === endRow) {
                endState = current;
                break;
            }

            for (let move of MOVES) {
                if (move.direction === OPPOSITE_DIRECTION[current.direction]) continue;

                let col = current.col + move.colStep;
                let row = current.row + move.rowStep;

                // The start cell is never re-entered, so a path cannot loop back through it.
                if (col === startCol && row === startRow) continue;
                if (isCellBlocked(col, row)) continue;

                let key = this._getStateKey(col, row, move.direction);
                if (closedSet.has(key)) continue;

                let isBending = current.direction !== undefined && current.direction !== move.direction;
                let gn = current.gn + this.gridCost + (isBending ? this.bendPenalty : 0);
                let heuristic = this._calculateHeuristic(col, row, endCol, endRow);
                let fn = gn + heuristic;

                let existingState = openSet.getNode(key);
                if (existingState && existingState.gn <= gn) continue;

                let state = { key, col, row, direction: move.direction, gn, parent: current.key };
                openSet.enqueue(key, fn, state, heuristic);
            }
        }

        if (!endState) {
            throw new RouterError(ErrorCode.NO_PATH, "No path found to the target cell.");
        }

        return this._getCellPath(endState, closedSet);
    }

    _getStateKey(col, row, direction) {
        return `${col},${row},${direction}`;
    }

    // Manhattan distance in cells, priced like a move so it never overestimates the remaining cost.
    _calculateHeuristic(col, row, endCol, endRow) {
        return (Math.abs(col - endCol) + Math.abs(row - endRow)) * this.gridCost;
    }

    _getCellPath(endState, closedSet) {
        let cellPath = [];
        let current = endState;

        while (current) {
            cellPath.push({ col: current.col, row: current.row, direction: current.direction });
            current = current.parent === undefined ? undefined : closedSet.get(current.parent);
        }

        return cellPath.reverse();
    }

}

export { AStarAlgo };
