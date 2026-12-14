import { webcrypto } from "node:crypto";
import { describe, expect, it } from "vitest";
import { devicePublicKeySchema, jwkThumbprint, verifyDeviceSignature } from "./signature";

const subtle = webcrypto.subtle;

async function makeKey() {
  const pair = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
  const jwk = await subtle.exportKey("jwk", pair.publicKey);
  const pub = devicePublicKeySchema.parse({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y });
  const sign = async (msg: string) =>
    Buffer.from(await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, new TextEncoder().encode(msg))).toString("base64url");
  return { pub, sign };
}

describe("device signatures (same format as the browser's WebCrypto)", () => {
  it("verifies a genuine signature", async () => {
    const { pub, sign } = await makeKey();
    expect(verifyDeviceSignature(pub, "hello", await sign("hello"))).toBe(true);
  });

  it("rejects a tampered message, another key and garbage", async () => {
    const a = await makeKey();
    const b = await makeKey();
    const sig = await a.sign("check_in");
    expect(verifyDeviceSignature(a.pub, "check_out", sig)).toBe(false);
    expect(verifyDeviceSignature(b.pub, "check_in", sig)).toBe(false);
    expect(verifyDeviceSignature(a.pub, "check_in", "AAAA")).toBe(false);
  });

  it("computes the RFC 7638 thumbprint", () => {
    // Example key from RFC 7638 is RSA; this checks shape + determinism for EC keys.
    const jwk = { kty: "EC" as const, crv: "P-256" as const, x: "f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU", y: "x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0" };
    const t = jwkThumbprint(jwk);
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(jwkThumbprint({ ...jwk })).toBe(t);
  });
});
