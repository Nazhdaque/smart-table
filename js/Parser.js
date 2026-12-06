import Papa from "papaparse";

export class ParseError extends Error {
	constructor(message, details = []) {
		super(message);
		this.name = "ParseError";
		this.details = details;
	}
}

export class Parser {
	static #SCHEMA = Object.freeze({
		headers: new Set(["none", "x", "y", "both"]),
		sticky: new Set(["none", "x", "y", "both"]),
		scrollX: new Set(["auto", "none"]),
		merge: new Set(["none", "x", "y", "both"]),
		captionTag: new Set(["h1", "h2", "h3", "h4", "h5", "h6", "span", "p"]),
		text: new Set(["center", "start"]),
	});

	static #META_PATTERN = /^settings\s*=\s*\{([\s\S]*)\}\s*;?$/;
	static #PAIR_PATTERN =
		/([a-zA-Z_$][\w$]*)\s*:\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([a-zA-Z0-9_$-]+))/g;

	#config;
	#abortCtrl = null;

	constructor(config = {}) {
		this.#config = Object.freeze({
			delimiter: "\t",
			quoteChar: "\0",
			skipEmptyLines: "greedy",
			transform: val => val.trim(),
			...config,
		});
	}

	abort() {
		this.#abortCtrl?.abort();
		this.#abortCtrl = null;
	}

	async load(url) {
		this.abort();
		const ctrl = new AbortController();
		this.#abortCtrl = ctrl;

		try {
			const response = await fetch(url, { signal: ctrl.signal });
			if (!response.ok) {
				throw new ParseError(`HTTP ${response.status}: ${url}`);
			}

			const contentType = response.headers.get("content-type") ?? "";
			if (contentType.includes("text/html")) {
				throw new ParseError(`File not found: ${url}`);
			}

			const text = await response.text();
			if (text.trimStart().toLowerCase().startsWith("<!doctype")) {
				throw new ParseError(`Invalid TSV content: ${url}`);
			}

			return this.parse(text);
		} finally {
			if (this.#abortCtrl === ctrl) {
				this.#abortCtrl = null;
			}
		}
	}

	parse(raw) {
		if (typeof raw !== "string" || !raw.trim()) {
			throw new ParseError("Empty TSV input");
		}

		const normalized = raw.replace(/^[\r\n]+|[\r\n]+$/g, "");
		const { data, errors } = Papa.parse(normalized, { ...this.#config });

		const fatalErrors = errors.filter(err => err.type !== "FieldMismatch");
		if (fatalErrors.length > 0) {
			throw new ParseError("TSV syntax error", fatalErrors);
		}

		const { meta, rows: rawClean } = this.#extractMeta(data ?? []);
		const cleanData = this.#trimTrailingEmptyCols(rawClean);

		if (cleanData.length === 0) {
			return { headers: [], rows: [], meta };
		}

		const [headers, ...rawRows] = cleanData;
		const width = headers.length;
		const rows = rawRows.map(row => this.#normalizeRowWidth(row, width));

		return { headers, rows, meta };
	}

	#trimTrailingEmptyCols(rows) {
		if (!rows.length) return rows;

		let maxCols = 0;
		for (const row of rows) {
			for (let i = row.length - 1; i >= maxCols; i--) {
				if (row[i] !== "") {
					maxCols = i + 1;
					break;
				}
			}
		}

		return maxCols === 0 ? [] : rows.map(row => row.slice(0, maxCols));
	}

	#normalizeRowWidth(row, width) {
		if (row.length === width) return row;
		return row.length < width
			? [...row, ...Array(width - row.length).fill("")]
			: row.slice(0, width);
	}

	#extractMeta(data) {
		const meta = {};
		const rows = [];

		for (const row of data) {
			const singleCell = this.#getSingleNonEmptyCell(row);
			const match = singleCell?.match(Parser.#META_PATTERN);

			if (match) {
				Object.assign(meta, this.#parseSettings(match[1]));
			} else {
				rows.push(row);
			}
		}

		return { meta, rows };
	}

	#getSingleNonEmptyCell(row) {
		let candidate = null;
		for (let i = 0; i < row.length; i++) {
			if (!row[i]) continue;
			if (candidate !== null) return null;
			candidate = row[i];
		}
		return candidate;
	}

	#parseSettings(body) {
		const result = {};
		let matchedAny = false;

		for (const match of body.matchAll(Parser.#PAIR_PATTERN)) {
			matchedAny = true;
			const [, key, dqVal, sqVal, bareVal] = match;
			const rawVal = dqVal ?? sqVal ?? bareVal ?? "";
			const val = rawVal.replace(/\\(["'\\])/g, "$1").trim();

			if (key === "title") {
				result.title = val;
				continue;
			}

			if (Parser.#SCHEMA[key]?.has(val)) {
				result[key] = val;
			}
		}

		if (!matchedAny && body.trim()) {
			throw new ParseError("Invalid settings object in TSV");
		}

		return result;
	}
}
