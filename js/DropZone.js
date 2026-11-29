export class DropZone {
	static #IMAGE_EXT = /\.(webp|png|jpe?g|avif|gif|svg)$/i;
	static #DATA_EXT = /\.(tsv|txt|tab)$/i;

	#onData;
	#onImage;
	#onError;
	#overlay;
	#dragDepth = 0;
	#abortCtrl = new AbortController();

	constructor(target, { onData, onImage, onError }) {
		this.#onData = onData;
		this.#onImage = onImage;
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
		el.textContent = "Перетащите .tsv файл или изображение фона сюда";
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
			e => {
				if (!e.dataTransfer?.types.includes("Files")) return;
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
				if (!e.dataTransfer?.types.includes("Files")) return;
				e.preventDefault();
				this.#dragDepth = 0;
				this.#setActive(false);

				const file = e.dataTransfer?.files?.[0];
				if (file) {
					this.#handleFile(file);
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

				const imageFile = [...(e.clipboardData?.files ?? [])].find(f =>
					this.#isImage(f),
				);
				if (imageFile) {
					e.preventDefault();
					this.#onImage?.(imageFile);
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

	#isImage(file) {
		return (
			file.type.startsWith("image/") || DropZone.#IMAGE_EXT.test(file.name)
		);
	}

	async #handleFile(file) {
		if (this.#isImage(file)) {
			this.#onImage?.(file);
			return;
		}

		if (!DropZone.#DATA_EXT.test(file.name)) {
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
