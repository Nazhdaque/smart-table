export class TableHighlighter {
	#table;
	#grid;
	#isMobile;
	#hoverCells = [];
	#pinnedHeaders = new Set();
	#suppressedHeader = null;

	constructor(table, grid, isMobileFn) {
		this.#table = table;
		this.#grid = grid;
		this.#isMobile = isMobileFn;
	}

	destroy() {
		this.clearHover();
		this.#pinnedHeaders.clear();
		this.#suppressedHeader = null;
	}

	highlightAxis(th) {
		this.clearHover();
		if (this.#isMobile() || !th || th === this.#suppressedHeader) return;

		this.#hoverCells = this.#grid.getAxisCells(th);
		for (let i = 0; i < this.#hoverCells.length; i++) {
			const cell = this.#hoverCells[i];
			cell.style.setProperty("--axis-idx", String(i));
			cell.dataset.axisHover = "";
		}
	}

	clearHover() {
		for (const el of this.#hoverCells) {
			delete el.dataset.axisHover;
			el.style.removeProperty("--axis-idx");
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
			if (this.#isMobile()) return;

			const wasPinned = this.#pinnedHeaders.delete(cell);
			if (wasPinned) {
				delete cell.dataset.pinned;
				cell.removeAttribute("aria-selected");
				this.#suppressedHeader = cell;
				this.clearHover();
			} else {
				this.#pinnedHeaders.add(cell);
				cell.dataset.pinned = "";
				cell.setAttribute("aria-selected", "true");
				this.#suppressedHeader = null;
			}
			this.#syncPinnedAxes();
			return;
		}

		const pinned = cell.toggleAttribute("data-pinned");
		pinned
			? cell.setAttribute("aria-selected", "true")
			: cell.removeAttribute("aria-selected");
	}

	clearAllPins() {
		this.#pinnedHeaders.clear();
		this.#suppressedHeader = null;
		for (const el of this.#table.querySelectorAll(
			"[data-pinned], [data-axis-pinned]",
		)) {
			delete el.dataset.pinned;
			delete el.dataset.axisPinned;
			el.removeAttribute("aria-selected");
		}
	}

	#syncPinnedAxes() {
		for (const cell of this.#grid.bodyCells) {
			delete cell.dataset.axisPinned;
		}
		for (const th of this.#pinnedHeaders) {
			for (const cell of this.#grid.getAxisCells(th)) {
				cell.dataset.axisPinned = "";
			}
		}
	}
}
