import { AStarAlgo } from '../algorithms/AStarAlgorithm.js';
import { RouterError, ErrorCode } from '../utils/RouterError.js';

class GraphRouter {

    nodeList;
    bufferMargin;
    connLineList;
    nodeIdCounter;
    connLineIdCounter;
    graph;
    graphDimensions;
    allowIntersections;
    autoUpdateConnLine;
    algorithm;
    debug;

    // `algorithm` is any object with a findPath(problem) method (see RoutingAlgorithm). When it is omitted,
    // an A* algorithm is created from gridSize / gridCost / bendPenalty; those options are rejected next to a custom algorithm.
    constructor({ bufferMargin = 10, algorithm = undefined, gridSize = undefined, gridCost = undefined, bendPenalty = undefined, graph=undefined, graphDimensions=undefined, allowIntersections=true, autoUpdateConnLine=true, debug=false } = {}) {

        if(!graph && (!graphDimensions || typeof graphDimensions !== 'object' || Array.isArray(graphDimensions) || this._isEmpty(graphDimensions))){
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Either graph element or graph dimension object needs to be passed");
        }

        if (!Number.isFinite(bufferMargin) || bufferMargin < 0) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "bufferMargin must be a number that is zero or more.");
        }
        if (typeof allowIntersections !== 'boolean' || typeof autoUpdateConnLine !== 'boolean' || typeof debug !== 'boolean') {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "allowIntersections, autoUpdateConnLine and debug must be booleans.");
        }

        this.algorithm = this._getRoutingAlgorithm(algorithm, { gridSize, gridCost, bendPenalty });

        this.nodeList = {};
        this.bufferMargin = bufferMargin;
        this.connLineList = {};
        this.nodeIdCounter = 1;
        this.connLineIdCounter = 0;
        if(graph){
            this.graph = this._getGraphElement(graph);
        }
        if(graphDimensions){
            this.graphDimensions = this._setGraphDimensions(graphDimensions);
        }
        this.allowIntersections = allowIntersections;
        this.autoUpdateConnLine = autoUpdateConnLine;
        this.debug = debug;
    }

    _log(...args) {
        if (this.debug) console.log(...args);
    }

    // Use: add shapes(nodes) into the graph [only rectangle 4 egdes shape supported for now]
    addNode(noOfEdges, dimensions = {}, nodeId = undefined) {
        if (noOfEdges !== 4) {
            throw new RouterError(ErrorCode.UNSUPPORTED_SHAPE, "Only rectangular nodes are supported. Please provide a node with 4 edges.");
        }

        if (!dimensions || typeof dimensions !== 'object') {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Node dimensions must be an object.");
        }

        let { x, y, width, height } = dimensions;

        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Node x and y must be numbers, and width and height must be positive numbers.");
        }

        let isAutoId = nodeId === undefined || nodeId === null;
        let nextIdCounter = this.nodeIdCounter;
        if (isAutoId) {
            while (this.nodeList[`Routernode-${nextIdCounter}`]) {
                nextIdCounter++;
            }
            nodeId = `Routernode-${nextIdCounter}`;
        } else {
            if (!['string', 'number'].includes(typeof nodeId) || (typeof nodeId === 'number' && !Number.isFinite(nodeId)) || (typeof nodeId === 'string' && nodeId.length === 0)) {
                throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Node id must be a non-empty string or finite number.");
            }
            nodeId = `Routernode-${nodeId}`;
        }

        if (this.nodeList[nodeId]) {
            throw new RouterError(ErrorCode.DUPLICATE_ID, "Node ID already exists. Please provide a unique ID.");
        }

        let graphObj = this._getGraphObject();
        let scrollLeft = graphObj.scrollLeft;
        let scrollTop = graphObj.scrollTop;

        let relX = x + scrollLeft - graphObj.left;
        let relY = y + scrollTop - graphObj.top;

        let graphWidth = graphObj.scrollWidth;
        let graphHeight = graphObj.scrollHeight;

        if (
            relX < 0 || relY < 0 ||
            relX + width > graphWidth ||
            relY + height > graphHeight
        ) {
            throw new RouterError(ErrorCode.OUT_OF_BOUNDS,
                `Node placement (${relX}, ${relY}) with size ${width}x${height} exceeds graph bounds ` +
                `(scroll area ${graphWidth}x${graphHeight})`
            );
        }

        let node = {
            noOfEdges,
            xPosition: relX,
            yPosition: relY,
            width,
            height,
            nodeId,
            connLines: new Set()
        };

        let overlappedNodeId = this._findOverlappingNodeId(node);
        if (overlappedNodeId) {
            throw new RouterError(ErrorCode.NODE_OVERLAP, `Node placement overlaps with node "${overlappedNodeId}".`);
        }

        this.nodeList[nodeId] = node;

        let overlappingConnLineList;
        try {
            overlappingConnLineList = this._getConnLineOverlaps(node);
            if(this.autoUpdateConnLine){
                overlappingConnLineList = this.updateConnLineList(overlappingConnLineList);
            }
        } catch (error) {
            delete this.nodeList[nodeId];
            throw error;
        }

        if (isAutoId) {
            this.nodeIdCounter = nextIdCounter + 1;
        }

        this._log(`Node added: ${nodeId} at (${relX}, ${relY}) with dimensions ${width}x${height}`);
        return {nodeId, updatedConnLines:overlappingConnLineList};
    }

    // Use: update added node's position on the graph
    updateNodePosition(nodeId, x, y) {

        this._validateIdentifier(nodeId, "Node id");
        if (!Number.isFinite(x) || !Number.isFinite(y)) throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Node x and y must be finite numbers.");

        let node = this.nodeList[nodeId];
        if (!node) {
            throw new RouterError(ErrorCode.NODE_NOT_FOUND, `Node with id ${nodeId} does not exist.`);
        }

        let graphObj = this._getGraphObject();
        let scrollLeft = graphObj.scrollLeft;
        let scrollTop = graphObj.scrollTop;

        let localX = x + scrollLeft - graphObj.left;
        let localY = y + scrollTop - graphObj.top;

        let maxX = graphObj.scrollWidth - node.width;
        let maxY = graphObj.scrollHeight - node.height;

        let clampedX = Math.max(0, Math.min(localX, maxX));
        let clampedY = Math.max(0, Math.min(localY, maxY));

        let overlappedNodeId = this._findOverlappingNodeId({ ...node, xPosition: clampedX, yPosition: clampedY });
        if (overlappedNodeId) {
            throw new RouterError(ErrorCode.NODE_OVERLAP, `Node placement overlaps with node "${overlappedNodeId}".`);
        }

        let previousX = node.xPosition;
        let previousY = node.yPosition;

        node.xPosition = clampedX;
        node.yPosition = clampedY;

        let updatedConnLines;
        try {
            let overlappingConnLineList = this._getConnLineOverlaps(node);
            let connLinesToUpdate = [...new Set([...node.connLines, ...overlappingConnLineList])];
            updatedConnLines = this.autoUpdateConnLine ? this.updateConnLineList(connLinesToUpdate) : connLinesToUpdate;
        } catch (error) {
            node.xPosition = previousX;
            node.yPosition = previousY;
            throw error;
        }

        this._log(`Updated position of node ${nodeId} to (${clampedX}, ${clampedY})`);
        return { updatedConnLines };
    }

    // Use: remove added node from the graph
    removeNode(nodeId) {

        this._validateIdentifier(nodeId, "Node id");

        if (!this.nodeList[nodeId]) {
            throw new RouterError(ErrorCode.NODE_NOT_FOUND, `Node with id ${nodeId} does not exist.`);
        }

        let returnRelations = this.getAllRelations(nodeId);

        let allConnLinesToDelete = [...this.nodeList[nodeId].connLines];
        allConnLinesToDelete.forEach(connLineId => {
            this.removeConnLine({connLineId:connLineId});
        });

        delete this.nodeList[nodeId];

        this._log(`Node ${nodeId} removed successfully.`);

        return returnRelations;
    }

    // Use: get connection line turn points between two given nodes on the graph
    getConnLinePath(options = {}) {
        if (!options || typeof options !== 'object') {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Connection path options must be an object.");
        }
        let { firstNodeId = undefined, secondNodeId = undefined, outgoingNodeId = undefined, incomingNodeId = undefined } = options;
        return this._calculateConnLinePath({ firstNodeId, secondNodeId, outgoingNodeId, incomingNodeId });
    }

    // Use: add connection line between two nodes
    addConnLine(options = {}, connLineId=undefined) {

        if (!options || typeof options !== 'object') {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Connection line options must be an object.");
        }

        let { firstNodeId=undefined, secondNodeId=undefined, lineWidth=1, outgoingNodeId = undefined, incomingNodeId = undefined, turnPoints=[] } = options;

        let isUniDirectional = false;
        ({ firstNodeId, secondNodeId, isUniDirectional } = this._processNodeIds({firstNodeId,secondNodeId,outgoingNodeId,incomingNodeId}));

        this._validateIdentifier(firstNodeId, "First node id");
        this._validateIdentifier(secondNodeId, "Second node id");

        if (this._isEmpty(firstNodeId) || this._isEmpty(secondNodeId)) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Both nodes must be provided.");
        }

        if (firstNodeId === secondNodeId) {
            throw new RouterError(ErrorCode.SELF_CONNECTION, "A node cannot be connected to itself.");
        }

        let node1 = this.nodeList[firstNodeId];
        let node2 = this.nodeList[secondNodeId];

        if (this._isEmpty(node1) || this._isEmpty(node2)) {
            throw new RouterError(ErrorCode.NODE_NOT_FOUND, `One or both nodes with ids "${firstNodeId}" and "${secondNodeId}" do not exist.`);
        }

        if (!Number.isFinite(lineWidth) || lineWidth <= 0) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "lineWidth must be a positive finite number.");
        }

        let start = { x: node1.xPosition + node1.width / 2, y: node1.yPosition + node1.height / 2 };
        let end = { x: node2.xPosition + node2.width / 2, y: node2.yPosition + node2.height / 2 };
        this._validateTurnPoints(turnPoints, start, end);

        if (connLineId !== undefined && connLineId !== null && typeof connLineId !== 'string' && typeof connLineId !== 'number') {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Connection line id must be a string or finite number.");
        }
        if (typeof connLineId === 'number' && !Number.isFinite(connLineId)) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Connection line id must be a string or finite number.");
        }

        if(connLineId === undefined || connLineId === null || connLineId === ''){
            connLineId = `connLine-${firstNodeId}-${secondNodeId}-${this._getUniqueConnLineId()}`;
        }else{
            connLineId = `connLine-${firstNodeId}-${secondNodeId}-${connLineId}-${this._getUniqueConnLineId()}`;
        }

        if(this.connLineList[connLineId]){
            throw new RouterError(ErrorCode.DUPLICATE_ID, `Connection line with id "${connLineId}" already exists. Please provide a unique id.`);
        }

        this.connLineList[connLineId] = {
            firstNodeId,
            secondNodeId,
            lineWidth,
            turnPoints: turnPoints.map(point => ({ ...point })),
            isUniDirectional
        };

        node1.connLines.add(connLineId);
        node2.connLines.add(connLineId);
        this._log(`Connection line added: ${connLineId} between ${firstNodeId} and ${secondNodeId}`);
        return connLineId;

    }

    // Use: update added conn lines turn points
    updateConnLine(connLineId, update=true){

        if (typeof update !== 'boolean') {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "update must be a boolean.");
        }

        this._validateIdentifier(connLineId, "Connection line id");

        let connLine = this.connLineList[connLineId];
        if(this._isEmpty(connLine)) {
            throw new RouterError(ErrorCode.CONN_LINE_NOT_FOUND, `Connection line with id "${connLineId}" does not exist.`);
        }

        let updatedTurnpoints = this._calculateConnLinePath({
            firstNodeId: connLine.firstNodeId,
            secondNodeId: connLine.secondNodeId
        }, connLineId);

        if(update){
            connLine.turnPoints = updatedTurnpoints;
            this._log(`Connection line updated: ${connLineId}`);
        }

        return updatedTurnpoints;
    }

    // Use: update added conn lines turn points of a given node
    updateNodeConnLine(nodeId){
        this._validateIdentifier(nodeId, "Node id");

        if(this._isEmpty(this.nodeList[nodeId])) {
            throw new RouterError(ErrorCode.NODE_NOT_FOUND, `Node with id "${nodeId}" does not exist.`);
        }

        return this.updateConnLineList([...this.nodeList[nodeId].connLines]);
    }

    // Use: update a list of added conn lines turn points; all succeed or none are changed
    updateConnLineList(connLineIdList) {

        if (connLineIdList === undefined || connLineIdList === null) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Connection line ids must be provided.");
        }

        if (!Array.isArray(connLineIdList)) {
            connLineIdList = [connLineIdList];
        }

        if (!connLineIdList.every(connId => typeof connId === 'string' && connId.length > 0)) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Every connection line id must be a non-empty string.");
        }

        let previousTurnPoints = {};
        let updatedTurnPoints = {};

        try {
            connLineIdList.forEach(connId => {
                if (!(connId in previousTurnPoints)) {
                    previousTurnPoints[connId] = this.connLineList[connId]?.turnPoints;
                }
                updatedTurnPoints[connId] = this.updateConnLine(connId, true);
            });
        } catch (error) {
            for (const [connId, turnPoints] of Object.entries(previousTurnPoints)) {
                if (turnPoints && this.connLineList[connId]) {
                    this.connLineList[connId].turnPoints = turnPoints;
                }
            }
            throw error;
        }

        return updatedTurnPoints;
    }

    // Use: get all related conn lines and corresponding nodes 
    getAllRelations(nodeId=undefined) {
        this._validateIdentifier(nodeId, "Node id");

        let node = this.nodeList[nodeId];

        if(this._isEmpty(node)){
            throw new RouterError(ErrorCode.NODE_NOT_FOUND, "Node does not exist");
        }

        let relations = {};
        relations.incoming = {};
        relations.outgoing = {};
        relations.Bidirectional = {};

        [...node.connLines].forEach(connLineId => {
            let connLine = this.connLineList[connLineId];

            let firstNode = connLine.firstNodeId;
            let secondNode = connLine.secondNodeId;
            
            if(nodeId !== firstNode){
                if(connLine.isUniDirectional){
                    relations.incoming[connLineId] = firstNode;
                }else{
                    relations.Bidirectional[connLineId] = firstNode;
                }
            }else{
                if(connLine.isUniDirectional){
                    relations.outgoing[connLineId] = secondNode;
                }else{
                    relations.Bidirectional[connLineId] = secondNode;
                }
            }
            
        });

        return relations;
    }

    // Use: to check if two given nodes have any relation/conn line
    haveRelation(nodeId1=undefined, nodeId2=undefined){
        this._validateIdentifier(nodeId1, "First node id");
        this._validateIdentifier(nodeId2, "Second node id");

        if (!this.nodeList[nodeId2]) throw new RouterError(ErrorCode.NODE_NOT_FOUND, `Node with id "${nodeId2}" does not exist.`);

        let allRelationsOfNode1 = this.getAllRelations(nodeId1);

        for (let relatedNodes of Object.values(allRelationsOfNode1)) {
            if (Object.values(relatedNodes).includes(nodeId2)) return true;
        }

        return false;
    }

    // Use: get the two node's id conencted by given connId
    getRelatedNodes(connId=undefined){

        this._validateIdentifier(connId, "Connection line id");

        let connLine = this.connLineList[connId];
        if(this._isEmpty(connLine)){
            throw new RouterError(ErrorCode.CONN_LINE_NOT_FOUND, "Provided conn Id doesnt exists.");
        }

        if(connLine.isUniDirectional){
            return {outgoingNodeId:connLine.firstNodeId, incomingNodeId:connLine.secondNodeId};
        }else{
            return {nodeId1:connLine.firstNodeId, nodeId2:connLine.secondNodeId};
        }

    }

    // Use: read a node as a copy in graph-local coordinates
    getNode(nodeId) {
        this._validateIdentifier(nodeId, "Node id");

        let node = this.nodeList[nodeId];
        if (!node) {
            throw new RouterError(ErrorCode.NODE_NOT_FOUND, `Node with id "${nodeId}" does not exist.`);
        }

        return {
            nodeId: node.nodeId,
            x: node.xPosition,
            y: node.yPosition,
            width: node.width,
            height: node.height,
            connLineIds: [...node.connLines]
        };
    }

    // Use: read every node as copies
    getAllNodes() {
        return Object.keys(this.nodeList).map(nodeId => this.getNode(nodeId));
    }

    // Use: read a conn line as a copy; firstNodeId is the outgoing node when the line is uni-directional
    getConnLine(connLineId) {
        this._validateIdentifier(connLineId, "Connection line id");

        let connLine = this.connLineList[connLineId];
        if (!connLine) {
            throw new RouterError(ErrorCode.CONN_LINE_NOT_FOUND, `Connection line with id "${connLineId}" does not exist.`);
        }

        return {
            connLineId,
            firstNodeId: connLine.firstNodeId,
            secondNodeId: connLine.secondNodeId,
            lineWidth: connLine.lineWidth,
            isUniDirectional: connLine.isUniDirectional,
            turnPoints: connLine.turnPoints.map(point => ({ ...point }))
        };
    }

    // Use: read every conn line as copies
    getAllConnLines() {
        return Object.keys(this.connLineList).map(connLineId => this.getConnLine(connLineId));
    }

    // Use: remove a conn line given its id, or every conn line between two nodes (returns the nodes of the last one removed)
    removeConnLine(options = {}) {
        if (!options || typeof options !== 'object') {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Connection removal options must be an object.");
        }
        let { nodeId1 = undefined, nodeId2 = undefined, connLineId = undefined } = options;

        if (connLineId !== undefined && connLineId !== null) this._validateIdentifier(connLineId, "Connection line id");
        if (this._isEmpty(nodeId1) && this._isEmpty(nodeId2) && this._isEmpty(connLineId)) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Either both nodes or connection line id must be provided.");
        }

        if (this._isEmpty(connLineId) && (this._isEmpty(nodeId1) || this._isEmpty(nodeId2))) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Both nodes must be provided.");
        }

        let retObj = {};
        if (!this._isEmpty(connLineId)) {
            const conn = this.connLineList[connLineId];
            if (!conn) {return {}};

            nodeId1 = conn.firstNodeId;
            nodeId2 = conn.secondNodeId;

            if (this.nodeList[nodeId1]?.connLines) {
                this.nodeList[nodeId1].connLines.delete(connLineId);
            }
            if (this.nodeList[nodeId2]?.connLines) {
                this.nodeList[nodeId2].connLines.delete(connLineId);
            }

            if(conn.isUniDirectional){
                retObj = { outgoingNodeId: nodeId1, incomingNodeId: nodeId2 };
            }else{
                retObj = { nodeId1, nodeId2 };
            }

            delete this.connLineList[connLineId];
            this._log(`Connection line removed: ${connLineId}`);

        } else {
            const commonConnLines = this._getConnLinesBetweenNodes({ nodeId1, nodeId2 });

            commonConnLines.forEach(connLineId => {
                let connLine = this.connLineList[connLineId];

                if(connLine.isUniDirectional){
                    retObj = { outgoingNodeId: connLine.firstNodeId, incomingNodeId: connLine.secondNodeId };
                }else{
                    retObj = { nodeId1: connLine.firstNodeId, nodeId2: connLine.secondNodeId };
                }

                delete this.connLineList[connLineId];
                this._log(`Connection line removed: ${connLineId}`);

                if (this.nodeList[nodeId1]?.connLines) {
                    this.nodeList[nodeId1].connLines.delete(connLineId);
                }
                if (this.nodeList[nodeId2]?.connLines) {
                    this.nodeList[nodeId2].connLines.delete(connLineId);
                }

            });
        }

        return retObj;        
        
    }

    // Use: clear all nodes and conn lines from the router
    clearRouter(){
        this.nodeList = {};
        this.connLineList = {};
        this.nodeIdCounter = 1;
        this.connLineIdCounter = 0;
        this._log("Router cleared.");
    }

    _getRoutingAlgorithm(algorithm, { gridSize, gridCost, bendPenalty }) {
        if (algorithm === undefined) {
            return new AStarAlgo({ gridSize, gridCost, bendPenalty });
        }

        if (gridSize !== undefined || gridCost !== undefined || bendPenalty !== undefined) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "gridSize, gridCost and bendPenalty configure the default algorithm; set them on the custom algorithm instead.");
        }

        if (!algorithm || typeof algorithm.findPath !== 'function') {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "algorithm must provide a findPath(problem) method.");
        }

        return algorithm;
    }

    _calculateConnLinePath({ firstNodeId = undefined, secondNodeId = undefined, outgoingNodeId = undefined, incomingNodeId = undefined }, excludedConnLineId = undefined) {

        ({ firstNodeId, secondNodeId } = this._processNodeIds({firstNodeId,secondNodeId,outgoingNodeId,incomingNodeId}));

        this._validateIdentifier(firstNodeId, "First node id");
        this._validateIdentifier(secondNodeId, "Second node id");

        if (firstNodeId === secondNodeId) {
            throw new RouterError(ErrorCode.SELF_CONNECTION, "A node cannot be connected to itself.");
        }

        let node1 = this.nodeList[firstNodeId];
        let node2 = this.nodeList[secondNodeId];

        if (this._isEmpty(node1) || this._isEmpty(node2)) {
            throw new RouterError(ErrorCode.NODE_NOT_FOUND, `One or both nodes with ids "${firstNodeId}" and "${secondNodeId}" do not exist.`);
        }

        let start = { x: node1.xPosition + node1.width / 2, y: node1.yPosition + node1.height / 2 };
        let end = { x: node2.xPosition + node2.width / 2, y: node2.yPosition + node2.height / 2 };

        let graphObj = this._getGraphObject();
        let graphWidth = graphObj.scrollWidth;
        let graphHeight = graphObj.scrollHeight;

        if (
            start.x < 0 || start.y < 0 ||
            end.x < 0 || end.y < 0 ||
            start.x > graphWidth || start.y > graphHeight ||
            end.x > graphWidth || end.y > graphHeight
        ) {
            throw new RouterError(ErrorCode.OUT_OF_BOUNDS,
                `Connection points must be within the graph canvas.\n` +
                `Start: (${start.x}, ${start.y}), End: (${end.x}, ${end.y})\n` +
                `Graph bounds: width=${graphWidth}, height=${graphHeight}`
            );
        }

        let turnPoints;
        try {
            turnPoints = this.algorithm.findPath({
                start: { ...start },
                end: { ...end },
                startNodeId: firstNodeId,
                endNodeId: secondNodeId,
                bounds: { width: graphWidth, height: graphHeight },
                bufferMargin: this.bufferMargin,
                nodes: this._getRoutingNodes(),
                connLines: this._getRoutingConnLines(excludedConnLineId),
            });
        } catch (error) {
            if (error instanceof RouterError) throw error;
            throw new RouterError(ErrorCode.ALGORITHM_ERROR, error.message, { cause: error });
        }
        this._validateTurnPoints(turnPoints, start, end, true);
        return turnPoints;
    }

    _validateTurnPoints(turnPoints, start, end, requireEndpointDirections = false) {
        if (!Array.isArray(turnPoints) || turnPoints.length < 2) {
            throw new RouterError(ErrorCode.INVALID_ROUTE, "A route must contain at least two turn points.");
        }

        if (!turnPoints.every(point => point && Number.isFinite(point.x) && Number.isFinite(point.y))) {
            throw new RouterError(ErrorCode.INVALID_ROUTE, "Every turn point must have finite numeric x and y coordinates.");
        }

        if (turnPoints[0].x !== start.x || turnPoints[0].y !== start.y || turnPoints.at(-1).x !== end.x || turnPoints.at(-1).y !== end.y) {
            throw new RouterError(ErrorCode.INVALID_ROUTE, "A route must start and end at the requested points.");
        }
        if (requireEndpointDirections && (turnPoints[0].direction !== 'start' || turnPoints.at(-1).direction !== 'end')) {
            throw new RouterError(ErrorCode.INVALID_ROUTE, "A route must mark its endpoints with start and end directions.");
        }

        for (let i = 1; i < turnPoints.length; i++) {
            let previous = turnPoints[i - 1];
            let current = turnPoints[i];
            if (previous.x !== current.x && previous.y !== current.y) {
                throw new RouterError(ErrorCode.INVALID_ROUTE, "Every route segment must be axis-aligned.");
            }
            if (previous.x === current.x && previous.y === current.y) {
                throw new RouterError(ErrorCode.INVALID_ROUTE, "A route cannot contain repeated consecutive points.");
            }
        }

        for (let i = 1; i < turnPoints.length - 1; i++) {
            let previous = turnPoints[i - 1];
            let current = turnPoints[i];
            let next = turnPoints[i + 1];
            if ((previous.x === current.x && current.x === next.x) || (previous.y === current.y && current.y === next.y)) {
                throw new RouterError(ErrorCode.INVALID_ROUTE, "A route cannot contain redundant collinear points.");
            }
        }
    }

    _getRoutingNodes() {
        return Object.values(this.nodeList).map(node => ({
            nodeId: node.nodeId,
            x: node.xPosition,
            y: node.yPosition,
            width: node.width,
            height: node.height
        }));
    }

    // Existing lines only act as obstacles when intersections are not allowed; the line being re-routed never blocks itself.
    _getRoutingConnLines(excludedConnLineId) {
        if (this.allowIntersections) return [];

        return Object.entries(this.connLineList)
            .filter(([connLineId]) => connLineId !== excludedConnLineId)
            .map(([connLineId, connLine]) => ({
                connLineId,
                lineWidth: connLine.lineWidth,
                turnPoints: connLine.turnPoints.map(point => ({ ...point }))
            }));
    }

    _getConnLinesBetweenNodes({nodeId1=undefined , nodeId2=undefined}) {
        
        if(this._isEmpty(nodeId1) || this._isEmpty(nodeId2)){
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Both node must be provided");
        }

        let node1 = this.nodeList[nodeId1];
        let node2 = this.nodeList[nodeId2]

        if(this._isEmpty(node1) || this._isEmpty(node2)){
            throw new RouterError(ErrorCode.NODE_NOT_FOUND, `One or both nodes with ids "${nodeId1}" and "${nodeId2}" do not exist.`);
        }

        return [...node1.connLines].filter(connLineId => node2.connLines.has(connLineId));
    }

    _findOverlappingNodeId(candidateNode) {
        for (let otherNodeId in this.nodeList) {
            if (otherNodeId === candidateNode.nodeId) continue;

            let otherNode = this.nodeList[otherNodeId];
            let isOverlappingHorizontally = candidateNode.xPosition < otherNode.xPosition + otherNode.width
                && otherNode.xPosition < candidateNode.xPosition + candidateNode.width;
            let isOverlappingVertically = candidateNode.yPosition < otherNode.yPosition + otherNode.height
                && otherNode.yPosition < candidateNode.yPosition + candidateNode.height;

            if (isOverlappingHorizontally && isOverlappingVertically) {
                return otherNodeId;
            }
        }
        return undefined;
    }

    // Ids of the conn lines whose padded segments touch the node's padded rectangle.
    _getConnLineOverlaps(node) {
        let nodeLeft = node.xPosition - this.bufferMargin;
        let nodeTop = node.yPosition - this.bufferMargin;
        let nodeRight = node.xPosition + node.width + this.bufferMargin;
        let nodeBottom = node.yPosition + node.height + this.bufferMargin;

        let overlappingConnLines = [];

        for (let [connLineId, { turnPoints, lineWidth }] of Object.entries(this.connLineList)) {
            if (!turnPoints || turnPoints.length < 2) continue;

            let padding = this.bufferMargin + lineWidth / 2;
            let isOverlapping = false;

            for (let i = 0; i < turnPoints.length - 1 && !isOverlapping; i++) {
                let p1 = turnPoints[i];
                let p2 = turnPoints[i + 1];

                isOverlapping = Math.min(p1.x, p2.x) - padding < nodeRight
                    && Math.max(p1.x, p2.x) + padding > nodeLeft
                    && Math.min(p1.y, p2.y) - padding < nodeBottom
                    && Math.max(p1.y, p2.y) + padding > nodeTop;
            }

            if (isOverlapping) {
                overlappingConnLines.push(connLineId);
            }
        }

        return overlappingConnLines;
    }

    _isEmpty(arg) {
        return arg === undefined || arg === null
            || (typeof arg === 'string' && arg.length === 0)
            || (Array.isArray(arg) && arg.length === 0)
            || (arg instanceof Set && arg.size === 0)
            || (arg instanceof Map && arg.size === 0)
            || (typeof arg === 'object' && Object.keys(arg).length === 0);

    }

    _validateIdentifier(identifier, label) {
        if (typeof identifier !== 'string' || identifier.length === 0) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, `${label} must be a non-empty string.`);
        }
    }

    _getUniqueConnLineId() {
        return this.connLineIdCounter++;
    }

    // Accepts a DOM element or a jQuery-like collection.
    _getGraphElement(graph) {
        let element = typeof graph.getBoundingClientRect === 'function' ? graph : graph[0];
        if (!element || typeof element.getBoundingClientRect !== 'function') {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "graph must be a DOM element or a collection containing one.");
        }
        return element;
    }

    _getGraphObject() {
        if(this.graph){

            let graphObject = {};
            let graphRect = this.graph.getBoundingClientRect();
            graphObject.left = graphRect.left;
            graphObject.top = graphRect.top;
            graphObject.scrollLeft = this.graph.scrollLeft;
            graphObject.scrollTop = this.graph.scrollTop;
            graphObject.scrollWidth = this.graph.scrollWidth;
            graphObject.scrollHeight = this.graph.scrollHeight;

            this._validateGraphDimensions(graphObject);
            return graphObject;

        }else if(this.graphDimensions){
            return this.graphDimensions;
        }
        else{
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Graph object is not defined");
        }
    }

    _setGraphDimensions(graphDimensions){
        if (this._isEmpty(graphDimensions) || typeof graphDimensions !== 'object') {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "graphDimensions must be a non-empty object");
        }

        let graphObject = {
            left: 0,
            top: 0,
            scrollLeft: 0,
            scrollTop: 0,
            scrollWidth: 0,
            scrollHeight: 0
        };

        // Copy all keys from graphDimensions to graphObject
        for (let key in graphDimensions) {
            if (Object.prototype.hasOwnProperty.call(graphDimensions, key)) {
                graphObject[key] = graphDimensions[key];
            }
        }

        this._validateGraphDimensions(graphObject);
        return graphObject;
    }

    _validateGraphDimensions(graphDimensions) {
        for (let key of ['left', 'top', 'scrollLeft', 'scrollTop', 'scrollWidth', 'scrollHeight']) {
            if (!Number.isFinite(graphDimensions[key])) {
                throw new RouterError(ErrorCode.INVALID_ARGUMENT, `Graph dimension "${key}" must be a finite number.`);
            }
        }
        if (graphDimensions.scrollWidth <= 0 || graphDimensions.scrollHeight <= 0) {
            throw new RouterError(ErrorCode.INVALID_ARGUMENT, "Graph scrollWidth and scrollHeight must be positive numbers.");
        }
    }

    _processNodeIds({firstNodeId, secondNodeId, outgoingNodeId, incomingNodeId}){
        let isUniDirectional = false;
        if(!this._isEmpty(outgoingNodeId)){
            isUniDirectional = true;
            firstNodeId = outgoingNodeId;
        }

        if(!this._isEmpty(incomingNodeId)){
            isUniDirectional = true;
            secondNodeId = incomingNodeId;
        }

        return {firstNodeId, secondNodeId , isUniDirectional};
        
    }

}


export default GraphRouter;
