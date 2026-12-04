import type { Metadata } from "next";
import Link from "next/link";
import { ScrollText } from "lucide-react";
import { requirePermission } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClasses } from "@/components/ui/button";
import { formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Log audit" };

const PAGE_SIZE = 50;

const ACTION_LABELS: Record<string, string> = {
  insert: "Dibuat",
  update: "Diubah",
  delete: "Dihapus",
};

/** Changed keys between old and new values (ignores timestamps). */
function diffKeys(oldV: Record<string, unknown> | null, newV: Record<string, unknown> | null): string[] {
  if (!oldV || !newV) return [];
  return Object.keys(newV).filter((k) => k !== "updated_at" && JSON.stringify(oldV[k]) !== JSON.stringify(newV[k]));
}

export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  const ctx = await requirePermission("audit.read");
  const sp = await searchParams;
  const tab = sp.tab === "security" ? "security" : "changes";
  const page = Math.max(1, Number(sp.page) || 1);
  const supabase = await createClient();
  const tz = ctx.org.timezone;
  const from = (page - 1) * PAGE_SIZE;

  const [logs, security] = await Promise.all([
    tab === "changes"
      ? supabase
          .from("audit_logs")
          .select("id, actor_user_id, action, target_table, target_id, old_values, new_values, created_at")
          .eq("organization_id", ctx.org.id)
          .order("created_at", { ascending: false })
          .range(from, from + PAGE_SIZE)
      : Promise.resolve({ data: null }),
    tab === "security"
      ? supabase
          .from("security_events")
          .select("id, user_id, event_type, severity, details, ip_address, created_at")
          .eq("organization_id", ctx.org.id)
          .order("created_at", { ascending: false })
          .range(from, from + PAGE_SIZE)
      : Promise.resolve({ data: null }),
  ]);

  // Resolve actor names through employees the viewer can see.
  const { data: people } = await supabase.from("employees").select("user_id, full_name").eq("organization_id", ctx.org.id).not("user_id", "is", null);
  const nameOf = new Map((people ?? []).map((p) => [p.user_id as string, p.full_name as string]));

  const rows = (tab === "changes" ? logs.data : security.data) ?? [];
  const hasMore = rows.length > PAGE_SIZE;
  const visible = rows.slice(0, PAGE_SIZE);

  return (
    <>
      <PageHeader title="Log audit" description="Catatan permanen. Tidak bisa diubah atau dihapus oleh siapa pun, termasuk Owner." />
      <div className="mb-4 flex gap-2">
        <Link href="/admin/audit" className={buttonClasses(tab === "changes" ? "primary" : "outline", "sm")}>
          Perubahan data
        </Link>
        <Link href="/admin/audit?tab=security" className={buttonClasses(tab === "security" ? "primary" : "outline", "sm")}>
          Keamanan
        </Link>
      </div>
      <Card>
        {visible.length === 0 ? (
          <EmptyState icon={<ScrollText className="size-5" />} title="Belum ada catatan" />
        ) : tab === "changes" ? (
          <Table>
            <thead>
              <tr>
                <Th>Waktu</Th>
                <Th>Pelaku</Th>
                <Th>Aksi</Th>
                <Th>Perubahan</Th>
              </tr>
            </thead>
            <tbody>
              {(visible as { id: number; actor_user_id: string | null; action: string; target_table: string; old_values: Record<string, unknown> | null; new_values: Record<string, unknown> | null; created_at: string }[]).map((l) => {
                const [, op] = l.action.split(".");
                const changed = diffKeys(l.old_values, l.new_values);
                const label = (l.new_values?.full_name ?? l.new_values?.name ?? l.old_values?.name ?? "") as string;
                return (
                  <tr key={l.id}>
                    <Td className="text-xs whitespace-nowrap tabular">{formatDateTime(l.created_at, tz)}</Td>
                    <Td className="text-sm">{l.actor_user_id ? (nameOf.get(l.actor_user_id) ?? "Pengguna") : <Badge>Sistem</Badge>}</Td>
                    <Td>
                      <span className="font-mono text-xs">{l.target_table}</span>{" "}
                      <Badge tone={op === "delete" ? "danger" : op === "insert" ? "success" : "info"}>{ACTION_LABELS[op] ?? op}</Badge>
                      {label && <span className="block text-xs text-muted-foreground">{label}</span>}
                    </Td>
                    <Td className="max-w-md text-xs text-muted-foreground">
                      {changed.length
                        ? changed.map((k) => (
                            <span key={k} className="mr-2 inline-block">
                              <span className="font-mono">{k}</span>: {JSON.stringify(l.old_values?.[k]) ?? "—"} → {JSON.stringify(l.new_values?.[k])}
                            </span>
                          ))
                        : "—"}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Waktu</Th>
                <Th>Peristiwa</Th>
                <Th>Pengguna</Th>
                <Th>Detail</Th>
              </tr>
            </thead>
            <tbody>
              {(visible as { id: number; user_id: string | null; event_type: string; severity: string; details: Record<string, unknown>; ip_address: string | null; created_at: string }[]).map((s) => (
                <tr key={s.id}>
                  <Td className="text-xs whitespace-nowrap tabular">{formatDateTime(s.created_at, tz)}</Td>
                  <Td>
                    <span className="font-mono text-xs">{s.event_type}</span>{" "}
                    <Badge tone={s.severity === "low" ? "neutral" : s.severity === "medium" ? "warning" : "danger"}>{s.severity}</Badge>
                  </Td>
                  <Td className="text-sm">{s.user_id ? (nameOf.get(s.user_id) ?? "Pengguna") : "—"}</Td>
                  <Td className="max-w-md font-mono text-xs break-all text-muted-foreground">
                    {JSON.stringify(s.details)}
                    {s.ip_address && <span className="block">IP {s.ip_address}</span>}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <div className="mt-4 flex justify-between">
        {page > 1 ? (
          <Link className={buttonClasses("outline", "sm")} href={`/admin/audit?tab=${tab}&page=${page - 1}`}>
            Sebelumnya
          </Link>
        ) : (
          <span />
        )}
        {hasMore && (
          <Link className={buttonClasses("outline", "sm")} href={`/admin/audit?tab=${tab}&page=${page + 1}`}>
            Berikutnya
          </Link>
        )}
      </div>
    </>
  );
}
