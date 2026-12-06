export class TableHighlighter {
	#table;
	#grid;
	#isMobile;

	#hoverCells = [];
	#pinnedHeaders = new Set();
	#pinnedCells = new Set();
	#axisPinCounts = new WeakMap();
	#suppressedHeader = null;

	constructor(table, grid, isMobileFn) {
		this.#table = table;
		this.#grid = grid;
		this.#isMobile = isMobileFn;
	}

	destroy() {
		this.clearHover();
		this.clearAllPins();
	}

	isPinned(cell) {
		return this.#pinnedHeaders.has(cell) || this.#pinnedCells.has(cell);
	}

	highlightAxis(th) {
		this.clearHover();
		if (this.#isMobile() || !th || th === this.#suppressedHeader) return;

		const cells = this.#grid.getAxisCells(th);
		if (!cells.length) return;

		this.#resetTransition(cells);

		this.#hoverCells = cells;
		for (let i = 0; i < cells.length; i++) {
			cells[i].style.setProperty("--axis-idx", String(i));
			cells[i].dataset.axisHover = "";
		}
	}

	clearHover() {
		if (!this.#hoverCells.length) return;

		for (const cell of this.#hoverCells) {
			delete cell.dataset.axisHover;
			cell.style.removeProperty("--axis-idx");
		}
		this.#hoverCells = [];
	}

	releaseSuppression(th = null) {
		if (!th || this.#suppressedHeader === th) {
			this.#suppressedHeader = null;
		}
	}

	togglePin(cell) {
		const meta = this.#grid.getMeta(cell);
		if (!meta || !cell.textContent.trim()) return;

		if (meta.isAxisHeader) {
			this.#toggleAxisPin(cell);
		} else {
			this.#toggleCellPin(cell);
		}
	}

	clearAllPins() {
		this.#suppressedHeader = null;

		for (const th of this.#pinnedHeaders) {
			this.#setPinAttribute(th, false);
			this.#updateAxisCounts(th, -1);
		}
		this.#pinnedHeaders.clear();

		for (const cell of this.#pinnedCells) {
			this.#setPinAttribute(cell, false);
		}
		this.#pinnedCells.clear();
	}

	#toggleAxisPin(th) {
		if (this.#isMobile()) return;

		this.#suppressedHeader = th;
		this.clearHover();

		const isPinning = !this.#pinnedHeaders.has(th);
		if (isPinning) {
			this.#pinnedHeaders.add(th);
		} else {
			this.#pinnedHeaders.delete(th);
		}

		this.#setPinAttribute(th, isPinning);
		this.#updateAxisCounts(th, isPinning ? 1 : -1);
	}

	#toggleCellPin(cell) {
		const isPinning = !this.#pinnedCells.has(cell);
		if (isPinning) {
			this.#pinnedCells.add(cell);
		} else {
			this.#pinnedCells.delete(cell);
		}
		this.#setPinAttribute(cell, isPinning);
	}

	#updateAxisCounts(th, delta) {
		const cells = this.#grid.getAxisCells(th);
		const changed = [];

		for (const cell of cells) {
			const prev = this.#axisPinCounts.get(cell) ?? 0;
			const next = Math.max(0, prev + delta);
			this.#axisPinCounts.set(cell, next);

			if ((prev === 0 && next > 0) || (prev > 0 && next === 0)) {
				changed.push({ cell, active: next > 0 });
			}
		}

		if (!changed.length) return;

		for (const { cell, active } of changed) {
			cell.style.transition = "none";
			if (active) {
				cell.dataset.axisPinned = "";
			} else {
				delete cell.dataset.axisPinned;
			}
		}
		void this.#table.offsetWidth;
		for (const { cell } of changed) {
			cell.style.removeProperty("transition");
		}
	}

	#setPinAttribute(el, pinned) {
		if (pinned) {
			el.dataset.pinned = "";
			el.setAttribute("aria-selected", "true");
		} else {
			delete el.dataset.pinned;
			el.removeAttribute("aria-selected");
		}
	}

	#resetTransition(cells) {
		for (const cell of cells) {
			cell.style.transition = "none";
		}
		void this.#table.offsetWidth;
		for (const cell of cells) {
			cell.style.removeProperty("transition");
		}
	}
}
