"use client";

/**
 * Per-browser device key. The private key is generated as NON-EXTRACTABLE and
 * stored as a CryptoKey object in IndexedDB, so page scripts can use it to
 * sign but nobody can read it out.
 */
const DB = "absensi-device";
const STORE = "keys";
const KEY_ID = "attendance-v1";

export interface DeviceProof {
  publicKey: { kty: "EC"; crv: "P-256"; x: string; y: string };
  signature: string;
  label: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  }).finally(() => db.close());
}

type Stored = { privateKey: CryptoKey; publicJwk: DeviceProof["publicKey"] };

let pending: Promise<Stored> | null = null;

async function loadOrCreate(): Promise<Stored> {
  const existing = await idb<Stored | undefined>("readonly", (s) => s.get(KEY_ID));
  if (existing?.privateKey && existing.publicJwk) return existing;
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const stored: Stored = { privateKey: pair.privateKey, publicJwk: { kty: "EC", crv: "P-256", x: jwk.x!, y: jwk.y! } };
  await idb("readwrite", (s) => s.put(stored, KEY_ID));
  return stored;
}

export function deviceKeySupported(): boolean {
  return typeof window !== "undefined" && !!window.crypto?.subtle && "indexedDB" in window;
}

function toB64url(buf: ArrayBuffer): string {
  let bin = "";
  for (const b of new Uint8Array(buf)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function deviceLabel(ua = navigator.userAgent): string {
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /SamsungBrowser/.test(ua)
      ? "Samsung Internet"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Browser";
  const os = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad|iPod/.test(ua)
      ? "iOS"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "perangkat";
  return `${browser} di ${os}`;
}

/** Signs `message` with this browser's device key. Returns null when unsupported. */
export async function signWithDeviceKey(message: string): Promise<DeviceProof | null> {
  if (!deviceKeySupported()) return null;
  try {
    pending ??= loadOrCreate();
    const { privateKey, publicJwk } = await pending;
    const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, new TextEncoder().encode(message));
    return { publicKey: publicJwk, signature: toB64url(sig), label: deviceLabel() };
  } catch {
    pending = null;
    return null;
  }
}

/** Public key of this browser (to mark "this device" in lists). */
export async function currentDevicePublicKey(): Promise<DeviceProof["publicKey"] | null> {
  if (!deviceKeySupported()) return null;
  try {
    pending ??= loadOrCreate();
    return (await pending).publicJwk;
  } catch {
    return null;
  }
}

/** RFC 7638 thumbprint of this browser's key (matches the server's). */
export async function currentDeviceThumbprint(): Promise<string | null> {
  const jwk = await currentDevicePublicKey();
  if (!jwk) return null;
  const canonical = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
  return toB64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical)));
}
