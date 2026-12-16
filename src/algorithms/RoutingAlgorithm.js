// Contract between GraphRouter and any routing algorithm.
//
// GraphRouter owns the graph state and the public API. An algorithm only answers one question:
// "given this routing problem, what is the orthogonal path?". Extend this class (or implement the
// same `findPath` method) to plug in a different algorithm.
//
// findPath(problem) -> turnPoints
//
// problem (all coordinates are graph-local, treat every field as read-only):
//   start, end        {x, y}  exact points the path must begin and finish on
//   startNodeId       id of the node that owns `start` (its body and buffer are passable)
//   endNodeId         id of the node that owns `end`   (its body and buffer are passable)
//   bounds            {width, height} of the graph; the path must stay inside
//   bufferMargin      free space to keep around every node body
//   nodes             [{nodeId, x, y, width, height}] every node, endpoints included
//   connLines         [{connLineId, lineWidth, turnPoints:[{x, y}]}] existing lines the path must not
//                     touch; empty when the router allows intersections
//
// turnPoints (return value):
//   [{x, y, direction: 'start'}, ...corners, {x, y, direction: 'end'}]
//   starts exactly at `start`, ends exactly at `end`, every segment is axis-aligned, and no point
//   is repeated or lies on a straight line between its neighbours.
//
// When no path exists, throw RouterError(ErrorCode.NO_PATH, message) from utils/RouterError.js. Any other error is
// reported to the caller as a RouterError with code ALGORITHM_ERROR.
class RoutingAlgorithm {

    findPath(problem) {
        throw new Error(`${this.constructor.name} must implement findPath(problem).`);
    }

}

export { RoutingAlgorithm };
