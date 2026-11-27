import { ParseError } from "./Parser.js";

export class DropZone {
	#target;
	#onData;
	#onError;
	#overlay;
	#abortCtrl;
	#depth = 0;

	constructor(target, { onData, onError }) {
		this.#target = target;
		this.#onData = onData;
		this.#onError = onError;
		this.#abortCtrl = new AbortController();
		this.#overlay = this.#createOverlay();
		this.#bindEvents();
	}

	destroy() {
		this.#abortCtrl.abort();
		this.#overlay.remove();
	}

	#createOverlay() {
		const el = document.createElement("div");
		el.className = "drop-overlay";
		el.textContent = "Отпустите .tsv файл для загрузки";
		document.body.appendChild(el);
		return el;
	}

	#bindEvents() {
		const { signal } = this.#abortCtrl;

		this.#target.addEventListener(
			"dragenter",
			e => {
				if (!this.#hasFiles(e)) return;
				e.preventDefault();
				this.#depth++;
				this.#overlay.classList.add("is-active");
			},
			{ signal },
		);

		this.#target.addEventListener(
			"dragover",
			e => {
				if (!this.#hasFiles(e)) return;
				e.preventDefault();
				e.dataTransfer.dropEffect = "copy";
			},
			{ signal },
		);

		this.#target.addEventListener(
			"dragleave",
			e => {
				if (!this.#hasFiles(e)) return;
				this.#depth--;
				if (this.#depth <= 0) {
					this.#resetOverlay();
				}
			},
			{ signal },
		);

		this.#target.addEventListener(
			"drop",
			async e => {
				e.preventDefault();
				this.#resetOverlay();

				const file = e.dataTransfer?.files?.[0];
				if (file) {
					await this.#handleFile(file);
				}
			},
			{ signal },
		);

		document.addEventListener(
			"paste",
			async e => {
				const file = e.clipboardData?.files?.[0];
				if (file) {
					e.preventDefault();
					await this.#handleFile(file);
					return;
				}

				const text = e.clipboardData?.getData("text/plain");
				if (text?.includes("\t")) {
					e.preventDefault();
					this.#onData(text, "Clipboard");
				}
			},
			{ signal },
		);
	}

	#resetOverlay() {
		this.#depth = 0;
		this.#overlay.classList.remove("is-active");
	}

	#hasFiles(e) {
		return Array.from(e.dataTransfer?.types || []).includes("Files");
	}

	async #handleFile(file) {
		try {
			const validExt = /\.(tsv|txt|tab)$/i.test(file.name);
			if (!validExt && !file.type.startsWith("text/")) {
				throw new ParseError(`Unsupported file format: ${file.name}`);
			}

			const text = await file.text();
			const title = file.name.replace(/\.[^/.]+$/, "");
			this.#onData(text, title);
		} catch (err) {
			this.#onError?.(err);
		}
	}
}
