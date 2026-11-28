export class DropZone {
	#onData;
	#onError;
	#overlay;
	#dragDepth = 0;
	#abortCtrl = new AbortController();

	/**
	 * @param {EventTarget} target
	 * @param {{ onData: (raw: string) => void, onError?: (err: Error) => void }} callbacks
	 */
	constructor(target, { onData, onError }) {
		this.#onData = onData;
		this.#onError = onError ?? console.error;
		this.#overlay = this.#createOverlay();
		this.#bindEvents(target);
	}

	destroy() {
		this.#abortCtrl.abort();
		this.#overlay.remove();
	}

	#createOverlay() {
		const el = document.createElement("div");
		el.className = "drop-overlay";
		el.textContent = "Перетащите .tsv файл сюда";
		document.body.append(el);
		return el;
	}

	#setActive(state) {
		this.#overlay.classList.toggle("is-active", state);
	}

	#bindEvents(target) {
		const { signal } = this.#abortCtrl;

		target.addEventListener(
			"dragenter",
			e => {
				if (!e.dataTransfer?.types.includes("Files")) return;
				e.preventDefault();
				if (++this.#dragDepth === 1) {
					this.#setActive(true);
				}
			},
			{ signal },
		);

		target.addEventListener(
			"dragover",
			e => {
				if (!e.dataTransfer?.types.includes("Files")) return;
				e.preventDefault();
				e.dataTransfer.dropEffect = "copy";
			},
			{ signal },
		);

		target.addEventListener(
			"dragleave",
			() => {
				if (--this.#dragDepth <= 0) {
					this.#dragDepth = 0;
					this.#setActive(false);
				}
			},
			{ signal },
		);

		target.addEventListener(
			"drop",
			e => {
				e.preventDefault();
				this.#dragDepth = 0;
				this.#setActive(false);

				const file = e.dataTransfer?.files?.[0];
				if (file) {
					this.#readFile(file);
				}
			},
			{ signal },
		);

		target.addEventListener(
			"paste",
			e => {
				const tag = e.target?.tagName;
				if (
					tag === "INPUT" ||
					tag === "TEXTAREA" ||
					e.target?.isContentEditable
				) {
					return;
				}

				const text = e.clipboardData?.getData("text/plain");
				if (text?.trim()) {
					e.preventDefault();
					this.#onData(text);
				}
			},
			{ signal },
		);
	}

	/** @param {File} file */
	async #readFile(file) {
		if (!/\.(tsv|txt|tab)$/i.test(file.name)) {
			this.#onError(new Error(`Unsupported file format: ${file.name}`));
			return;
		}

		try {
			const content = await file.text();
			this.#onData(content);
		} catch {
			this.#onError(new Error(`Failed to read file: ${file.name}`));
		}
	}
}
