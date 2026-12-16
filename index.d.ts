export type NodeId = string;
export type ConnLineId = string;
export type NodeIdInput = string | number;
export type PointDirection = 'start' | 'end';

export interface Point {
    x: number;
    y: number;
}

export interface TurnPoint extends Point {
    direction?: PointDirection;
}

export interface GraphDimensions {
    scrollWidth: number;
    scrollHeight: number;
    left?: number;
    top?: number;
    scrollLeft?: number;
    scrollTop?: number;
}

export interface GraphElementLike {
    getBoundingClientRect(): { left: number; top: number };
    scrollLeft: number;
    scrollTop: number;
    scrollWidth: number;
    scrollHeight: number;
}

export type GraphLike = GraphElementLike | { readonly 0: GraphElementLike };

export interface RoutingNode {
    nodeId: NodeId;
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface RoutingConnLine {
    connLineId: ConnLineId;
    lineWidth: number;
    turnPoints: Point[];
}

export interface RoutingProblem {
    start: Point;
    end: Point;
    startNodeId: NodeId;
    endNodeId: NodeId;
    bounds: { width: number; height: number };
    bufferMargin: number;
    nodes: RoutingNode[];
    connLines: RoutingConnLine[];
}

export interface RoutingAlgorithmLike {
    findPath(problem: RoutingProblem): TurnPoint[];
}

export class RoutingAlgorithm implements RoutingAlgorithmLike {
    findPath(problem: RoutingProblem): TurnPoint[];
}

export interface AStarAlgoOptions {
    gridSize?: number;
    gridCost?: number;
    bendPenalty?: number;
}

export class AStarAlgo extends RoutingAlgorithm {
    constructor(options?: AStarAlgoOptions);
    gridSize: number;
    gridCost: number;
    bendPenalty: number;
}

export const ErrorCode: {
    readonly INVALID_ARGUMENT: 'INVALID_ARGUMENT';
    readonly UNSUPPORTED_SHAPE: 'UNSUPPORTED_SHAPE';
    readonly NODE_NOT_FOUND: 'NODE_NOT_FOUND';
    readonly CONN_LINE_NOT_FOUND: 'CONN_LINE_NOT_FOUND';
    readonly DUPLICATE_ID: 'DUPLICATE_ID';
    readonly NODE_OVERLAP: 'NODE_OVERLAP';
    readonly OUT_OF_BOUNDS: 'OUT_OF_BOUNDS';
    readonly SELF_CONNECTION: 'SELF_CONNECTION';
    readonly NO_PATH: 'NO_PATH';
    readonly INVALID_ROUTE: 'INVALID_ROUTE';
    readonly ALGORITHM_ERROR: 'ALGORITHM_ERROR';
};

export type ErrorCode = typeof ErrorCode[keyof typeof ErrorCode];

export class RouterError extends Error {
    constructor(code: ErrorCode, message: string, options?: { cause?: unknown });
    readonly code: ErrorCode;
    readonly cause?: unknown;
}

export interface GraphRouterSettings {
    bufferMargin?: number;
    algorithm?: RoutingAlgorithmLike;
    gridSize?: number;
    gridCost?: number;
    bendPenalty?: number;
    allowIntersections?: boolean;
    autoUpdateConnLine?: boolean;
    debug?: boolean;
}

export type GraphRouterOptions = GraphRouterSettings & (
    | { graph: GraphLike; graphDimensions?: GraphDimensions }
    | { graph?: undefined; graphDimensions: GraphDimensions }
);

export interface NodeDimensions extends Point {
    width: number;
    height: number;
}

export interface NodeRecord extends NodeDimensions {
    nodeId: NodeId;
    connLineIds: ConnLineId[];
}

export interface ConnLineRecord {
    connLineId: ConnLineId;
    firstNodeId: NodeId;
    secondNodeId: NodeId;
    lineWidth: number;
    isUniDirectional: boolean;
    turnPoints: TurnPoint[];
}

export type UpdatedConnLines = Record<ConnLineId, TurnPoint[]> | ConnLineId[];

export interface AddNodeResult {
    nodeId: NodeId;
    updatedConnLines: UpdatedConnLines;
}

export interface UpdateNodePositionResult {
    updatedConnLines: UpdatedConnLines;
}

export interface UndirectedNodePair {
    firstNodeId: NodeId;
    secondNodeId: NodeId;
    outgoingNodeId?: never;
    incomingNodeId?: never;
}

export interface DirectedNodePair {
    outgoingNodeId: NodeId;
    incomingNodeId: NodeId;
    firstNodeId?: never;
    secondNodeId?: never;
}

export type GetConnLinePathOptions = UndirectedNodePair | DirectedNodePair;

export type AddConnLineOptions = GetConnLinePathOptions & {
    lineWidth?: number;
    turnPoints: TurnPoint[];
};

export interface Relations {
    incoming: Record<ConnLineId, NodeId>;
    outgoing: Record<ConnLineId, NodeId>;
    Bidirectional: Record<ConnLineId, NodeId>;
}

export type RelatedNodes =
    | { nodeId1: NodeId; nodeId2: NodeId }
    | { outgoingNodeId: NodeId; incomingNodeId: NodeId };

export type RemoveConnLineOptions =
    | { connLineId: ConnLineId; nodeId1?: never; nodeId2?: never }
    | { nodeId1: NodeId; nodeId2: NodeId; connLineId?: never };

export class GraphRouter {
    constructor(options: GraphRouterOptions);

    addNode(noOfEdges: 4, dimensions: NodeDimensions, nodeId?: NodeIdInput | null): AddNodeResult;
    updateNodePosition(nodeId: NodeId, x: number, y: number): UpdateNodePositionResult;
    removeNode(nodeId: NodeId): Relations;
    getConnLinePath(options: GetConnLinePathOptions): TurnPoint[];
    addConnLine(options: AddConnLineOptions, connLineId?: NodeIdInput | null): ConnLineId;
    updateConnLine(connLineId: ConnLineId, update?: boolean): TurnPoint[];
    updateNodeConnLine(nodeId: NodeId): Record<ConnLineId, TurnPoint[]>;
    updateConnLineList(connLineIds: ConnLineId | ConnLineId[]): Record<ConnLineId, TurnPoint[]>;
    getAllRelations(nodeId: NodeId): Relations;
    haveRelation(nodeId1: NodeId, nodeId2: NodeId): boolean;
    getRelatedNodes(connLineId: ConnLineId): RelatedNodes;
    getNode(nodeId: NodeId): NodeRecord;
    getAllNodes(): NodeRecord[];
    getConnLine(connLineId: ConnLineId): ConnLineRecord;
    getAllConnLines(): ConnLineRecord[];
    removeConnLine(options: RemoveConnLineOptions): RelatedNodes | Record<string, never>;
    clearRouter(): void;
}

export default GraphRouter;
