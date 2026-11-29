import { GridGeometry } from "./GridGeometry.js";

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
	#collapsedSticky;
	#focusedCell = null;
	#hoverCells = [];
	#pinnedHeaders = new Set();
	#mobileQuery = window.matchMedia("(width <= 992px)");
	#abortCtrl = new AbortController();

	/** @param {HTMLElement} wrap */
	constructor(wrap) {
		const table = wrap.querySelector("table");
		if (!table) throw new Error("Table element not found inside wrapper");

		this.#wrap = wrap;
		this.#table = table;

		const initial = wrap.dataset.sticky ?? "none";
		this.#collapsedSticky =
			initial === "x" || initial === "both" ? "both" : "y";

		this.#grid = new GridGeometry(table);
		this.#syncTabIndex();
		this.#bindEvents();
	}

	destroy() {
		this.#abortCtrl.abort();
		this.#pinnedHeaders.clear();
	}

	#syncTabIndex() {
		const visible = this.#grid.getVisibleCells();
		if (!this.#focusedCell || this.#focusedCell.getClientRects().length === 0) {
			this.#focusedCell = visible.at(0) ?? null;
		}

		for (const cell of this.#grid.interactiveCells) {
			cell.tabIndex = cell === this.#focusedCell ? 0 : -1;
		}

		this.#wrap.tabIndex = visible.length > 0 ? 0 : -1;
	}

	#setFocus(nextCell) {
		if (!nextCell || nextCell === this.#focusedCell) return;
		if (this.#focusedCell) this.#focusedCell.tabIndex = -1;
		this.#focusedCell = nextCell;
		this.#focusedCell.tabIndex = 0;
		this.#focusedCell.focus();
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

	#togglePin(cell) {
		const meta = this.#grid.getMeta(cell);
		if (!meta || !cell.textContent.trim()) return;

		if (meta.isAxisHeader) {
			if (this.#mobileQuery.matches) return;

			const wasPinned = this.#pinnedHeaders.delete(cell);
			wasPinned
				? delete cell.dataset.pinned
				: (this.#pinnedHeaders.add(cell), (cell.dataset.pinned = ""));
			wasPinned
				? cell.removeAttribute("aria-selected")
				: cell.setAttribute("aria-selected", "true");
			this.#syncPinnedAxes();
			return;
		}

		const pinned = cell.toggleAttribute("data-pinned");
		pinned
			? cell.setAttribute("aria-selected", "true")
			: cell.removeAttribute("aria-selected");
	}

	#clearAllPins() {
		this.#pinnedHeaders.clear();
		for (const el of this.#table.querySelectorAll(
			"[data-pinned], [data-axis-pinned]",
		)) {
			delete el.dataset.pinned;
			delete el.dataset.axisPinned;
			el.removeAttribute("aria-selected");
		}
	}

	#highlightAxis(th) {
		this.#clearHover();
		if (this.#mobileQuery.matches || !th) return;
		this.#hoverCells = this.#grid.getAxisCells(th);
		this.#hoverCells.forEach((cell, idx) => {
			cell.style.setProperty("--axis-idx", String(idx));
			cell.dataset.axisHover = "";
		});
	}

	#clearHover() {
		for (const el of this.#hoverCells) {
			delete el.dataset.axisHover;
			el.style.removeProperty("--axis-idx");
		}
		this.#hoverCells = [];
	}

	#handleLayoutShortcut(e) {
		if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return false;

		const actions = {
			ArrowRight: () => document.body.setAttribute("data-wide", ""),
			ArrowLeft: () => document.body.removeAttribute("data-wide"),
			ArrowDown: () => (this.#wrap.dataset.sticky = "none"),
			ArrowUp: () => (this.#wrap.dataset.sticky = this.#collapsedSticky),
		};

		const action = actions[e.key];
		if (!action) return false;

		e.preventDefault();
		action();
		return true;
	}

	#bindEvents() {
		const { signal } = this.#abortCtrl;
		let isPointerDown = false;

		const resetPointer = () => (isPointerDown = false);
		window.addEventListener("pointerdown", () => (isPointerDown = true), {
			signal,
			capture: true,
		});
		window.addEventListener("pointerup", resetPointer, {
			signal,
			capture: true,
		});
		window.addEventListener("pointercancel", resetPointer, {
			signal,
			capture: true,
		});
		window.addEventListener("blur", resetPointer, { signal });

		this.#mobileQuery.addEventListener("change", () => this.#syncTabIndex(), {
			signal,
		});

		this.#wrap.addEventListener(
			"focus",
			() => {
				if (isPointerDown) return this.#wrap.blur();
				this.#syncTabIndex();
				this.#wrap.tabIndex = -1;
				this.#focusedCell?.focus();
			},
			{ signal },
		);

		this.#wrap.addEventListener(
			"focusout",
			e => {
				if (!this.#wrap.contains(e.relatedTarget)) {
					this.#clearHover();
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
					this.#highlightAxis(th);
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
					const active = document.activeElement;
					active &&
					this.#table.contains(active) &&
					this.#grid.getMeta(active)?.isAxisHeader
						? this.#highlightAxis(active)
						: this.#clearHover();
				}
			},
			{ signal },
		);

		this.#table.addEventListener(
			"focusin",
			e => {
				const cell = e.target.closest("th, td");
				if (!cell || !this.#table.contains(cell)) return;

				if (this.#focusedCell) this.#focusedCell.tabIndex = -1;
				this.#focusedCell = cell;
				this.#focusedCell.tabIndex = 0;
				this.#wrap.tabIndex = -1;

				this.#highlightAxis(
					this.#grid.getMeta(cell)?.isAxisHeader ? cell : null,
				);
			},
			{ signal },
		);

		this.#table.addEventListener(
			"click",
			e => {
				if (e.target.closest("a") || window.getSelection()?.toString()) return;
				const cell = e.target.closest("th, td");
				if (cell && this.#table.contains(cell)) this.#togglePin(cell);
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
					return this.#togglePin(cell);
				}

				if (!TableNavigator.#NAV_KEYS.has(e.key)) return;
				e.preventDefault();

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
				if (e.key === "Escape") return this.#clearAllPins();

				const tag = e.target?.tagName;
				if (
					tag === "INPUT" ||
					tag === "TEXTAREA" ||
					e.target?.isContentEditable
				)
					return;

				this.#handleLayoutShortcut(e);
			},
			{ signal },
		);
	}
}
