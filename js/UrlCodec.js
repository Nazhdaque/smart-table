export class UrlCodec {
	static #PREFIX = "#d=";
	static #MAX_HASH_LEN = 8_192;
	static #MAX_DECODED_BYTES = 512 * 1024;
	static #BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

	static get isSupported() {
		return (
			typeof CompressionStream === "function" &&
			typeof DecompressionStream === "function"
		);
	}

	static async encode(raw) {
		if (!this.isSupported || typeof raw !== "string") return null;

		const trimmed = raw.trim();
		if (!trimmed) return null;

		const bytes = new TextEncoder().encode(trimmed);
		const compressed = await this.#pipe(
			bytes,
			new CompressionStream("deflate-raw"),
		);
		const base64url = this.#toBase64Url(compressed);

		return base64url.length <= this.#MAX_HASH_LEN
			? `${this.#PREFIX}${base64url}`
			: null;
	}

	static async decode(hash) {
		if (!this.isSupported || typeof hash !== "string") return null;
		if (!hash.startsWith(this.#PREFIX)) return null;

		const payload = hash.slice(this.#PREFIX.length);
		if (!payload || payload.length > this.#MAX_HASH_LEN) return null;
		if (!this.#BASE64URL_PATTERN.test(payload)) return null;

		const bytes = this.#fromBase64Url(payload);
		const decompressed = await this.#pipe(
			bytes,
			new DecompressionStream("deflate-raw"),
			this.#MAX_DECODED_BYTES,
		);
		return new TextDecoder().decode(decompressed);
	}

	static async #pipe(bytes, stream, maxOutputBytes = Infinity) {
		const writer = stream.writable.getWriter();
		const writePromise = writer.write(bytes).then(() => writer.close());

		const reader = stream.readable.getReader();
		const chunks = [];
		let total = 0;

		try {
			while (true) {
				const { done, value } = await reader.read();
				if (done) break;

				total += value.byteLength;
				if (total > maxOutputBytes) {
					await reader.cancel();
					throw new Error("Decoded payload exceeds size limit");
				}
				chunks.push(value);
			}
		} finally {
			reader.releaseLock();
		}

		await writePromise;

		const result = new Uint8Array(total);
		let offset = 0;
		for (const chunk of chunks) {
			result.set(chunk, offset);
			offset += chunk.byteLength;
		}
		return result;
	}

	static #toBase64Url(bytes) {
		let bin = "";
		for (let i = 0; i < bytes.length; i += 0x8000) {
			bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
		}
		return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
	}

	static #fromBase64Url(str) {
		const base64 = str.replace(/-/g, "+").replace(/_/g, "/");
		const pad = base64.length % 4 ? "=".repeat(4 - (base64.length % 4)) : "";
		const bin = atob(base64 + pad);
		return Uint8Array.from(bin, ch => ch.charCodeAt(0));
	}
}
