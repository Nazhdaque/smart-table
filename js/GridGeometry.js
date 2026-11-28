export class GridGeometry {
	static #AXIS_SELECTOR = 'thead th, tbody th[scope="row"]';

	#table;
	#bodyCells;
	#interactiveCells;
	#coords = new WeakMap();

	/** @param {HTMLTableElement} table */
	constructor(table) {
		this.#table = table;
		this.#bodyCells = [...table.querySelectorAll("tbody th, tbody td")];
		this.#interactiveCells = [...table.querySelectorAll("th, td")].filter(
			c => !c.hasAttribute("data-merged") && c.textContent.trim() !== "",
		);
		this.#cacheCoordinates();
	}

	get bodyCells() {
		return this.#bodyCells;
	}

	get interactiveCells() {
		return this.#interactiveCells;
	}

	getVisibleCells() {
		return this.#interactiveCells.filter(c => c.getClientRects().length > 0);
	}

	getMeta(cell) {
		return this.#coords.get(cell);
	}

	getAxisCells(th) {
		const head = this.#coords.get(th);
		if (!head) return [];

		return this.#bodyCells.filter(cell => {
			if (cell === th || cell.hasAttribute("data-merged")) return false;
			const box = this.#coords.get(cell);
			return head.isColHeader
				? box.c1 <= head.c2 && box.c2 >= head.c1
				: box.r1 <= head.r2 && box.r2 >= head.r1;
		});
	}

	findNeighbor(current, key, { ctrlKey = false, isMobile = false } = {}) {
		const visible = this.getVisibleCells();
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

	#cacheCoordinates() {
		for (const cell of [...this.#table.querySelectorAll("th, td")]) {
			this.#coords.set(cell, {
				c1: Number(cell.dataset.c1),
				c2: Number(cell.dataset.c2),
				r1: Number(cell.dataset.r1),
				r2: Number(cell.dataset.r2),
				isColHeader: cell.parentElement?.parentElement?.tagName === "THEAD",
				isAxisHeader: cell.matches(GridGeometry.#AXIS_SELECTOR),
			});
		}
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
		return visible
			.filter(el => {
				const box = this.#coords.get(el);
				return box.r1 <= cur.r2 && box.r2 >= cur.r1;
			})
			.sort((a, b) => {
				const boxA = this.#coords.get(a);
				const boxB = this.#coords.get(b);
				return toEnd ? boxB.c2 - boxA.c2 : boxA.c1 - boxB.c1;
			})
			.at(0);
	}

	#findGrid(visible, current, cur, key) {
		const isHorizontal = key === "ArrowLeft" || key === "ArrowRight";
		const step = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1;

		return (
			visible
				.filter(el => {
					if (el === current) return false;
					const box = this.#coords.get(el);
					return isHorizontal
						? (step > 0 ? box.c1 > cur.c2 : box.c2 < cur.c1) &&
								box.r1 <= cur.r2 &&
								box.r2 >= cur.r1
						: (step > 0 ? box.r1 > cur.r2 : box.r2 < cur.r1) &&
								box.c1 <= cur.c2 &&
								box.c2 >= cur.c1;
				})
				.sort((a, b) => {
					const boxA = this.#coords.get(a);
					const boxB = this.#coords.get(b);
					const dA = isHorizontal
						? step > 0
							? boxA.c1 - cur.c2
							: cur.c1 - boxA.c2
						: step > 0
							? boxA.r1 - cur.r2
							: cur.r1 - boxA.r2;
					const dB = isHorizontal
						? step > 0
							? boxB.c1 - cur.c2
							: cur.c1 - boxB.c2
						: step > 0
							? boxB.r1 - cur.r2
							: cur.r1 - boxB.r2;
					const cross = isHorizontal
						? Math.abs(boxA.r1 - cur.r1) - Math.abs(boxB.r1 - cur.r1)
						: Math.abs(boxA.c1 - cur.c1) - Math.abs(boxB.c1 - cur.c1);
					return dA - dB || cross;
				})
				.at(0) ?? null
		);
	}
}
