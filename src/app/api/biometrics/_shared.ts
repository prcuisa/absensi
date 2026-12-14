import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { clientIp, isSameOrigin } from "@/lib/http/request";
import type { BioContext } from "@/features/biometrics/service";

export async function bioContext(req: NextRequest): Promise<BioContext | NextResponse> {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "Origin tidak diizinkan." }, { status: 403 });
  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Sesi berakhir. Silakan masuk lagi." }, { status: 401 });
  if (!ctx.org) return NextResponse.json({ error: "Kamu belum tergabung di organisasi." }, { status: 403 });
  return { userId: ctx.userId, organizationId: ctx.org.id, ip: clientIp(req), userAgent: req.headers.get("user-agent") };
}

export function respond(result: { ok: true } | { ok: false; status: number; error: string }) {
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  const { ok: _ok, ...body } = result as { ok: true } & Record<string, unknown>;
  void _ok;
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
