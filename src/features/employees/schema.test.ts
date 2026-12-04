import { describe, expect, it } from "vitest";
import { parseCsv, parseEmployeeCsv } from "./schema";
import { csvCell } from "@/lib/utils";

const lookups = {
  branches: [{ id: "8a3d3c0e-7d4f-4a51-9c40-2b8a2c1f0001", name: "Kantor Pusat" }],
  departments: [{ id: "8a3d3c0e-7d4f-4a51-9c40-2b8a2c1f0002", name: "Operasional" }],
  shifts: [{ id: "8a3d3c0e-7d4f-4a51-9c40-2b8a2c1f0003", name: "Reguler" }],
};

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, CRLF, BOM and semicolons", () => {
    expect(parseCsv('﻿a,b\r\n"x, y","he said ""hi"""\r\n')).toEqual([
      ["a", "b"],
      ["x, y", 'he said "hi"'],
    ]);
    expect(parseCsv("a;b\n1;2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("parseEmployeeCsv", () => {
  it("parses valid rows and resolves names case-insensitively", () => {
    const csv = "employee_code,full_name,email,branch,department,shift,join_date\nE-1,Siti Aminah,SITI@acme.id,kantor pusat,Operasional,Reguler,2026-01-05\n";
    const { rows, errors } = parseEmployeeCsv(csv, lookups);
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      employeeCode: "E-1",
      email: "siti@acme.id",
      branchId: lookups.branches[0].id,
      departmentId: lookups.departments[0].id,
      shiftId: lookups.shifts[0].id,
      invitedRole: "employee",
      joinDate: "2026-01-05",
    });
  });

  it("never lets a CSV assign elevated roles", () => {
    const csv = "employee_code,full_name,email,invited_role\nE-1,Siti,siti@acme.id,owner\n";
    expect(parseEmployeeCsv(csv, lookups).rows[0].invitedRole).toBe("employee");
  });

  it("reports unknown lookups, invalid emails and duplicates with line numbers", () => {
    const csv = [
      "employee_code,full_name,email,branch",
      "E-1,Siti,siti@acme.id,Gudang",
      "E-2,Budi,not-an-email,",
      "E-3,Ani,ani@acme.id,",
      "E-3,Ana,ana@acme.id,",
    ].join("\n");
    const { errors } = parseEmployeeCsv(csv, lookups);
    expect(errors).toHaveLength(3);
    expect(errors[0]).toMatch(/baris 2: cabang "Gudang"/);
    expect(errors[1]).toMatch(/baris 3: email/);
    expect(errors[2]).toMatch(/baris 5: ID karyawan duplikat/);
  });

  it("requires mandatory columns", () => {
    expect(parseEmployeeCsv("name,email\nx,y@z.id", lookups).errors[0]).toMatch(/employee_code/);
  });
});

describe("csvCell", () => {
  it("quotes separators and neutralizes formula injection", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("+62812")).toBe("'+62812");
    expect(csvCell(null)).toBe("");
    expect(csvCell(42)).toBe("42");
  });
});
