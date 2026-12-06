import "/css/main.css";
import { settings } from "./settings.js";
import { Parser, ParseError } from "./Parser.js";
import { Builder } from "./Builder.js";
import { TableController } from "./TableController.js";
import { DropZone } from "./DropZone.js";
import { UrlCodec } from "./UrlCodec.js";

class App {
	#root;
	#settings;
	#parser;
	#builder;
	#defaultDocTitle = document.title;
	#dropZone = null;
	#controller = null;
	#bgObjectUrl = null;
	#abortCtrl = null;

	constructor(selector, cfg) {
		const root = document.querySelector(selector);
		if (!root) throw new Error(`Root element "${selector}" not found`);

		this.#root = root;
		this.#settings = cfg;
		this.#parser = new Parser();
		this.#builder = new Builder(cfg);
	}

	async init() {
		this.#abortCtrl?.abort();
		this.#abortCtrl = new AbortController();
		const { signal } = this.#abortCtrl;

		this.#dropZone?.destroy();
		this.#dropZone = new DropZone(window, {
			onData: raw => this.#renderRaw(raw, { syncUrl: true }),
			onImage: file => this.#setBackground(file),
			onError: err => this.#handleError(err),
		});

		window.addEventListener("hashchange", () => this.#loadInitial(), {
			signal,
		});

		await this.#loadInitial();
	}

	destroy() {
		this.#abortCtrl?.abort();
		this.#abortCtrl = null;
		this.#parser.abort();
		this.#dropZone?.destroy();
		this.#dropZone = null;
		this.#controller?.destroy();
		this.#controller = null;
		this.#resetBackground();
		this.#root.replaceChildren();
		document.title = this.#defaultDocTitle;
	}

	#handleReset() {
		this.#resetBackground();
		if (location.hash) {
			history.replaceState(null, "", location.pathname + location.search);
			this.#loadDefault();
		}
	}

	#setBackground(file) {
		if (!(file instanceof Blob)) return;

		if (this.#bgObjectUrl) {
			URL.revokeObjectURL(this.#bgObjectUrl);
		}
		this.#bgObjectUrl = URL.createObjectURL(file);
		this.#root.style.setProperty(
			"--table-bg-image",
			`url("${this.#bgObjectUrl}")`,
		);
	}

	#resetBackground() {
		if (this.#bgObjectUrl) {
			URL.revokeObjectURL(this.#bgObjectUrl);
			this.#bgObjectUrl = null;
		}
		this.#root.style.removeProperty("--table-bg-image");
		this.#root.style.removeProperty("--table-bg-alpha");
	}

	async #loadInitial() {
		this.#parser.abort();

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
		this.#parser.abort();

		try {
			const data = this.#parser.parse(raw);
			this.#mount(data);

			if (syncUrl) {
				try {
					const hash = await UrlCodec.encode(raw);
					const nextUrl = hash ?? location.pathname + location.search;
					history.replaceState(null, "", nextUrl);
				} catch {}
			}
		} catch (err) {
			this.#handleError(err);
		}
	}

	#mount(data) {
		this.#controller?.destroy();
		const view = this.#builder.build(data);

		const pageTitle = data.meta?.title || this.#settings.title;
		document.title = pageTitle || this.#defaultDocTitle;

		this.#root.replaceChildren(view);
		this.#controller = new TableController(view, {
			onReset: () => this.#handleReset(),
		});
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
