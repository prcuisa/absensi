import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_ROLES, type AppRole } from "./types";
import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, assignableRoles, canAccessAdmin } from "./rbac";
import { messageForDbError } from "./errors";

const migrationsDir = path.resolve(__dirname, "../../../supabase/migrations");
// Permissions are added over several migrations; read them all in order.
const rbacSql = readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(path.join(migrationsDir, f), "utf8"))
  .join("\n");

describe("RBAC mirror stays in sync with the database migration", () => {
  it("has the same permission catalogue", () => {
    const sqlKeys = [...rbacSql.matchAll(/^\s*\('([a-z_]+\.[a-z_]+)',\s+'/gm)].map((m) => m[1]);
    expect([...sqlKeys].sort()).toEqual([...PERMISSIONS].sort());
  });

  it("has the same default role → permission mapping", () => {
    const sqlMap: Record<string, string[]> = {};
    for (const m of rbacSql.matchAll(/\('(hr_admin|manager|employee|auditor)',\s*'([a-z_.]+)'\)/g)) {
      (sqlMap[m[1]] ??= []).push(m[2]);
    }
    for (const role of ["hr_admin", "manager", "employee", "auditor"] as AppRole[]) {
      expect([...(sqlMap[role] ?? [])].sort(), role).toEqual([...DEFAULT_ROLE_PERMISSIONS[role]].sort());
    }
    // owner receives every permission in SQL (`select 'owner', key from permissions`)
    expect(rbacSql).toMatch(/select 'owner'::public\.app_role, key from public\.permissions/);
    expect([...DEFAULT_ROLE_PERMISSIONS.owner].sort()).toEqual([...PERMISSIONS].sort());
  });

  it("matches the app_role enum", () => {
    const enumSql = readFileSync(
      path.join(migrationsDir, readdirSync(migrationsDir).find((f) => f.endsWith("_foundation.sql"))!),
      "utf8",
    );
    const roles = /create type public\.app_role as enum \(([^)]+)\)/.exec(enumSql)![1].match(/'([a-z_]+)'/g)!.map((s) => s.slice(1, -1));
    expect(roles).toEqual([...APP_ROLES]);
  });
});

describe("rbac helpers", () => {
  it("gives the admin console only to roles that need it", () => {
    expect(canAccessAdmin(DEFAULT_ROLE_PERMISSIONS.owner)).toBe(true);
    expect(canAccessAdmin(DEFAULT_ROLE_PERMISSIONS.hr_admin)).toBe(true);
    expect(canAccessAdmin(DEFAULT_ROLE_PERMISSIONS.manager)).toBe(true);
    expect(canAccessAdmin(DEFAULT_ROLE_PERMISSIONS.auditor)).toBe(true);
    expect(canAccessAdmin(DEFAULT_ROLE_PERMISSIONS.employee)).toBe(false);
  });

  it("never lets non-owners assign the owner role", () => {
    expect(assignableRoles("owner")).toContain("owner");
    expect(assignableRoles("hr_admin")).not.toContain("owner");
    expect(assignableRoles("manager")).toEqual([]);
    expect(assignableRoles("employee")).toEqual([]);
  });

  it("employees and managers cannot manage employees", () => {
    expect(DEFAULT_ROLE_PERMISSIONS.employee).not.toContain("employees.manage");
    expect(DEFAULT_ROLE_PERMISSIONS.manager).not.toContain("employees.manage");
    expect(DEFAULT_ROLE_PERMISSIONS.auditor).not.toContain("employees.manage");
  });
});

describe("messageForDbError", () => {
  it("maps database codes to friendly messages", () => {
    expect(messageForDbError("ATT_ALREADY_CHECKED_IN")).toMatch(/sudah check-in/);
    expect(messageForDbError('new row violates row-level security policy for table "employees"')).toMatch(/akses/);
    expect(messageForDbError("something unexpected")).toMatch(/Terjadi kesalahan/);
  });
});
