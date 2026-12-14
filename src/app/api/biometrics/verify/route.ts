import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { completeVerification } from "@/features/biometrics/service";
import { bioContext, respond } from "../_shared";

export const dynamic = "force-dynamic";

const body = z.object({ sessionId: z.string().min(8).max(255) });

/** The browser finished the liveness stream; the server fetches and judges the result itself. */
export async function POST(req: NextRequest) {
  const ctx = await bioContext(req);
  if (ctx instanceof NextResponse) return ctx;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Permintaan tidak valid." }, { status: 400 });
  return respond(await completeVerification(ctx, parsed.data.sessionId));
}
