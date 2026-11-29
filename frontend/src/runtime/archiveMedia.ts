import type { MediaObject } from "../domain/model";

const MAX_MEDIA_BYTES = 16 * 1024 * 1024;
const MAX_TOTAL_MEDIA_BYTES = 48 * 1024 * 1024;
const matches = (bytes: Uint8Array, signature: number[], offset = 0) => signature.every((byte, index) => bytes[offset + index] === byte);
const signatures: Record<string, (bytes: Uint8Array) => boolean> = {
  "image/png": (bytes) => matches(bytes, [137, 80, 78, 71, 13, 10, 26, 10]),
  "image/jpeg": (bytes) => matches(bytes, [255, 216, 255]),
  "image/gif": (bytes) => matches(bytes, [71, 73, 70, 56, 55, 97]) || matches(bytes, [71, 73, 70, 56, 57, 97]),
  "image/webp": (bytes) => matches(bytes, [82, 73, 70, 70]) && matches(bytes, [87, 69, 66, 80], 8),
};

export async function verifyArchiveMedia(media: MediaObject[]): Promise<void> {
  const ids = new Set<string>();
  let total = 0;
  for (const entry of media) {
    if (ids.has(entry.id)) throw new Error("Duplicate media identity");
    ids.add(entry.id);
    if (entry.data_base64.length > Math.ceil(MAX_MEDIA_BYTES / 3) * 4) throw new Error("Media object exceeds 16 MiB");
    const decoded = atob(entry.data_base64);
    total += decoded.length;
    if (decoded.length === 0 || decoded.length > MAX_MEDIA_BYTES || total > MAX_TOTAL_MEDIA_BYTES) throw new Error("Archive media size limit exceeded");
    const bytes = new Uint8Array(decoded.length);
    for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
    if (!Object.hasOwn(signatures, entry.mime_type) || !signatures[entry.mime_type](bytes)) throw new Error("Unsupported or mismatched media type");
    if (!globalThis.crypto?.subtle) throw new Error("Media verification requires a secure browser context");
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    if (hex !== entry.sha256.toLowerCase()) throw new Error("Media SHA-256 verification failed");
  }
}
