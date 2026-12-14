import { createHash, createPublicKey, verify } from "node:crypto";
import { z } from "zod";

/**
 * Device proof: the browser holds a NON-EXTRACTABLE ECDSA P-256 private key
 * (WebCrypto, kept in IndexedDB) and signs every attendance request. The
 * server checks the signature against the public key. Copying the request to
 * another device does not copy the key, so the same "device" cannot be
 * cloned by a script. It is not hardware attestation: clearing site data
 * creates a new key, which then needs HR approval.
 */
const b64url = z.string().regex(/^[A-Za-z0-9_-]+$/);

export const devicePublicKeySchema = z.object({
  kty: z.literal("EC"),
  crv: z.literal("P-256"),
  x: b64url.length(43),
  y: b64url.length(43),
});

export type DevicePublicKey = z.infer<typeof devicePublicKeySchema>;

/** RFC 7638 JWK thumbprint (SHA-256, base64url). */
export function jwkThumbprint(jwk: DevicePublicKey): string {
  const canonical = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
  return createHash("sha256").update(canonical).digest("base64url");
}

/** Verifies a WebCrypto ECDSA P-256 / SHA-256 signature (IEEE P1363 r||s, base64url). */
export function verifyDeviceSignature(jwk: DevicePublicKey, message: string, signature: string): boolean {
  try {
    const key = createPublicKey({ key: { ...jwk }, format: "jwk" });
    const sig = Buffer.from(signature, "base64url");
    if (sig.length !== 64) return false;
    return verify("sha256", Buffer.from(message, "utf8"), { key, dsaEncoding: "ieee-p1363" }, sig);
  } catch {
    return false;
  }
}
