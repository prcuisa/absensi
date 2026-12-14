import "server-only";
import { isIP } from "node:net";
import type { NextRequest } from "next/server";

export function clientIp(req: NextRequest): string | null {
  const candidate = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  return candidate && isIP(candidate) ? candidate : null;
}

/** CSRF: only same-origin browser requests may call state-changing JSON routes. */
export function isSameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  return !origin || origin === req.nextUrl.origin;
}
