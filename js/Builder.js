export class Builder {
	static #LINK_PATTERN =
		/(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"']+))/g;

	static #ALLOWED_CAPTIONS = new Set([
		"h1",
		"h2",
		"h3",
		"h4",
		"h5",
		"h6",
		"span",
		"p",
	]);

	#baseOpts;

	constructor(opts = {}) {
		this.#baseOpts = Object.freeze({
			title: "",
			headers: "both",
			sticky: "none",
			scrollX: "auto",
			merge: "none",
			captionTag: "h1",
			text: "center",
			...opts,
		});
	}

	build({ headers = [], rows = [], meta = {} } = {}, fallbackTitle = "") {
		const opts = { ...this.#baseOpts, ...meta };
		const title = meta.title ?? fallbackTitle ?? opts.title;

		const hasColHeaders = opts.headers === "x" || opts.headers === "both";
		const hasRowHeaders = opts.headers === "y" || opts.headers === "both";

		const table = document.createElement("table");
		const colCount = headers.length || rows.at(0)?.length || 1;
		const showThead = hasColHeaders && headers.length > 0;
		const bodyRows = hasColHeaders
			? rows
			: headers.length
				? [headers, ...rows]
				: rows;
		const totalRows = (showThead ? 1 : 0) + bodyRows.length;

		table.setAttribute("role", "table");
		table.setAttribute("aria-colcount", String(colCount));
		table.setAttribute("aria-rowcount", String(totalRows));
		table.style.setProperty("--col-count", String(colCount));

		const sections = [];

		if (title) {
			sections.push(this.#createCaption(title, opts.captionTag));
		}

		if (showThead) {
			sections.push(this.#createThead(headers, opts.merge));
		}

		if (bodyRows.length > 0) {
			sections.push(
				this.#createTbody(bodyRows, headers, {
					hasColHeaders,
					hasRowHeaders,
					merge: opts.merge,
					rowOffset: showThead ? 1 : 0,
				}),
			);
		}

		table.append(...sections);
		return this.#wrap(table, opts);
	}

	toHtml(data, fallbackTitle = "") {
		return this.#formatHtml(this.build(data, fallbackTitle).outerHTML);
	}

	#wrap(table, opts) {
		const wrap = document.createElement("div");
		wrap.className = "table-wrap";
		wrap.tabIndex = -1;
		wrap.dataset.sticky = opts.sticky;
		wrap.dataset.scrollX = opts.scrollX;
		if (opts.text === "start") {
			wrap.style.setProperty("--cell-place", "start");
		}
		wrap.append(table);
		return wrap;
	}

	#createCaption(title, captionTag) {
		const tag = Builder.#ALLOWED_CAPTIONS.has(captionTag) ? captionTag : "h1";
		const caption = document.createElement("caption");
		const heading = document.createElement(tag);
		heading.textContent = title;
		caption.append(heading);
		return caption;
	}

	#createThead(headers, merge) {
		const thead = document.createElement("thead");
		thead.setAttribute("role", "rowgroup");

		const tr = document.createElement("tr");
		tr.setAttribute("role", "row");
		tr.setAttribute("aria-rowindex", "1");

		const [headRow] = this.#computeSpans([headers], {
			merge: merge === "x" || merge === "both" ? "x" : "none",
		});

		const cells = [];
		for (let idx = 0; idx < headRow.length; idx++) {
			const meta = headRow[idx];
			if (meta.merged) continue;

			const th = document.createElement("th");
			th.scope = "col";
			th.setAttribute("role", "columnheader");
			this.#renderContent(th, meta.val);
			this.#applyGridMeta(th, meta, idx + 1, 1);
			cells.push(th);
		}

		tr.append(...cells);
		thead.append(tr);
		return thead;
	}

	#createTbody(
		rows,
		headers,
		{ hasColHeaders, hasRowHeaders, merge, rowOffset },
	) {
		const tbody = document.createElement("tbody");
		tbody.setAttribute("role", "rowgroup");

		const grid = this.#computeSpans(rows, { merge });
		const trList = [];

		for (let rIdx = 0; rIdx < grid.length; rIdx++) {
			const rowCells = grid[rIdx];
			const tr = document.createElement("tr");
			const r1 = rIdx + 1 + rowOffset;
			tr.setAttribute("role", "row");
			tr.setAttribute("aria-rowindex", String(r1));

			const cells = [];
			for (let cIdx = 0; cIdx < rowCells.length; cIdx++) {
				const meta = rowCells[cIdx];
				const isRowHead = hasRowHeaders && cIdx === 0;
				if (meta.merged && !isRowHead) continue;

				const colName = hasColHeaders ? headers[cIdx] : "";
				const cell = this.#createCell(meta.val, colName, isRowHead);
				this.#applyGridMeta(cell, meta, cIdx + 1, r1);

				if (meta.merged) {
					cell.dataset.merged = "";
					cell.setAttribute("aria-hidden", "true");
				}

				cells.push(cell);
			}

			tr.append(...cells);
			trList.push(tr);
		}

		tbody.append(...trList);
		return tbody;
	}

	#applyGridMeta(el, meta, c1, r1) {
		el.setAttribute("aria-colindex", String(c1));
		el.style.setProperty("--col", String(c1));
		el.dataset.c1 = String(c1);
		el.dataset.c2 = String(c1 + meta.colSpan - 1);
		el.dataset.r1 = String(r1);
		el.dataset.r2 = String(r1 + meta.rowSpan - 1);

		if (meta.colSpan > 1) {
			el.style.setProperty("--col-span", String(meta.colSpan));
			el.setAttribute("colspan", String(meta.colSpan));
			el.setAttribute("aria-colspan", String(meta.colSpan));
		}

		if (meta.rowSpan > 1) {
			el.style.setProperty("--row-span", String(meta.rowSpan));
			el.setAttribute("rowspan", String(meta.rowSpan));
			el.setAttribute("aria-rowspan", String(meta.rowSpan));
		}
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
			const colCount = grid.at(0)?.length ?? 0;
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
			el.setAttribute("role", "rowheader");
		} else {
			el.setAttribute("role", "cell");
			if (colName) {
				el.dataset.cell = colName;
			}
		}
		this.#renderContent(el, val);
		return el;
	}

	#renderContent(el, val) {
		if (!val) return;

		const wrapper = document.createElement("span");

		if (!val.includes("http")) {
			wrapper.textContent = val;
			el.append(wrapper);
			return;
		}

		const nodes = [];
		let lastIndex = 0;

		for (const match of val.matchAll(Builder.#LINK_PATTERN)) {
			const [full, , mdLabel, mdUrl, rawUrl] = match;
			const start = match.index;
			const href = this.#sanitizeUrl(mdUrl ?? rawUrl);

			if (!href) continue;

			if (start > lastIndex) {
				nodes.push(document.createTextNode(val.slice(lastIndex, start)));
			}

			const link = document.createElement("a");
			link.href = href;
			link.textContent = mdLabel ?? rawUrl;
			link.target = "_blank";
			link.rel = "noopener noreferrer";
			nodes.push(link);

			lastIndex = start + full.length;
		}

		if (lastIndex < val.length) {
			nodes.push(document.createTextNode(val.slice(lastIndex)));
		}

		wrapper.append(...nodes);
		el.append(wrapper);
	}

	#sanitizeUrl(rawUrl) {
		try {
			const parsed = new URL(rawUrl);
			return parsed.protocol === "http:" || parsed.protocol === "https:"
				? parsed.href
				: null;
		} catch {
			return null;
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
