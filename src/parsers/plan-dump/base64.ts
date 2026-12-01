/**
 * Base64 helpers using the standard global `atob` (available in Node.js 20+ and all browsers).
 */

/** Base64 prefix of the 4-byte Zstandard frame magic `28 B5 2F FD`. */
export const ZSTD_MAGIC_B64_PREFIX = 'KLUv/';

/**
 * Strips ASCII whitespace and checks whether the string is a base64-encoded
 * Zstandard frame (as produced by `datafusion_distributed::generate_plan_dump`).
 */
export function isBase64Zstd(input: string): boolean {
  const compact = input.replace(/\s+/g, '');
  if (compact.length < 8 || !compact.startsWith(ZSTD_MAGIC_B64_PREFIX)) {
    return false;
  }
  return /^[A-Za-z0-9+/]+=*$/.test(compact);
}

/**
 * Decodes a standard RFC 4648 base64 string (ignoring ASCII whitespace).
 */
export function decodeBase64(input: string): Uint8Array {
  const compact = input.replace(/\s+/g, '');
  if (compact.length === 0) {
    throw new Error('Plan dump is empty');
  }
  let binary: string;
  try {
    binary = atob(compact);
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'invalid base64';
    throw new Error(`Plan dump is not valid base64: ${detail}`);
  }
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}
