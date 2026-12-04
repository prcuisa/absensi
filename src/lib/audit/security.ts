import "server-only";
import { headers } from "next/headers";
import { isIP } from "node:net";
import { createAdminClient } from "@/lib/supabase/admin";
import type { RiskLevel } from "@/lib/domain/types";

/** Best-effort security event (login, failed login, …). Never throws. */
export async function logSecurityEvent(args: {
  type: string;
  severity?: RiskLevel;
  userId?: string | null;
  organizationId?: string | null;
  details?: Record<string, unknown>;
}) {
  try {
    const h = await headers();
    const ipRaw = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    const { error } = await createAdminClient().rpc("log_security_event", {
      p_event_type: args.type,
      p_severity: args.severity ?? "low",
      p_user_id: args.userId ?? null,
      p_organization_id: args.organizationId ?? null,
      p_details: args.details ?? {},
      p_ip: ipRaw && isIP(ipRaw) ? ipRaw : null,
      p_user_agent: h.get("user-agent"),
    });
    if (error) console.error("log_security_event failed", error.message);
  } catch (e) {
    console.error("log_security_event failed", e instanceof Error ? e.message : e);
  }
}
