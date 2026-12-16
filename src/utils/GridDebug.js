// Debug helpers for inspecting the obstacle grid. Not exported from the package entry.

export function printObstacles(obstacles) {
    console.log("=== Obstacles Grid Map ===");
    for (let [cellKey, sources] of obstacles.entries()) {
        console.log(`Cell [${cellKey}]: ${Array.from(sources).join(', ')}`);
    }
}

// Returns the grid as text ('#' obstacle, 'S' start, 'E' end); also downloads it when running in a browser.
export function exportGridVisualization(obstacles, data, filename = "grid_output.txt") {
    let rows = data.totalRows;
    let cols = data.totalCols;
    let grid = Array.from({ length: rows }, () => Array(cols).fill('.'));

    for (let key of obstacles.keys()) {
        let [col, row] = key.split(',').map(Number);
        if (row >= 0 && row < rows && col >= 0 && col < cols) {
            grid[row][col] = '#';
        }
    }

    if (grid[data.startRow] && grid[data.startRow][data.startCol]) grid[data.startRow][data.startCol] = 'S';
    if (grid[data.endRow] && grid[data.endRow][data.endCol]) grid[data.endRow][data.endCol] = 'E';

    let outputString = grid.map(row => row.join(' ')).join('\n');
    return downloadGridVisualization(outputString, filename);
}

export function downloadGridVisualization(outputString, filename = "grid_output.txt") {
    if (typeof document === 'undefined' || typeof Blob === 'undefined') {
        return outputString;
    }
    let blob = new Blob([outputString], { type: 'text/plain' });
    let link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
    return outputString;
}
