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
	#wrap = null;
	#collapsedSticky = "both";
	#dropZone = null;
	#navigator = null;
	#bgObjectUrl = null;
	#abortCtrl = new AbortController();

	constructor(selector, cfg) {
		const root = document.querySelector(selector);
		if (!root) throw new Error(`Root element "${selector}" not found`);

		this.#root = root;
		this.#settings = cfg;
		this.#parser = new Parser();
		this.#builder = new Builder(cfg);
	}

	async init() {
		const { signal } = this.#abortCtrl;

		this.#dropZone = new DropZone(window, {
			onData: raw => this.#renderRaw(raw, { syncUrl: true }),
			onImage: file => this.#setBackground(file),
			onError: err => this.#handleError(err),
		});

		window.addEventListener("hashchange", () => this.#loadInitial(), {
			signal,
		});
		window.addEventListener("keydown", e => this.#handleGlobalKeydown(e), {
			signal,
		});

		await this.#loadInitial();
	}

	destroy() {
		this.#abortCtrl.abort();
		this.#parser.abort();
		this.#dropZone?.destroy();
		this.#navigator?.destroy();
		this.#resetBackground();
		this.#root.replaceChildren();
		this.#wrap = null;
	}

	#handleGlobalKeydown(e) {
		if (e.altKey && e.key === "Backspace") {
			e.preventDefault();
			this.#resetBackground();
			if (location.hash) {
				history.replaceState(null, "", location.pathname + location.search);
				this.#loadDefault();
			}
			return;
		}

		const tag = e.target?.tagName;
		if (tag === "INPUT" || tag === "TEXTAREA" || e.target?.isContentEditable) {
			return;
		}

		this.#handleLayoutShortcut(e);
	}

	#handleLayoutShortcut(e) {
		if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || !this.#wrap) {
			return;
		}

		const actions = {
			ArrowRight: () => document.body.setAttribute("data-wide", ""),
			ArrowLeft: () => document.body.removeAttribute("data-wide"),
			ArrowDown: () => (this.#wrap.dataset.sticky = "none"),
			ArrowUp: () => (this.#wrap.dataset.sticky = this.#collapsedSticky),
		};

		const action = actions[e.key];
		if (!action) return;

		e.preventDefault();
		action();
	}

	#setBackground(file) {
		if (this.#bgObjectUrl) {
			URL.revokeObjectURL(this.#bgObjectUrl);
		}
		this.#bgObjectUrl = URL.createObjectURL(file);
		document.body.style.setProperty(
			"--page-bg",
			`linear-gradient(oklch(0 0 0 / 0.65), oklch(0 0 0 / 0.65)), url("${this.#bgObjectUrl}")`,
		);
	}

	#resetBackground() {
		if (this.#bgObjectUrl) {
			URL.revokeObjectURL(this.#bgObjectUrl);
			this.#bgObjectUrl = null;
		}
		document.body.style.removeProperty("--page-bg");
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
				} catch {}
			}
		} catch (err) {
			this.#handleError(err);
		}
	}

	#mount(data) {
		this.#navigator?.destroy();
		const view = this.#builder.build(data);
		this.#wrap = view;

		const initialSticky = view.dataset.sticky ?? "none";
		this.#collapsedSticky = initialSticky !== "none" ? initialSticky : "both";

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
