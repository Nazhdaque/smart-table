export class Builder {
	static #LINK_PATTERN =
		/(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"']+))/g;

	#baseOpts;

	constructor(opts = {}) {
		this.#baseOpts = Object.freeze({
			title: "",
			headers: "both",
			sticky: "none",
			scrollX: "auto",
			merge: "none",
			captionTag: "h1",
			...opts,
		});
	}

	/**
	 * @param {{ headers: string[], rows: string[][], meta?: Record<string, string> }} data
	 * @param {string} [fallbackTitle]
	 * @returns {HTMLElement}
	 */
	build({ headers, rows, meta = {} }, fallbackTitle = "") {
		const opts = { ...this.#baseOpts, ...meta };
		const title = meta.title ?? fallbackTitle ?? opts.title;

		const hasColHeaders = opts.headers === "x" || opts.headers === "both";
		const hasRowHeaders = opts.headers === "y" || opts.headers === "both";

		const table = document.createElement("table");
		const colCount = headers.length || rows?.length || 1;
		table.style.setProperty("--col-count", String(colCount));

		if (title) {
			table.append(this.#createCaption(title, opts.captionTag));
		}

		if (hasColHeaders && headers.length > 0) {
			table.append(this.#createThead(headers, opts.merge));
		}

		const bodyRows = hasColHeaders ? rows : [headers, ...rows];
		if (bodyRows.length > 0) {
			table.append(
				this.#createTbody(bodyRows, headers, {
					hasColHeaders,
					hasRowHeaders,
					merge: opts.merge,
					rowOffset: hasColHeaders && headers.length > 0 ? 1 : 0,
				}),
			);
		}

		return this.#wrap(table, opts);
	}

	/**
	 * @param {{ headers: string[], rows: string[][], meta?: Record<string, string> }} data
	 * @param {string} [fallbackTitle]
	 */
	toHtml(data, fallbackTitle = "") {
		return this.#formatHtml(this.build(data, fallbackTitle).outerHTML);
	}

	#wrap(table, opts) {
		const wrap = document.createElement("div");
		wrap.className = "table-wrap";
		wrap.tabIndex = -1;
		wrap.dataset.sticky = opts.sticky;
		wrap.dataset.scrollX = opts.scrollX;
		wrap.append(table);
		return wrap;
	}

	#createCaption(title, captionTag) {
		const caption = document.createElement("caption");
		const heading = document.createElement(captionTag);
		heading.textContent = title;
		caption.append(heading);
		return caption;
	}

	#createThead(headers, merge) {
		const thead = document.createElement("thead");
		const tr = document.createElement("tr");
		const [headRow] = this.#computeSpans([headers], {
			merge: merge === "x" || merge === "both" ? "x" : "none",
		});

		headRow.forEach((meta, idx) => {
			const c1 = idx + 1;
			const th = document.createElement("th");
			th.scope = "col";
			this.#renderContent(th, meta.val);
			th.style.setProperty("--col", String(c1));
			th.dataset.c1 = String(c1);
			th.dataset.c2 = String(c1 + meta.colSpan - 1);
			th.dataset.r1 = "1";
			th.dataset.r2 = "1";

			if (meta.colSpan > 1) {
				th.style.setProperty("--col-span", String(meta.colSpan));
				th.setAttribute("colspan", String(meta.colSpan));
			}
			if (meta.merged) {
				th.dataset.merged = "";
			}

			tr.append(th);
		});

		thead.append(tr);
		return thead;
	}

	#createTbody(
		rows,
		headers,
		{ hasColHeaders, hasRowHeaders, merge, rowOffset },
	) {
		const tbody = document.createElement("tbody");
		const grid = this.#computeSpans(rows, { merge });

		grid.forEach((rowCells, rIdx) => {
			const tr = document.createElement("tr");
			const r1 = rIdx + 1 + rowOffset;

			rowCells.forEach((meta, cIdx) => {
				const isRowHead = hasRowHeaders && cIdx === 0;
				const colName = hasColHeaders ? headers[cIdx] : "";
				const cell = this.#createCell(meta.val, colName, isRowHead);

				const c1 = cIdx + 1;
				cell.style.setProperty("--col", String(c1));
				cell.dataset.c1 = String(c1);
				cell.dataset.c2 = String(c1 + meta.colSpan - 1);
				cell.dataset.r1 = String(r1);
				cell.dataset.r2 = String(r1 + meta.rowSpan - 1);

				if (meta.colSpan > 1) {
					cell.style.setProperty("--col-span", String(meta.colSpan));
					cell.setAttribute("colspan", String(meta.colSpan));
				}
				if (meta.rowSpan > 1) {
					cell.style.setProperty("--row-span", String(meta.rowSpan));
					cell.setAttribute("rowspan", String(meta.rowSpan));
				}
				if (meta.merged) {
					cell.dataset.merged = "";
				}

				tr.append(cell);
			});

			tbody.append(tr);
		});

		return tbody;
	}

	#computeSpans(rows, { merge }) {
		const mergeX = merge === "x" || merge === "both";
		const mergeY = merge === "y" || merge === "both";

		const grid = rows.map(row =>
			row.map(val => ({ val, colSpan: 1, rowSpan: 1, merged: false })),
		);

		if (mergeX) {
			for (const row of grid) {
				for (let c = 0; c < row.length; c++) {
					const cell = row[c];
					if (!cell || cell.merged || !cell.val) continue;

					let span = 1;
					while (c + span < row.length && row[c + span].val === cell.val) {
						row[c + span].merged = true;
						span++;
					}
					cell.colSpan = span;
				}
			}
		}

		if (mergeY) {
			const colCount = grid?.length ?? 0;
			for (let c = 0; c < colCount; c++) {
				for (let r = 0; r < grid.length; r++) {
					const cell = grid[r]?.[c];
					if (!cell || cell.merged || !cell.val) continue;

					let span = 1;
					while (
						r + span < grid.length &&
						grid[r + span]?.[c] &&
						!grid[r + span][c].merged &&
						grid[r + span][c].val === cell.val &&
						grid[r + span][c].colSpan === cell.colSpan
					) {
						for (let k = 0; k < cell.colSpan; k++) {
							grid[r + span][c + k].merged = true;
						}
						span++;
					}
					cell.rowSpan = span;
				}
			}
		}

		return grid;
	}

	#createCell(val, colName, isRowHead) {
		const el = document.createElement(isRowHead ? "th" : "td");
		if (isRowHead) {
			el.scope = "row";
		} else if (colName) {
			el.dataset.cell = colName;
		}
		this.#renderContent(el, val);
		return el;
	}

	#renderContent(el, val) {
		if (!val || !val.includes("http")) {
			el.textContent = val;
			return;
		}

		let lastIndex = 0;
		for (const match of val.matchAll(Builder.#LINK_PATTERN)) {
			const [full, , mdLabel, mdUrl, rawUrl] = match;
			const start = match.index;

			if (start > lastIndex) {
				el.append(document.createTextNode(val.slice(lastIndex, start)));
			}

			const link = document.createElement("a");
			link.href = mdUrl ?? rawUrl;
			link.textContent = mdLabel ?? rawUrl;
			link.target = "_blank";
			link.rel = "noopener noreferrer";
			el.append(link);

			lastIndex = start + full.length;
		}

		if (lastIndex < val.length) {
			el.append(document.createTextNode(val.slice(lastIndex)));
		}
	}

	#formatHtml(html) {
		let indent = 0;
		return html
			.replace(/>\s*</g, ">\n<")
			.split("\n")
			.map(line => {
				if (line.startsWith("</")) indent = Math.max(0, indent - 1);
				const formatted = `${"\t".repeat(indent)}${line}`;
				if (
					line.startsWith("<") &&
					!line.startsWith("</") &&
					!line.includes("</")
				) {
					indent++;
				}
				return formatted;
			})
			.join("\n");
	}
}
