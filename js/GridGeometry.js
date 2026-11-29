export class GridGeometry {
	static #AXIS_SELECTOR = 'thead th, tbody th[scope="row"]';

	#bodyCells;
	#interactiveCells;
	#desktopCells;
	#mobileCells;
	#coords = new WeakMap();
	#axisCache = new WeakMap();

	constructor(table) {
		const allCells = [...table.querySelectorAll("th, td")];
		this.#bodyCells = [];
		this.#interactiveCells = [];
		this.#desktopCells = [];
		this.#mobileCells = [];

		for (const cell of allCells) {
			const isColHeader =
				cell.parentElement?.parentElement?.tagName === "THEAD";
			const isRowHeader = !isColHeader && cell.matches('th[scope="row"]');
			const isAxisHeader = isColHeader || isRowHeader;
			const isMerged = cell.hasAttribute("data-merged");
			const isEmpty = cell.textContent.trim() === "";

			if (!isColHeader) {
				this.#bodyCells.push(cell);
			}

			this.#coords.set(cell, {
				c1: Number(cell.dataset.c1),
				c2: Number(cell.dataset.c2),
				r1: Number(cell.dataset.r1),
				r2: Number(cell.dataset.r2),
				isColHeader,
				isAxisHeader,
			});

			if (!isEmpty) {
				if (!isMerged) {
					this.#interactiveCells.push(cell);
					this.#desktopCells.push(cell);
				}
				if (!isColHeader && (!isMerged || isRowHeader)) {
					this.#mobileCells.push(cell);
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

	#findLinear(visible, current, key) {
		if (key === "Home") return visible.at(0);
		if (key === "End") return visible.at(-1);

		const idx = visible.indexOf(current);
		if (idx === -1) return visible.at(0);

		const delta = key === "ArrowDown" || key === "ArrowRight" ? 1 : -1;
		return visible.at(Math.max(0, Math.min(visible.length - 1, idx + delta)));
	}

	#findRowEdge(visible, cur, toEnd) {
		let best = null;
		let bestEdge = toEnd ? -Infinity : Infinity;

		for (const el of visible) {
			const box = this.#coords.get(el);
			if (box.r1 > cur.r2 || box.r2 < cur.r1) continue;

			if (toEnd ? box.c2 > bestEdge : box.c1 < bestEdge) {
				bestEdge = toEnd ? box.c2 : box.c1;
				best = el;
			}
		}

		return best;
	}

	#findGrid(visible, current, cur, key) {
		const isHorizontal = key === "ArrowLeft" || key === "ArrowRight";
		const step = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1;

		let best = null;
		let bestPrimary = Infinity;
		let bestCross = Infinity;

		for (const el of visible) {
			if (el === current) continue;
			const box = this.#coords.get(el);

			const inDirection = isHorizontal
				? (step > 0 ? box.c1 > cur.c2 : box.c2 < cur.c1) &&
					box.r1 <= cur.r2 &&
					box.r2 >= cur.r1
				: (step > 0 ? box.r1 > cur.r2 : box.r2 < cur.r1) &&
					box.c1 <= cur.c2 &&
					box.c2 >= cur.c1;

			if (!inDirection) continue;

			const primary = isHorizontal
				? step > 0
					? box.c1 - cur.c2
					: cur.c1 - box.c2
				: step > 0
					? box.r1 - cur.r2
					: cur.r1 - box.r2;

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
}
