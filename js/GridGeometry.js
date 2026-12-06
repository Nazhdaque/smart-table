export class GridGeometry {
	static #DIR_CONFIG = Object.freeze({
		ArrowRight: { axis: "x", step: 1 },
		ArrowLeft: { axis: "x", step: -1 },
		ArrowDown: { axis: "y", step: 1 },
		ArrowUp: { axis: "y", step: -1 },
	});

	#bodyCells = [];
	#interactiveCells = [];
	#desktopCells = [];
	#mobileCells = [];
	#coords = new WeakMap();
	#axisCache = new WeakMap();

	constructor(table) {
		for (const cell of table.querySelectorAll("th, td")) {
			const isColHeader = cell.closest("thead") !== null;
			const isRowHeader = !isColHeader && cell.matches('th[scope="row"]');
			const isMerged = cell.hasAttribute("data-merged");
			const isEmpty = cell.textContent.trim() === "";

			if (!isColHeader) {
				this.#bodyCells.push(cell);
			}

			this.#coords.set(
				cell,
				this.#extractCoords(cell, isColHeader, isRowHeader),
			);

			if (!isEmpty) {
				const isDesktop = !isMerged;
				const isMobile = !isColHeader && (!isMerged || isRowHeader);

				if (isDesktop) {
					this.#desktopCells.push(cell);
				}
				if (isMobile) {
					this.#mobileCells.push(cell);
				}
				if (isDesktop || isMobile) {
					this.#interactiveCells.push(cell);
				}
			}
		}
	}

	get bodyCells() {
		return this.#bodyCells;
	}

	get interactiveCells() {
		return this.#interactiveCells;
	}

	getVisibleCells(isMobile = false) {
		return isMobile ? this.#mobileCells : this.#desktopCells;
	}

	getMeta(cell) {
		return this.#coords.get(cell);
	}

	getAxisCells(th) {
		const cached = this.#axisCache.get(th);
		if (cached) return cached;

		const head = this.#coords.get(th);
		if (!head) return [];

		const result = this.#bodyCells.filter(cell => {
			if (cell === th || cell.hasAttribute("data-merged")) return false;
			const box = this.#coords.get(cell);
			return head.isColHeader
				? box.c1 <= head.c2 && box.c2 >= head.c1
				: box.r1 <= head.r2 && box.r2 >= head.r1;
		});

		this.#axisCache.set(th, result);
		return result;
	}

	findNeighbor(current, key, { ctrlKey = false, isMobile = false } = {}) {
		const visible = this.getVisibleCells(isMobile);
		if (!visible.length) return null;

		if (ctrlKey && key === "Home") return visible.at(0);
		if (ctrlKey && key === "End") return visible.at(-1);
		if (isMobile) return this.#findLinear(visible, current, key);

		const cur = this.#coords.get(current);
		if (!cur) return null;

		if (key === "Home" || key === "End") {
			return this.#findRowEdge(visible, cur, key === "End");
		}

		return this.#findGrid(visible, current, cur, key);
	}

	#extractCoords(cell, isColHeader, isRowHeader) {
		const c1 = Number(cell.dataset.c1) || cell.cellIndex + 1;
		const r1 =
			Number(cell.dataset.r1) || (cell.parentElement?.rowIndex ?? 0) + 1;
		const c2 = Number(cell.dataset.c2) || c1 + (cell.colSpan || 1) - 1;
		const r2 = Number(cell.dataset.r2) || r1 + (cell.rowSpan || 1) - 1;

		return Object.freeze({
			c1,
			c2,
			r1,
			r2,
			isColHeader,
			isRowHeader,
			isAxisHeader: isColHeader || isRowHeader,
		});
	}

	#findLinear(visible, current, key) {
		if (key === "Home") return visible.at(0);
		if (key === "End") return visible.at(-1);

		const idx = visible.indexOf(current);
		if (idx === -1) return visible.at(0);

		const delta = key === "ArrowDown" || key === "ArrowRight" ? 1 : -1;
		const nextIdx = Math.max(0, Math.min(visible.length - 1, idx + delta));
		return visible.at(nextIdx);
	}

	#findRowEdge(visible, cur, toEnd) {
		let best = null;
		let bestEdge = toEnd ? -Infinity : Infinity;

		for (const el of visible) {
			const box = this.#coords.get(el);
			if (box.r1 > cur.r2 || box.r2 < cur.r1) continue;

			const edge = toEnd ? box.c2 : box.c1;
			if (toEnd ? edge > bestEdge : edge < bestEdge) {
				bestEdge = edge;
				best = el;
			}
		}

		return best;
	}

	#findGrid(visible, current, cur, key) {
		const dir = GridGeometry.#DIR_CONFIG[key];
		if (!dir) return null;

		const isHorizontal = dir.axis === "x";
		let best = null;
		let bestPrimary = Infinity;
		let bestCross = Infinity;

		for (const el of visible) {
			if (el === current) continue;
			const box = this.#coords.get(el);

			const primary = this.#getPrimaryDistance(
				cur,
				box,
				isHorizontal,
				dir.step,
			);
			if (primary <= 0) continue;

			const overlapsCross = isHorizontal
				? box.r1 <= cur.r2 && box.r2 >= cur.r1
				: box.c1 <= cur.c2 && box.c2 >= cur.c1;
			if (!overlapsCross) continue;

			const cross = isHorizontal
				? Math.abs(box.r1 - cur.r1)
				: Math.abs(box.c1 - cur.c1);

			if (
				primary < bestPrimary ||
				(primary === bestPrimary && cross < bestCross)
			) {
				bestPrimary = primary;
				bestCross = cross;
				best = el;
			}
		}

		return best;
	}

	#getPrimaryDistance(cur, box, isHorizontal, step) {
		if (isHorizontal) {
			return step > 0 ? box.c1 - cur.c2 : cur.c1 - box.c2;
		}
		return step > 0 ? box.r1 - cur.r2 : cur.r1 - box.r2;
	}
}
