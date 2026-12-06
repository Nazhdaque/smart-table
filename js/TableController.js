import { GridGeometry } from "./GridGeometry.js";
import { TableHighlighter } from "./TableHighlighter.js";

export class TableController {
	static #NAV_KEYS = new Set([
		"ArrowUp",
		"ArrowDown",
		"ArrowLeft",
		"ArrowRight",
		"Home",
		"End",
	]);

	static #DEFAULT_BG_ALPHA = 0.65;
	static #BG_ALPHA_STEP = 0.05;

	#wrap;
	#table;
	#grid;
	#highlighter;
	#onReset;
	#collapsedSticky;
	#initialTextPlace;
	#bgAlpha = TableController.#DEFAULT_BG_ALPHA;
	#focusedCell = null;
	#hoveredHeader = null;
	#mobileQuery = window.matchMedia("(width <= 992px)");
	#abortCtrl = new AbortController();

	constructor(wrap, { onReset } = {}) {
		const table = wrap.querySelector("table");
		if (!table) throw new Error("Table element not found inside wrapper");

		this.#wrap = wrap;
		this.#table = table;
		this.#onReset = onReset;
		this.#wrap.tabIndex = -1;

		const initialSticky = wrap.dataset.sticky ?? "none";
		this.#collapsedSticky = initialSticky !== "none" ? initialSticky : "both";
		this.#initialTextPlace =
			wrap.style.getPropertyValue("--cell-place") || "center";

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
		this.#focusedCell = null;
		this.#hoveredHeader = null;
	}

	resetAppearance() {
		this.#bgAlpha = TableController.#DEFAULT_BG_ALPHA;
		this.#wrap.parentElement?.style.removeProperty("--table-bg-alpha");
		if (this.#initialTextPlace === "start") {
			this.#wrap.style.setProperty("--cell-place", "start");
		} else {
			this.#wrap.style.removeProperty("--cell-place");
		}
		this.#wrap.dataset.sticky = this.#collapsedSticky;
		document.body.removeAttribute("data-wide");
	}

	#syncTabIndex() {
		const isMobile = this.#mobileQuery.matches;
		const visible = this.#grid.getVisibleCells(isMobile);

		if (!this.#focusedCell || !visible.includes(this.#focusedCell)) {
			this.#focusedCell = visible.at(0) ?? null;
		}

		for (const cell of this.#grid.interactiveCells) {
			const isVisible = visible.includes(cell);
			const isMobileHeader =
				isMobile && isVisible && this.#grid.getMeta(cell)?.isRowHeader;
			const isTabbable =
				cell === this.#focusedCell ||
				isMobileHeader ||
				(isVisible && this.#highlighter.isPinned(cell));

			cell.tabIndex = isTabbable ? 0 : -1;
		}
	}

	#setFocus(nextCell) {
		if (!nextCell || nextCell === this.#focusedCell) return;
		this.#focusedCell = nextCell;
		this.#syncTabIndex();
		this.#focusedCell.focus();
	}

	#resolveCell(target) {
		const cell = target?.closest?.("th, td");
		return cell && this.#table.contains(cell) ? cell : null;
	}

	#isTypingTarget(target) {
		const tag = target?.tagName;
		return (
			tag === "INPUT" ||
			tag === "TEXTAREA" ||
			Boolean(target?.isContentEditable)
		);
	}

	#bindEvents() {
		const { signal } = this.#abortCtrl;

		this.#mobileQuery.addEventListener(
			"change",
			() => this.#onViewportChange(),
			{
				signal,
			},
		);
		this.#wrap.addEventListener("focusout", e => this.#onFocusOut(e), {
			signal,
		});
		this.#table.addEventListener("pointerover", e => this.#onPointerOver(e), {
			signal,
		});
		this.#table.addEventListener("pointerout", e => this.#onPointerOut(e), {
			signal,
		});
		this.#table.addEventListener("focusin", e => this.#onFocusIn(e), {
			signal,
		});
		this.#table.addEventListener("click", e => this.#onClick(e), { signal });
		this.#table.addEventListener("keydown", e => this.#onTableKeyDown(e), {
			signal,
		});
		window.addEventListener("keydown", e => this.#onWindowKeyDown(e), {
			signal,
		});
	}

	#onViewportChange() {
		this.#hoveredHeader = null;
		this.#highlighter.clearHover();
		this.#syncTabIndex();
	}

	#onFocusOut(e) {
		if (this.#wrap.contains(e.relatedTarget)) return;

		this.#highlighter.releaseSuppression();
		this.#highlighter.clearHover();
		this.#focusedCell = null;
		this.#syncTabIndex();
	}

	#onPointerOver(e) {
		const cell = this.#resolveCell(e.target);
		const th = cell && this.#grid.getMeta(cell)?.isAxisHeader ? cell : null;

		if (!th || th === this.#hoveredHeader) return;

		this.#hoveredHeader = th;
		this.#highlighter.highlightAxis(th);
	}

	#onPointerOut(e) {
		const cell = this.#resolveCell(e.target);
		if (!cell || cell !== this.#hoveredHeader) return;
		if (cell.contains(e.relatedTarget)) return;

		this.#hoveredHeader = null;
		this.#highlighter.releaseSuppression(cell);
		this.#highlighter.clearHover();
	}

	#onFocusIn(e) {
		const cell = this.#resolveCell(e.target);
		if (!cell) return;

		if (e.target !== cell) {
			this.#highlighter.releaseSuppression();
			this.#highlighter.clearHover();
			return;
		}

		if (this.#focusedCell && this.#focusedCell !== cell) {
			this.#highlighter.releaseSuppression();
		}
		this.#focusedCell = cell;
		this.#syncTabIndex();

		if (cell.matches(":focus-visible")) {
			const isAxis = this.#grid.getMeta(cell)?.isAxisHeader;
			this.#highlighter.highlightAxis(isAxis ? cell : null);
		}
	}

	#onClick(e) {
		if (e.target.closest?.("a") || window.getSelection()?.toString()) return;
		const cell = this.#resolveCell(e.target);
		if (cell) {
			this.#highlighter.togglePin(cell);
			this.#syncTabIndex();
		}
	}

	#onTableKeyDown(e) {
		if (e.shiftKey) return;

		const cell = this.#resolveCell(e.target);
		if (!cell) return;

		if (e.key === "Enter" || e.key === " ") {
			e.preventDefault();
			this.#highlighter.togglePin(cell);
			this.#syncTabIndex();
			return;
		}

		if (!TableController.#NAV_KEYS.has(e.key)) return;
		e.preventDefault();

		this.#highlighter.releaseSuppression();
		const next = this.#grid.findNeighbor(cell, e.key, {
			ctrlKey: e.ctrlKey || e.metaKey,
			isMobile: this.#mobileQuery.matches,
		});
		if (next) this.#setFocus(next);
	}

	#onWindowKeyDown(e) {
		if (e.key === "Escape") {
			this.#highlighter.clearAllPins();
			this.#syncTabIndex();
			return;
		}

		if (this.#isTypingTarget(e.target)) return;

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
			return;
		}

		this.#handleShortcuts(e);
	}

	#handleShortcuts(e) {
		if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;

		if (e.key === "Backspace") {
			e.preventDefault();
			this.resetAppearance();
			this.#onReset?.();
			return;
		}

		if (e.code === "KeyT") {
			e.preventDefault();
			const current = this.#wrap.style.getPropertyValue("--cell-place");
			const next = current === "start" ? "center" : "start";
			this.#wrap.style.setProperty("--cell-place", next);
			return;
		}

		if (e.code === "Equal" || e.code === "Minus") {
			e.preventDefault();
			const delta =
				e.code === "Equal"
					? -TableController.#BG_ALPHA_STEP
					: TableController.#BG_ALPHA_STEP;
			this.#adjustBackgroundDim(delta);
			return;
		}

		const actions = {
			ArrowRight: () => document.body.setAttribute("data-wide", ""),
			ArrowLeft: () => document.body.removeAttribute("data-wide"),
			ArrowDown: () => (this.#wrap.dataset.sticky = "none"),
			ArrowUp: () => (this.#wrap.dataset.sticky = this.#collapsedSticky),
		};

		const action = actions[e.key];
		if (!action) return;

		e.preventDefault();
		action();
	}

	#adjustBackgroundDim(delta) {
		this.#bgAlpha = Math.min(
			0.95,
			Math.max(0, Number((this.#bgAlpha + delta).toFixed(2))),
		);
		this.#wrap.parentElement?.style.setProperty(
			"--table-bg-alpha",
			String(this.#bgAlpha),
		);
	}
}
