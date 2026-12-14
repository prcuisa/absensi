import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { startLiveness } from "@/features/biometrics/service";
import { bioContext, respond } from "../_shared";

export const dynamic = "force-dynamic";

const body = z.object({ purpose: z.enum(["enrollment", "attendance"]) });

/** Starts a provider liveness session bound to the signed-in employee. */
export async function POST(req: NextRequest) {
  const ctx = await bioContext(req);
  if (ctx instanceof NextResponse) return ctx;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Permintaan tidak valid." }, { status: 400 });
  return respond(await startLiveness(ctx, parsed.data.purpose));
}
