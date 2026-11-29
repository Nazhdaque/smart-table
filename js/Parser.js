import Papa from "papaparse";

export class ParseError extends Error {
	/** @param {string} message @param {unknown[]} [details] */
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

	static #META_PATTERN = /^settings\s*=\s*(\{[\s\S]*\});?$/;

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

	/** @param {string} url */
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

	/** @param {string} raw */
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
		const rows = rawRows.map(row =>
			row.length < width
				? [...row, ...Array(width - row.length).fill("")]
				: row.slice(0, width),
		);

		return { headers, rows, meta };
	}

	/** @param {string[][]} data */
	#extractMeta(data) {
		const meta = {};
		const rows = [];

		for (const row of data) {
			const nonEmpty = row.filter(Boolean);
			const match =
				nonEmpty.length === 1
					? nonEmpty.at(0).match(Parser.#META_PATTERN)
					: null;

			if (match) {
				Object.assign(meta, this.#parseSettings(match.at(1)));
			} else {
				rows.push(row);
			}
		}

		return { meta, rows };
	}

	/** @param {string} rawObj */
	#parseSettings(rawObj) {
		try {
			const jsonReady = rawObj
				.replace(/([{,]\s*)([a-zA-Z0-9_$]+)\s*:/g, '$1"$2":')
				.replace(/,\s*}/g, "}");

			const parsed = JSON.parse(jsonReady);
			const result = {};

			if (typeof parsed.title === "string") {
				result.title = parsed.title.trim();
			}

			for (const [key, allowed] of Object.entries(Parser.#SCHEMA)) {
				if (allowed.has(parsed[key])) {
					result[key] = parsed[key];
				}
			}

			return result;
		} catch {
			throw new ParseError("Invalid settings object in TSV");
		}
	}
}
