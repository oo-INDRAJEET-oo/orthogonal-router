// Every error thrown on purpose by the router carries one of these codes, so callers do not match messages.
const ErrorCode = Object.freeze({
    INVALID_ARGUMENT: 'INVALID_ARGUMENT',
    UNSUPPORTED_SHAPE: 'UNSUPPORTED_SHAPE',
    NODE_NOT_FOUND: 'NODE_NOT_FOUND',
    CONN_LINE_NOT_FOUND: 'CONN_LINE_NOT_FOUND',
    DUPLICATE_ID: 'DUPLICATE_ID',
    NODE_OVERLAP: 'NODE_OVERLAP',
    OUT_OF_BOUNDS: 'OUT_OF_BOUNDS',
    SELF_CONNECTION: 'SELF_CONNECTION',
    NO_PATH: 'NO_PATH',
    INVALID_ROUTE: 'INVALID_ROUTE',
    ALGORITHM_ERROR: 'ALGORITHM_ERROR',
});

class RouterError extends Error {

    code;

    constructor(code, message, options = undefined) {
        super(message, options);
        this.name = 'RouterError';
        this.code = code;
    }

}

export { RouterError, ErrorCode };
