// Min-heap keyed by priority, ties broken by a secondary value; lookups and priority updates are O(log n).
class PriorityQueue {

    constructor() {
        this.heap = [];
        this.valueToNodeMapper = new Map();
        this.valueToHeapIndex = new Map();
    }

    _parent(i) { return Math.floor((i - 1) / 2); }
    _left(i) { return 2 * i + 1; }
    _right(i) { return 2 * i + 2; }

    _isHigherPriority(entry, otherEntry) {
        if (entry.priority !== otherEntry.priority) {
            return entry.priority < otherEntry.priority;
        }
        return entry.tieBreaker < otherEntry.tieBreaker;
    }

    _swap(i, j) {
        [this.heap[i], this.heap[j]] = [this.heap[j], this.heap[i]];
        this.valueToHeapIndex.set(this.heap[i].value, i);
        this.valueToHeapIndex.set(this.heap[j].value, j);
    }

    _heapifyUp(index) {
        while (index > 0) {
            let parent = this._parent(index);
            if (!this._isHigherPriority(this.heap[index], this.heap[parent])) return;
            this._swap(index, parent);
            index = parent;
        }
    }

    _heapifyDown(index) {
        while (true) {
            let left = this._left(index);
            let right = this._right(index);
            let highest = index;

            if (left < this.heap.length && this._isHigherPriority(this.heap[left], this.heap[highest])) {
                highest = left;
            }
            if (right < this.heap.length && this._isHigherPriority(this.heap[right], this.heap[highest])) {
                highest = right;
            }

            if (highest === index) return;
            this._swap(index, highest);
            index = highest;
        }
    }

    enqueue(value, priority, node = undefined, tieBreaker = 0) {
        if (this.contains(value)) {
            this.updatePriority(value, priority, node, tieBreaker);
            return;
        }

        this.heap.push({ value, priority, tieBreaker });
        if(node){
            node.fn = priority;
        }
        this.valueToNodeMapper.set(value, node);
        this.valueToHeapIndex.set(value, this.heap.length - 1);
        this._heapifyUp(this.heap.length - 1);
    }

    dequeue() {
        if (this.isEmpty()) return null;

        const top = this.heap[0];
        const end = this.heap.pop();

        if (this.heap.length > 0) {
            this.heap[0] = end;
            this.valueToHeapIndex.set(end.value, 0);
            this._heapifyDown(0);
        }

        let node = this.valueToNodeMapper.get(top.value);
        this.valueToNodeMapper.delete(top.value);
        this.valueToHeapIndex.delete(top.value);

        return node;
    }

    getNode(value) {
        return this.valueToNodeMapper.get(value);
    }

    isEmpty() {
        return this.heap.length === 0;
    }

    contains(value) {
        return this.valueToNodeMapper.has(value);
    }

    // Only ever raises priority (lowers the number); a worse priority is ignored.
    updatePriority(value, newPriority, node = undefined, tieBreaker = 0) {
        let index = this.valueToHeapIndex.get(value);
        if (index === undefined) return;

        let candidate = { priority: newPriority, tieBreaker };
        if (!this._isHigherPriority(candidate, this.heap[index])) return;

        this.heap[index].priority = newPriority;
        this.heap[index].tieBreaker = tieBreaker;
        if (node) {
            node.fn = newPriority;
            this.valueToNodeMapper.set(value, node);
        }

        this._heapifyUp(index);
    }

    print() {
        console.log(this.heap.map(item => `Value: ${item.value}, Priority: ${item.priority}`));
    }

    getOpenSetKeyList(){
        return this.heap.map(item => item.value);
    }

}

export { PriorityQueue };
