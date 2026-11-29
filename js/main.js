import "/css/main.css";
import { settings } from "./settings.js";
import { Parser, ParseError } from "./Parser.js";
import { Builder } from "./Builder.js";
import { TableNavigator } from "./TableNavigator.js";
import { DropZone } from "./DropZone.js";
import { UrlCodec } from "./UrlCodec.js";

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
			onData: raw => this.#renderRaw(raw, { syncUrl: true }),
			onError: err => this.#handleError(err),
		});

		window.addEventListener("hashchange", () => this.#loadInitial());
		window.addEventListener("keydown", e => {
			if (e.altKey && e.key === "Backspace" && location.hash) {
				e.preventDefault();
				history.replaceState(null, "", location.pathname + location.search);
				this.#loadDefault();
			}
		});

		await this.#loadInitial();
	}

	destroy() {
		this.#parser.abort();
		this.#dropZone?.destroy();
		this.#navigator?.destroy();
		this.#root.replaceChildren();
	}

	async #loadInitial() {
		try {
			const fromUrl = await UrlCodec.decode(location.hash);
			if (fromUrl) {
				this.#mount(this.#parser.parse(fromUrl));
				return;
			}
		} catch {
			history.replaceState(null, "", location.pathname + location.search);
		}

		await this.#loadDefault();
	}

	async #loadDefault() {
		try {
			const data = await this.#parser.load(this.#settings.dataUrl);
			this.#mount(data);
		} catch (err) {
			this.#handleError(err);
		}
	}

	async #renderRaw(raw, { syncUrl = false } = {}) {
		try {
			const data = this.#parser.parse(raw);
			this.#mount(data);

			if (syncUrl) {
				try {
					const hash = await UrlCodec.encode(raw);
					const nextUrl = hash ?? location.pathname + location.search;
					history.replaceState(null, "", nextUrl);
				} catch {
					// Игнорируем ограничения браузера на длину URL
				}
			}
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
