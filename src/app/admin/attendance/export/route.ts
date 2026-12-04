import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { csvCell } from "@/lib/utils";
import { workedSeconds } from "@/lib/domain/schedule";

export const dynamic = "force-dynamic";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** CSV export of attendance sessions. Data access is still enforced by RLS. */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx?.org) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!ctx.permissions.includes("reports.export")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const sp = req.nextUrl.searchParams;
  const from = sp.get("from") ?? "";
  const to = sp.get("to") ?? "";
  if (!DATE.test(from) || !DATE.test(to) || from > to) {
    return NextResponse.json({ error: "Rentang tanggal tidak valid" }, { status: 400 });
  }
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  if (days > 92) return NextResponse.json({ error: "Maksimal 3 bulan per ekspor" }, { status: 400 });

  const supabase = await createClient();
  let query = supabase
    .from("attendance_sessions")
    .select(
      "work_date, work_mode, status, check_in_at, check_out_at, break_seconds, break_started_at, late_minutes, early_leave_minutes, has_flags, invalidated, missing_check_out, employees!inner(employee_code, full_name, branch_id, department_id, branches(name), departments(name))",
    )
    .eq("organization_id", ctx.org.id)
    .gte("work_date", from)
    .lte("work_date", to)
    .order("work_date")
    .limit(50_000);
  const branch = sp.get("branch");
  const department = sp.get("department");
  if (branch) query = query.eq("employees.branch_id", branch);
  if (department) query = query.eq("employees.department_id", department);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: "Gagal mengambil data" }, { status: 500 });

  const tz = ctx.org.timezone;
  const fmt = (v: string | null) =>
    v ? new Intl.DateTimeFormat("sv-SE", { timeZone: tz, dateStyle: "short", timeStyle: "medium" }).format(new Date(v)) : "";

  const header = [
    "Tanggal",
    "ID Karyawan",
    "Nama",
    "Cabang",
    "Departemen",
    "Mode",
    "Check-in",
    "Check-out",
    "Jam kerja (menit)",
    "Telat (menit)",
    "Pulang awal (menit)",
    "Lupa check-out",
    "Perlu review",
    "Tidak sah",
  ];
  const lines = [header.map(csvCell).join(",")];
  for (const row of (data ?? []) as unknown as Array<Record<string, unknown> & { employees: Record<string, unknown> & { branches: { name: string } | null; departments: { name: string } | null } }>) {
    const worked = workedSeconds({
      checkInAt: row.check_in_at ? new Date(row.check_in_at as string) : null,
      checkOutAt: row.check_out_at ? new Date(row.check_out_at as string) : null,
      breakSeconds: row.break_seconds as number,
      breakStartedAt: null,
      now: row.missing_check_out ? new Date(row.check_in_at as string) : new Date(),
    });
    lines.push(
      [
        row.work_date,
        row.employees.employee_code,
        row.employees.full_name,
        row.employees.branches?.name ?? "",
        row.employees.departments?.name ?? "",
        row.work_mode,
        fmt(row.check_in_at as string | null),
        fmt(row.check_out_at as string | null),
        Math.round(worked / 60),
        row.late_minutes,
        row.early_leave_minutes,
        row.missing_check_out ? "ya" : "",
        row.has_flags ? "ya" : "",
        row.invalidated ? "ya" : "",
      ]
        .map(csvCell)
        .join(","),
    );
  }

  return new NextResponse(`﻿${lines.join("\r\n")}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="absensi-${ctx.org.slug}-${from}_${to}.csv"`,
      "cache-control": "no-store",
    },
  });
}
