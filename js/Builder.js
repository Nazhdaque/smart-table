export class Builder {
	#baseOpts;

	constructor(opts = {}) {
		this.#baseOpts = {
			title: "",
			headers: "both",
			sticky: "none",
			scrollX: "auto",
			merge: "none",
			captionTag: "h1",
			...opts,
		};
	}

	build({ headers, rows, meta = {} }, fallbackTitle = "") {
		const opts = { ...this.#baseOpts, ...meta };
		const title = meta.title ?? fallbackTitle ?? opts.title;

		const hasColHeaders = opts.headers === "x" || opts.headers === "both";
		const hasRowHeaders = opts.headers === "y" || opts.headers === "both";

		const table = document.createElement("table");
		const colCount = headers.length || rows?.length || 1;
		table.style.setProperty("--col-count", String(colCount));

		if (title) {
			table.appendChild(this.#caption(title, opts.captionTag));
		}

		if (hasColHeaders && headers.length) {
			table.appendChild(this.#thead(headers));
		}

		const bodyRows = hasColHeaders ? rows : [headers, ...rows];
		if (bodyRows.length) {
			table.appendChild(
				this.#tbody(bodyRows, headers, {
					hasColHeaders,
					hasRowHeaders,
					merge: opts.merge,
				}),
			);
		}

		return this.#wrap(table, opts);
	}

	toHtml(data, fallbackTitle = "") {
		return this.#format(this.build(data, fallbackTitle).outerHTML);
	}

	#wrap(table, opts) {
		const wrap = document.createElement("div");
		wrap.className = "table-wrap";
		wrap.dataset.sticky = opts.sticky;
		wrap.dataset.scrollX = opts.scrollX;
		wrap.appendChild(table);
		return wrap;
	}

	#caption(title, captionTag) {
		const caption = document.createElement("caption");
		const heading = document.createElement(captionTag);
		heading.textContent = title;
		caption.appendChild(heading);
		return caption;
	}

	#thead(headers) {
		const thead = document.createElement("thead");
		const tr = document.createElement("tr");
		const frag = document.createDocumentFragment();

		headers.forEach((text, idx) => {
			const th = document.createElement("th");
			th.scope = "col";
			th.textContent = text;
			th.style.setProperty("--col", String(idx + 1));
			frag.appendChild(th);
		});

		tr.appendChild(frag);
		thead.appendChild(tr);
		return thead;
	}

	#tbody(rows, headers, { hasColHeaders, hasRowHeaders, merge }) {
		const tbody = document.createElement("tbody");
		const frag = document.createDocumentFragment();
		const grid = this.#computeSpans(rows, { hasRowHeaders, merge });

		grid.forEach(rowCells => {
			const tr = document.createElement("tr");

			rowCells.forEach((meta, cIdx) => {
				const isRowHead = hasRowHeaders && cIdx === 0;
				const colName = hasColHeaders ? headers[cIdx] : "";
				const cell = this.#cell(meta.val, colName, isRowHead);

				cell.style.setProperty("--col", String(cIdx + 1));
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

				tr.appendChild(cell);
			});

			frag.appendChild(tr);
		});

		tbody.appendChild(frag);
		return tbody;
	}

	#computeSpans(rows, { hasRowHeaders, merge }) {
		const mergeX = merge === "x" || merge === "both";
		const mergeY = merge === "y" || merge === "both";
		const startCol = hasRowHeaders ? 1 : 0;

		const grid = rows.map(row =>
			row.map(val => ({ val, colSpan: 1, rowSpan: 1, merged: false })),
		);

		if (mergeX) {
			for (let r = 0; r < grid.length; r++) {
				for (let c = startCol; c < grid[r].length; c++) {
					const cell = grid[r][c];
					if (!cell || cell.merged || !cell.val) continue;

					let span = 1;
					while (
						c + span < grid[r].length &&
						grid[r][c + span].val === cell.val
					) {
						grid[r][c + span].merged = true;
						span++;
					}
					cell.colSpan = span;
				}
			}
		}

		if (mergeY) {
			const colCount = grid?.[0]?.length || 0;
			for (let c = startCol; c < colCount; c++) {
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

	#cell(val, colName, isRowHead) {
		if (isRowHead) {
			const th = document.createElement("th");
			th.scope = "row";
			th.textContent = val;
			return th;
		}

		const td = document.createElement("td");
		if (colName) {
			td.dataset.cell = colName;
		}
		td.textContent = val;
		return td;
	}

	#format(html) {
		let indent = 0;
		return html
			.replace(/>\s*</g, ">\n<")
			.split("\n")
			.map(line => {
				if (/^<\/\w/.test(line)) indent = Math.max(0, indent - 1);
				const res = "\t".repeat(indent) + line;
				if (/^<\w[^>]*[^/]>.*$/.test(line) && !line.includes("</")) indent++;
				return res;
			})
			.join("\n");
	}
}
