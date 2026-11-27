import "/css/main.css";
import { settings } from "./settings.js";
import { Parser, ParseError } from "./Parser.js";
import { Builder } from "./Builder.js";
import { DropZone } from "./DropZone.js";

class App {
	#parser;
	#builder;
	#root;
	#settings;
	#dropZone;

	constructor(selector, cfg) {
		this.#root = document.querySelector(selector);
		if (!this.#root) {
			throw new Error(`Root element "${selector}" not found`);
		}

		this.#settings = cfg;
		this.#parser = new Parser();
		this.#builder = new Builder(cfg);
	}

	async init() {
		this.#dropZone = new DropZone(window, {
			onData: raw => this.#renderRaw(raw),
			onError: err => this.#onError(err),
		});

		try {
			const data = await this.#parser.load(this.#settings.dataUrl);
			this.#mount(data);
		} catch (err) {
			this.#onError(err);
		}
	}

	destroy() {
		this.#dropZone?.destroy();
		this.#root.replaceChildren();
	}

	#renderRaw(raw) {
		try {
			const data = this.#parser.parse(raw);
			this.#mount(data);
		} catch (err) {
			this.#onError(err);
		}
	}

	#mount(data) {
		const view = this.#builder.build(data);
		this.#root.replaceChildren(view);
	}

	#onError(err) {
		if (err.name === "AbortError") return;

		if (err instanceof ParseError) {
			console.error(`[${err.name}] ${err.message}`, err.details);
		} else {
			console.error(err);
		}
	}
}

const app = new App("#app", settings);
app.init();
