import { z } from "zod";

export const EMPLOYMENT_STATUSES = ["active", "probation", "inactive", "terminated"] as const;
export const EMPLOYMENT_TYPES = ["permanent", "contract", "intern", "freelance", "daily"] as const;
const ROLES = ["owner", "hr_admin", "manager", "employee", "auditor"] as const;

export const EMPLOYMENT_STATUS_LABELS: Record<(typeof EMPLOYMENT_STATUSES)[number], string> = {
  active: "Aktif",
  probation: "Masa percobaan",
  inactive: "Nonaktif",
  terminated: "Berhenti",
};

export const EMPLOYMENT_TYPE_LABELS: Record<(typeof EMPLOYMENT_TYPES)[number], string> = {
  permanent: "Tetap",
  contract: "Kontrak",
  intern: "Magang",
  freelance: "Freelance",
  daily: "Harian",
};

const optionalUuid = z.uuid("Tidak valid").optional();

export const employeeSchema = z.object({
  employeeCode: z
    .string({ error: "Wajib diisi" })
    .min(1, "Wajib diisi")
    .max(32)
    .regex(/^[A-Za-z0-9._-]+$/, "Huruf, angka, titik, - dan _ saja"),
  fullName: z.string({ error: "Wajib diisi" }).min(2, "Minimal 2 karakter").max(120),
  email: z
    .email("Email tidak valid")
    .max(254)
    .transform((v) => v.toLowerCase()),
  phone: z
    .string()
    .regex(/^\+?[0-9 ()-]{6,20}$/, "Nomor tidak valid")
    .optional(),
  position: z.string().max(120).optional(),
  branchId: optionalUuid,
  departmentId: optionalUuid,
  shiftId: optionalUuid,
  supervisorId: optionalUuid,
  employmentStatus: z.enum(EMPLOYMENT_STATUSES).default("active"),
  employmentType: z.enum(EMPLOYMENT_TYPES).default("permanent"),
  joinDate: z.iso.date("Format YYYY-MM-DD").optional(),
  invitedRole: z.enum(ROLES).default("employee"),
});

export type EmployeeInput = z.infer<typeof employeeSchema>;

export const CSV_HEADERS = ["employee_code", "full_name", "email", "phone", "position", "branch", "department", "shift", "employment_type", "join_date"] as const;

/** Minimal RFC 4180 CSV parser (quotes, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') inQuotes = false;
      else cell += c;
    } else if (c === '"') inQuotes = true;
    else if (c === "," || c === ";") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v.trim() !== "")) rows.push(row);
  return rows;
}

type Named = { id: string; name: string };

/** Parses an employee CSV, resolving branch / department / shift names to ids. */
export function parseEmployeeCsv(
  text: string,
  lookups: { branches: Named[]; departments: Named[]; shifts: Named[] },
): { rows: EmployeeInput[]; errors: string[] } {
  const table = parseCsv(text);
  if (!table.length) return { rows: [], errors: [] };
  const header = table[0].map((h) => h.trim().toLowerCase());
  const idx = (k: string) => header.indexOf(k);
  for (const required of ["employee_code", "full_name", "email"]) {
    if (idx(required) === -1) return { rows: [], errors: [`Kolom "${required}" tidak ada`] };
  }
  const find = (list: Named[], name: string | undefined) =>
    name ? list.find((x) => x.name.toLowerCase() === name.trim().toLowerCase())?.id : undefined;

  const rows: EmployeeInput[] = [];
  const errors: string[] = [];
  const seenCodes = new Set<string>();
  const seenEmails = new Set<string>();

  table.slice(1).forEach((cols, i) => {
    const line = i + 2;
    const get = (k: string) => {
      const v = idx(k) >= 0 ? cols[idx(k)]?.trim() : undefined;
      return v ? v : undefined;
    };
    const branchName = get("branch");
    const deptName = get("department");
    const shiftName = get("shift");
    const branchId = find(lookups.branches, branchName);
    const departmentId = find(lookups.departments, deptName);
    const shiftId = find(lookups.shifts, shiftName);
    if (branchName && !branchId) return void errors.push(`baris ${line}: cabang "${branchName}" tidak ditemukan`);
    if (deptName && !departmentId) return void errors.push(`baris ${line}: departemen "${deptName}" tidak ditemukan`);
    if (shiftName && !shiftId) return void errors.push(`baris ${line}: shift "${shiftName}" tidak ditemukan`);

    const parsed = employeeSchema.safeParse({
      employeeCode: get("employee_code"),
      fullName: get("full_name"),
      email: get("email"),
      phone: get("phone"),
      position: get("position"),
      branchId,
      departmentId,
      shiftId,
      employmentType: get("employment_type"),
      joinDate: get("join_date"),
      invitedRole: "employee",
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return void errors.push(`baris ${line}: ${issue.path.join(".")} ${issue.message}`);
    }
    if (seenCodes.has(parsed.data.employeeCode)) return void errors.push(`baris ${line}: ID karyawan duplikat`);
    if (seenEmails.has(parsed.data.email)) return void errors.push(`baris ${line}: email duplikat`);
    seenCodes.add(parsed.data.employeeCode);
    seenEmails.add(parsed.data.email);
    rows.push(parsed.data);
  });

  return { rows, errors };
}
