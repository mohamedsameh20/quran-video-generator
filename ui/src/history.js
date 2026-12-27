// Undo history. One gesture is one step: every change while a slider is dragged (or a burst of key
// presses) joins the step that the first change opened.

/** Changes closer together than this, without a new click, are one step (ms). */
const BURST_MS = 500;

export class History {
	/** @param {() => number} [now] Clock (tests pass their own). */
	constructor(now = () => performance.now()) {
		this.now = now;
		this.reset();
	}

	reset() {
		/** @type {string[]} */
		this.undoStack = [];
		/** @type {string[]} */
		this.redoStack = [];
		this.holding = false;
		this.endStep();
	}

	/** The next change opens a new step. */
	endStep() {
		this.lastChange = -Infinity;
	}

	/** Pointer pressed: a new gesture starts, and lasts until release() however slow it is. */
	press() {
		this.endStep();
		this.holding = true;
	}

	/** Pointer released. */
	release() {
		this.holding = false;
	}

	/** @param {string} before The state before a change. */
	record(before) {
		const now = this.now();
		const joins = this.lastChange > -Infinity && (this.holding || now - this.lastChange < BURST_MS);
		this.lastChange = now;
		this.redoStack = [];
		if (joins) return;
		this.undoStack.push(before);
		if (this.undoStack.length > 200) this.undoStack.shift();
	}

	/**
	 * @param {'undo' | 'redo'} direction
	 * @param {string} current The state now (kept for the opposite direction).
	 * @returns {string | null} The state to go to, null when there is none.
	 */
	step(direction, current) {
		const [from, to] = direction === 'undo' ? [this.undoStack, this.redoStack] : [this.redoStack, this.undoStack];
		const target = from.pop();
		if (target === undefined) return null;
		to.push(current);
		this.endStep();
		return target;
	}
}
