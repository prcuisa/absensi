import { isIP } from "node:net";
import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { attendanceSubmissionSchema } from "@/features/attendance/schema";
import { submitAttendance } from "@/features/attendance/service";

export const dynamic = "force-dynamic";

function clientIp(req: NextRequest): string | null {
  const candidate = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  return candidate && isIP(candidate) ? candidate : null;
}

export async function POST(req: NextRequest) {
  // CSRF: only same-origin browser requests may record attendance.
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin) {
    return NextResponse.json({ error: "Origin tidak diizinkan." }, { status: 403 });
  }

  const ctx = await getAuthContext();
  if (!ctx) return NextResponse.json({ error: "Sesi berakhir. Silakan masuk lagi." }, { status: 401 });
  if (!ctx.org) return NextResponse.json({ error: "Kamu belum tergabung di organisasi." }, { status: 403 });

  const raw = await req.json().catch(() => null);
  const parsed = attendanceSubmissionSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Data absen tidak valid.", issues: parsed.error.issues.map((i) => i.message) }, { status: 400 });
  }

  const result = await submitAttendance(
    {
      userId: ctx.userId,
      organizationId: ctx.org.id,
      timezone: ctx.org.timezone,
      ip: clientIp(req),
      userAgent: req.headers.get("user-agent"),
    },
    parsed.data,
  );

  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.httpStatus });
  const { ok: _ok, ...body } = result;
  void _ok;
  return NextResponse.json(body, { status: result.replay ? 200 : 201 });
}
