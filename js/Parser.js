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
		captionTag: new Set(["h1", "h2", "h3", "h4", "h5", "h6", "span"]),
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
		this.#abortCtrl = new AbortController();

		const response = await fetch(url, { signal: this.#abortCtrl.signal });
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

		const { meta, rows: cleanData } = this.#extractMeta(data ?? []);
		if (cleanData.length === 0) {
			return { headers: [], rows: [], meta };
		}

		const [headers, ...rawRows] = cleanData;
		const width = headers.length;
		const rows = rawRows.map(row => {
			if (row.length === width) return row;
			return row.length < width
				? [...row, ...Array(width - row.length).fill("")]
				: row.slice(0, width);
		});

		return { headers, rows, meta };
	}

	#extractMeta(data) {
		const meta = {};
		const rows = [];

		for (const row of data) {
			let nonEmptyCount = 0;
			let candidate = "";

			for (let i = 0; i < row.length; i++) {
				if (row[i]) {
					nonEmptyCount++;
					candidate = row[i];
					if (nonEmptyCount > 1) break;
				}
			}

			const match =
				nonEmptyCount === 1 ? candidate.match(Parser.#META_PATTERN) : null;

			if (match) {
				const [, body] = match;
				Object.assign(meta, this.#parseSettings(body));
			} else {
				rows.push(row);
			}
		}

		return { meta, rows };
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

			const allowed = Parser.#SCHEMA[key];
			if (allowed?.has(val)) {
				result[key] = val;
			}
		}

		if (!matchedAny && body.trim()) {
			throw new ParseError("Invalid settings object in TSV");
		}

		return result;
	}
}
