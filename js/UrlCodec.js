export class UrlCodec {
	static #PREFIX = "#d=";
	static #MAX_HASH_LEN = 8_192;

	/** @param {string} raw */
	static async encode(raw) {
		const bytes = new TextEncoder().encode(raw.trim());
		const compressed = await this.#pipe(
			bytes,
			new CompressionStream("deflate-raw"),
		);
		const base64url = this.#toBase64Url(compressed);

		return base64url.length <= this.#MAX_HASH_LEN
			? `${this.#PREFIX}${base64url}`
			: null;
	}

	/** @param {string} hash */
	static async decode(hash) {
		if (!hash?.startsWith(this.#PREFIX)) return null;

		const payload = hash.slice(this.#PREFIX.length);
		if (!payload) return null;

		const bytes = this.#fromBase64Url(payload);
		const decompressed = await this.#pipe(
			bytes,
			new DecompressionStream("deflate-raw"),
		);
		return new TextDecoder().decode(decompressed);
	}

	static async #pipe(bytes, stream) {
		const writer = stream.writable.getWriter();
		writer.write(bytes);
		writer.close();
		const buf = await new Response(stream.readable).arrayBuffer();
		return new Uint8Array(buf);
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
