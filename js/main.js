import "/css/main.css";
import { settings } from "./settings.js";
import { Parser, ParseError } from "./Parser.js";
import { Builder } from "./Builder.js";
import { TableNavigator } from "./TableNavigator.js";
import { DropZone } from "./DropZone.js";

class App {
	#root;
	#settings;
	#parser;
	#builder;
	#dropZone = null;
	#navigator = null;

	constructor(selector, cfg) {
		const root = document.querySelector(selector);
		if (!root) throw new Error(`Root element "${selector}" not found`);

		this.#root = root;
		this.#settings = cfg;
		this.#parser = new Parser();
		this.#builder = new Builder(cfg);
	}

	async init() {
		this.#dropZone = new DropZone(window, {
			onData: raw => this.#renderRaw(raw),
			onError: err => this.#handleError(err),
		});

		try {
			const data = await this.#parser.load(this.#settings.dataUrl);
			this.#mount(data);
		} catch (err) {
			this.#handleError(err);
		}
	}

	destroy() {
		this.#parser.abort();
		this.#dropZone?.destroy();
		this.#navigator?.destroy();
		this.#root.replaceChildren();
	}

	#renderRaw(raw) {
		try {
			const data = this.#parser.parse(raw);
			this.#mount(data);
		} catch (err) {
			this.#handleError(err);
		}
	}

	#mount(data) {
		this.#navigator?.destroy();
		const view = this.#builder.build(data);
		this.#root.replaceChildren(view);
		this.#navigator = new TableNavigator(view);
	}

	#handleError(err) {
		if (err instanceof Error && err.name === "AbortError") return;
		if (err instanceof ParseError) {
			console.error(`[${err.name}] ${err.message}`, err.details);
		} else {
			console.error(err);
		}
	}
}

const app = new App("#app", settings);
app.init();
