// Grid helpers shared by grid-based routing algorithms (A*, Dijkstra, ...).

// Obstacle sources: a node body is solid, a node buffer (body plus bufferMargin) is soft.
const BODY_PREFIX = 'body:';
const BUFFER_PREFIX = 'node:';

function cellToPoint(col, row, gridSize) {
    return {
        x: col * gridSize + gridSize / 2,
        y: row * gridSize + gridSize / 2
    };
}

// Map<"col,row", Set<sourceId>> built from the routing problem.
function getGridCellKeys(fromX, fromY, toX, toY, gridSize) {
    let cellKeys = [];
    let startCol = Math.floor(fromX / gridSize);
    let startRow = Math.floor(fromY / gridSize);
    let endCol = Math.floor(toX / gridSize);
    let endRow = Math.floor(toY / gridSize);

    for (let col = startCol; col <= endCol; col++) {
        for (let row = startRow; row <= endRow; row++) {
            if (col >= 0 && row >= 0) {
                cellKeys.push(`${col},${row}`);
            }
        }
    }

    return cellKeys;
}

function addObstacleSource(obstacleGrid, cellKeys, sourceId) {
    for (let key of cellKeys) {
        if (!obstacleGrid.has(key)) {
            obstacleGrid.set(key, new Set());
        }
        obstacleGrid.get(key).add(sourceId);
    }
}

function removeObstacleSource(obstacleGrid, cellKeys, sourceId) {
    for (let key of cellKeys) {
        let sources = obstacleGrid.get(key);
        if (!sources) continue;

        sources.delete(sourceId);
        if (sources.size === 0) {
            obstacleGrid.delete(key);
        }
    }
}

function addNodeObstacle(node, bufferMargin, gridSize, obstacleGrid, nodeObstacleCells) {
    let right = node.x + node.width;
    let bottom = node.y + node.height;
    let bufferCellKeys = getGridCellKeys(node.x - bufferMargin, node.y - bufferMargin, right + bufferMargin, bottom + bufferMargin, gridSize);
    let bodyCellKeys = getGridCellKeys(node.x, node.y, right, bottom, gridSize);

    addObstacleSource(obstacleGrid, bufferCellKeys, `${BUFFER_PREFIX}${node.nodeId}`);
    addObstacleSource(obstacleGrid, bodyCellKeys, `${BODY_PREFIX}${node.nodeId}`);
    nodeObstacleCells.set(node.nodeId, { bufferCellKeys, bodyCellKeys });
}

function removeNodeObstacle(nodeId, obstacleGrid, nodeObstacleCells) {
    let cellKeys = nodeObstacleCells.get(nodeId);
    if (!cellKeys) return;

    removeObstacleSource(obstacleGrid, cellKeys.bufferCellKeys, `${BUFFER_PREFIX}${nodeId}`);
    removeObstacleSource(obstacleGrid, cellKeys.bodyCellKeys, `${BODY_PREFIX}${nodeId}`);
    nodeObstacleCells.delete(nodeId);
}

function buildNodeObstacleGrid(nodes, bufferMargin, gridSize) {
    let obstacleGrid = new Map();
    let nodeObstacleCells = new Map();

    for (let node of nodes) {
        addNodeObstacle(node, bufferMargin, gridSize, obstacleGrid, nodeObstacleCells);
    }

    return { obstacleGrid, nodeObstacleCells };
}

function buildConnLineObstacleGrid({ connLines, bufferMargin }, gridSize) {
    let obstacleGrid = new Map();

    for (let { connLineId, lineWidth, turnPoints } of connLines) {
        if (!turnPoints || turnPoints.length < 2) continue;

        let padding = bufferMargin + lineWidth / 2;
        for (let i = 0; i < turnPoints.length - 1; i++) {
            let p1 = turnPoints[i];
            let p2 = turnPoints[i + 1];
            let cellKeys = getGridCellKeys(
                Math.min(p1.x, p2.x) - padding, Math.min(p1.y, p2.y) - padding,
                Math.max(p1.x, p2.x) + padding, Math.max(p1.y, p2.y) + padding,
                gridSize
            );
            addObstacleSource(obstacleGrid, cellKeys, connLineId);
        }
    }

    return obstacleGrid;
}

function buildObstacleGrid({ nodes, connLines, bufferMargin }, gridSize) {
    let { obstacleGrid } = buildNodeObstacleGrid(nodes, bufferMargin, gridSize);
    let connLineObstacleGrid = buildConnLineObstacleGrid({ connLines, bufferMargin }, gridSize);

    for (let [key, sources] of connLineObstacleGrid) {
        if (!obstacleGrid.has(key)) {
            obstacleGrid.set(key, new Set());
        }
        for (let source of sources) {
            obstacleGrid.get(key).add(source);
        }
    }

    return obstacleGrid;
}

// A cell is blocked by another node's body, or by another node's buffer / a conn line
// unless it also lies in either endpoint node's body or buffer.
function createCellBlockedCheck(obstacleGrid, totalCols, totalRows, startNodeId, endNodeId, connLineObstacleGrid = new Map()) {
    let endpointSources = new Set([
        `${BODY_PREFIX}${startNodeId}`, `${BUFFER_PREFIX}${startNodeId}`,
        `${BODY_PREFIX}${endNodeId}`, `${BUFFER_PREFIX}${endNodeId}`
    ]);

    return function isCellBlocked(col, row) {
        if (col < 0 || row < 0 || col >= totalCols || row >= totalRows) {
            return true;
        }

        let key = `${col},${row}`;
        let sources = obstacleGrid.get(key);
        let connLineSources = connLineObstacleGrid.get(key);
        if (!sources && !connLineSources) return false;

        let isInEndpointArea = false;
        let hasSoftObstacle = false;
        for (let source of sources || []) {
            if (endpointSources.has(source)) {
                isInEndpointArea = true;
            } else if (source.startsWith(BODY_PREFIX)) {
                return true;
            } else {
                hasSoftObstacle = true;
            }
        }
        for (let source of connLineSources || []) {
            if (endpointSources.has(source)) {
                isInEndpointArea = true;
            } else if (source.startsWith(BODY_PREFIX)) {
                return true;
            } else {
                hasSoftObstacle = true;
            }
        }

        return hasSoftObstacle && !isInEndpointArea;
    };
}

// Turn points from the exact start point to the exact end point, every segment axis-aligned.
// cellPath: [{col, row, direction}] from the start cell to the end cell, `direction` being the move that entered the cell.
function buildTurnPoints(cellPath, start, end, gridSize) {
    let cornerPoints = getCornerPoints(cellPath, gridSize);
    let lastIndex = cornerPoints.length - 1;

    let startPoint = { x: start.x, y: start.y, direction: 'start' };
    let endPoint = { x: end.x, y: end.y, direction: 'end' };

    let points;
    if (cornerPoints.length === 2) {
        points = connectStraightRun(startPoint, endPoint, cornerPoints[0].x === cornerPoints[1].x);
    } else {
        let isStartRunVertical = cornerPoints[0].x === cornerPoints[1].x;
        let isEndRunVertical = cornerPoints[lastIndex].x === cornerPoints[lastIndex - 1].x;

        // Slide the first and last runs onto the exact endpoints; each stays inside its own cell column/row.
        alignCornerToPoint(cornerPoints[1], startPoint, isStartRunVertical);
        alignCornerToPoint(cornerPoints[lastIndex - 1], endPoint, isEndRunVertical);

        points = [startPoint, ...cornerPoints.slice(1, -1), endPoint];
    }

    return removeRedundantPoints(points);
}

function getCornerPoints(cellPath, gridSize) {
    let cornerCells = cellPath.filter((cell, i) =>
        i === 0 || i === cellPath.length - 1 || cell.direction !== cellPath[i + 1].direction
    );
    return cornerCells.map(cell => cellToPoint(cell.col, cell.row, gridSize));
}

function alignCornerToPoint(corner, point, isRunVertical) {
    if (isRunVertical) {
        corner.x = point.x;
    } else {
        corner.y = point.y;
    }
}

// Joins two endpoints that lie on one straight run, adding a mid-way jog if they are not exactly aligned.
function connectStraightRun(startPoint, endPoint, isRunVertical) {
    if (isRunVertical) {
        let middleY = (startPoint.y + endPoint.y) / 2;
        return [startPoint, { x: startPoint.x, y: middleY }, { x: endPoint.x, y: middleY }, endPoint];
    }
    let middleX = (startPoint.x + endPoint.x) / 2;
    return [startPoint, { x: middleX, y: startPoint.y }, { x: middleX, y: endPoint.y }, endPoint];
}

// Drops repeated points and points lying on a straight line between their neighbours.
function removeRedundantPoints(points) {
    let result = [];

    points.forEach((point, i) => {
        let previous = result[result.length - 1];
        if (previous && previous.x === point.x && previous.y === point.y) {
            if (i === points.length - 1) {
                result[result.length - 1] = point;
            }
            return;
        }

        result.push(point);

        while (result.length >= 3) {
            let [first, middle, last] = result.slice(-3);
            let isOnVerticalLine = first.x === middle.x && middle.x === last.x;
            let isOnHorizontalLine = first.y === middle.y && middle.y === last.y;
            if (!isOnVerticalLine && !isOnHorizontalLine) break;
            result.splice(result.length - 2, 1);
        }
    });

    return result;
}

export { cellToPoint, buildObstacleGrid, buildNodeObstacleGrid, buildConnLineObstacleGrid, addNodeObstacle, removeNodeObstacle, createCellBlockedCheck, buildTurnPoints };
