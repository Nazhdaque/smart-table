export class DropZone {
	static #IMAGE_EXT = /\.(webp|png|jpe?g|avif|gif|svg)$/i;
	static #DATA_EXT = /\.(tsv|txt|tab)$/i;
	static #MAX_DATA_BYTES = 5 * 1024 * 1024;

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

	#resetDrag() {
		this.#dragDepth = 0;
		this.#overlay.classList.remove("is-active");
	}

	#hasFiles(e) {
		return Boolean(e.dataTransfer?.types.includes("Files"));
	}

	#bindEvents(target) {
		const { signal } = this.#abortCtrl;

		target.addEventListener("dragenter", e => this.#onDragEnter(e), { signal });
		target.addEventListener("dragover", e => this.#onDragOver(e), { signal });
		target.addEventListener("dragleave", e => this.#onDragLeave(e), { signal });
		target.addEventListener("drop", e => this.#onDrop(e), { signal });
		target.addEventListener("paste", e => this.#onPaste(e), { signal });
		window.addEventListener("blur", () => this.#resetDrag(), { signal });
		window.addEventListener(
			"keydown",
			e => {
				if (e.key === "Escape" && this.#dragDepth > 0) {
					this.#resetDrag();
				}
			},
			{ signal },
		);
	}

	#onDragEnter(e) {
		if (!this.#hasFiles(e)) return;
		e.preventDefault();
		if (++this.#dragDepth === 1) {
			this.#overlay.classList.add("is-active");
		}
	}

	#onDragOver(e) {
		if (!this.#hasFiles(e)) return;
		e.preventDefault();
		e.dataTransfer.dropEffect = "copy";
	}

	#onDragLeave(e) {
		if (!this.#hasFiles(e)) return;
		if (--this.#dragDepth <= 0) {
			this.#resetDrag();
		}
	}

	#onDrop(e) {
		if (!this.#hasFiles(e)) return;
		e.preventDefault();
		this.#resetDrag();

		const file = e.dataTransfer?.files?.[0];
		if (file) {
			this.#handleFile(file);
		}
	}

	#onPaste(e) {
		const tag = e.target?.tagName;
		if (tag === "INPUT" || tag === "TEXTAREA" || e.target?.isContentEditable) {
			return;
		}

		const imageFile = this.#extractClipboardImage(e.clipboardData);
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
	}

	#extractClipboardImage(clipboardData) {
		if (!clipboardData) return null;

		const fromFiles = [...(clipboardData.files ?? [])].find(f =>
			this.#isImage(f),
		);
		if (fromFiles) return fromFiles;

		for (const item of clipboardData.items ?? []) {
			if (item.kind === "file" && item.type.startsWith("image/")) {
				return item.getAsFile();
			}
		}

		return null;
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

		if (file.size === 0) {
			this.#onError(new Error(`File is empty: ${file.name}`));
			return;
		}

		if (file.size > DropZone.#MAX_DATA_BYTES) {
			this.#onError(new Error(`File is too large: ${file.name}`));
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
