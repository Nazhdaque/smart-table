import Papa from "papaparse";

export class ParseError extends Error {
	constructor(message, details = []) {
		super(message);
		this.name = "ParseError";
		this.details = details;
	}
}

export class Parser {
	#config;
	#abortCtrl = null;

	static #ALLOWED = {
		headers: new Set(["none", "x", "y", "both"]),
		sticky: new Set(["none", "x", "y", "both"]),
		scrollX: new Set(["auto", "none"]),
		merge: new Set(["none", "x", "y", "both"]),
		captionTag: new Set(["h1", "h2", "h3", "h4", "h5", "h6", "span"]),
	};

	constructor(config = {}) {
		this.#config = {
			delimiter: "\t",
			skipEmptyLines: "greedy",
			transform: val => val.trim(),
			...config,
		};
	}

	async load(url) {
		this.#abortCtrl?.abort();
		this.#abortCtrl = new AbortController();

		const response = await fetch(url, { signal: this.#abortCtrl.signal });
		if (!response.ok) {
			throw new ParseError(`HTTP ${response.status}: ${url}`);
		}

		const type = response.headers.get("content-type") || "";
		if (type.includes("text/html")) {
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

		const cleanRaw = raw.replace(/^[\r\n]+|[\r\n]+$/g, "");
		const { data, errors } = Papa.parse(cleanRaw, this.#config);
		if (errors.length > 0) {
			throw new ParseError("TSV syntax error", errors);
		}

		if (!data?.length) {
			return { headers: [], rows: [], meta: {} };
		}

		const { meta, cleanData } = this.#extractMeta(data);
		if (!cleanData.length) {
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

	#extractMeta(data) {
		const meta = {};
		const cleanData = [];
		const pattern = /^settings\s*=\s*(\{[\s\S]*\});?$/;

		for (const row of data) {
			const nonEmpty = row.filter(Boolean);
			const match =
				nonEmpty.length === 1 ? nonEmpty.at(0).match(pattern) : null;

			if (match) {
				Object.assign(meta, this.#parseSettingsObject(match.at(1)));
			} else {
				cleanData.push(row);
			}
		}

		return { meta, cleanData };
	}

	#parseSettingsObject(rawObj) {
		try {
			const jsonReady = rawObj
				.replace(/([{,]\s*)([a-zA-Z0-9_$]+)\s*:/g, '$1"$2":')
				.replace(/,\s*}/g, "}");

			const parsed = JSON.parse(jsonReady);
			const result = {};

			if (typeof parsed.title === "string") {
				result.title = parsed.title.trim();
			}

			for (const [key, allowedSet] of Object.entries(Parser.#ALLOWED)) {
				if (allowedSet.has(parsed[key])) {
					result[key] = parsed[key];
				}
			}

			return result;
		} catch {
			throw new ParseError("Invalid settings object in TSV");
		}
	}
}
