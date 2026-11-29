import { GridGeometry } from "./GridGeometry.js";
import { TableHighlighter } from "./TableHighlighter.js";

export class TableNavigator {
	static #NAV_KEYS = new Set([
		"ArrowUp",
		"ArrowDown",
		"ArrowLeft",
		"ArrowRight",
		"Home",
		"End",
	]);

	#wrap;
	#table;
	#grid;
	#highlighter;
	#focusedCell = null;
	#mobileQuery = window.matchMedia("(width <= 992px)");
	#abortCtrl = new AbortController();

	constructor(wrap) {
		const table = wrap.querySelector("table");
		if (!table) throw new Error("Table element not found inside wrapper");

		this.#wrap = wrap;
		this.#table = table;
		this.#wrap.tabIndex = -1;
		this.#grid = new GridGeometry(table);
		this.#highlighter = new TableHighlighter(
			table,
			this.#grid,
			() => this.#mobileQuery.matches,
		);

		this.#syncTabIndex();
		this.#bindEvents();
	}

	destroy() {
		this.#abortCtrl.abort();
		this.#highlighter.destroy();
	}

	#syncTabIndex() {
		const isMobile = this.#mobileQuery.matches;
		const visible = this.#grid.getVisibleCells(isMobile);

		if (!this.#focusedCell || !visible.includes(this.#focusedCell)) {
			this.#focusedCell = visible.at(0) ?? null;
		}

		for (const cell of this.#grid.interactiveCells) {
			cell.tabIndex = cell === this.#focusedCell ? 0 : -1;
		}
	}

	#setFocus(nextCell) {
		if (!nextCell || nextCell === this.#focusedCell) return;
		if (this.#focusedCell) this.#focusedCell.tabIndex = -1;
		this.#focusedCell = nextCell;
		this.#focusedCell.tabIndex = 0;
		this.#focusedCell.focus();
	}

	#bindEvents() {
		const { signal } = this.#abortCtrl;

		this.#mobileQuery.addEventListener(
			"change",
			() => {
				this.#highlighter.clearHover();
				this.#syncTabIndex();
			},
			{ signal },
		);

		this.#wrap.addEventListener(
			"focusout",
			e => {
				if (!this.#wrap.contains(e.relatedTarget)) {
					this.#highlighter.releaseSuppression();
					this.#highlighter.clearHover();
					this.#focusedCell = null;
					this.#syncTabIndex();
				}
			},
			{ signal },
		);

		this.#table.addEventListener(
			"pointerover",
			e => {
				const th = e.target.closest("th, td");
				if (
					th &&
					this.#table.contains(th) &&
					this.#grid.getMeta(th)?.isAxisHeader
				) {
					this.#highlighter.highlightAxis(th);
				}
			},
			{ signal },
		);

		this.#table.addEventListener(
			"pointerout",
			e => {
				const th = e.target.closest("th, td");
				if (
					th &&
					this.#grid.getMeta(th)?.isAxisHeader &&
					!th.contains(e.relatedTarget)
				) {
					this.#highlighter.releaseSuppression(th);
					this.#highlighter.clearHover();
				}
			},
			{ signal },
		);

		this.#table.addEventListener(
			"focusin",
			e => {
				const cell = e.target.closest("th, td");
				if (!cell || !this.#table.contains(cell) || e.target !== cell) return;

				if (this.#focusedCell && this.#focusedCell !== cell) {
					this.#highlighter.releaseSuppression();
				}
				if (this.#focusedCell) this.#focusedCell.tabIndex = -1;
				this.#focusedCell = cell;
				this.#focusedCell.tabIndex = 0;

				if (cell.matches(":focus-visible")) {
					this.#highlighter.highlightAxis(
						this.#grid.getMeta(cell)?.isAxisHeader ? cell : null,
					);
				}
			},
			{ signal },
		);

		this.#table.addEventListener(
			"click",
			e => {
				if (e.target.closest("a") || window.getSelection()?.toString()) return;
				const cell = e.target.closest("th, td");
				if (cell && this.#table.contains(cell)) {
					this.#highlighter.togglePin(cell);
				}
			},
			{ signal },
		);

		this.#table.addEventListener(
			"keydown",
			e => {
				if (e.shiftKey) return;

				const cell = e.target.closest("th, td");
				if (!cell || !this.#table.contains(cell)) return;

				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					return this.#highlighter.togglePin(cell);
				}

				if (!TableNavigator.#NAV_KEYS.has(e.key)) return;
				e.preventDefault();

				this.#highlighter.releaseSuppression();
				const next = this.#grid.findNeighbor(cell, e.key, {
					ctrlKey: e.ctrlKey || e.metaKey,
					isMobile: this.#mobileQuery.matches,
				});
				if (next) this.#setFocus(next);
			},
			{ signal },
		);

		window.addEventListener(
			"keydown",
			e => {
				if (e.key === "Escape") {
					this.#highlighter.clearAllPins();
					return;
				}

				if (
					e.key === "Tab" &&
					!e.shiftKey &&
					!e.ctrlKey &&
					!e.metaKey &&
					!e.altKey
				) {
					const active = document.activeElement;
					if (active === document.body || active === this.#wrap) {
						this.#syncTabIndex();
						if (this.#focusedCell) {
							e.preventDefault();
							this.#focusedCell.focus();
						}
					}
				}
			},
			{ signal },
		);
	}
}
