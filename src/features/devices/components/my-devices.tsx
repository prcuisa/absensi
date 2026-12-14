"use client";
import { useActionState, useEffect, useState } from "react";
import { Smartphone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";
import { setDeviceStatus } from "@/features/biometrics/actions";
import { currentDeviceThumbprint } from "../device-key";
import { DEVICE_STATUS_META } from "../labels";

export interface DeviceRow {
  id: string;
  label: string | null;
  status: "pending" | "approved" | "revoked";
  key_thumbprint: string;
  last_seen: string;
}

export function MyDevices({ devices }: { devices: DeviceRow[] }) {
  const [current, setCurrent] = useState<string | null>(null);
  const [state, action] = useActionState(setDeviceStatus, null);
  useEffect(() => {
    void currentDeviceThumbprint().then(setCurrent);
  }, []);

  if (!devices.length) {
    return <p className="px-5 py-4 text-sm text-muted-foreground">Perangkat terdaftar otomatis saat kamu absen pertama kali.</p>;
  }
  return (
    <div>
      {state && (
        <div className="px-5 pt-3">
          <FormMessage state={state} />
        </div>
      )}
      <ul className="divide-y divide-border">
        {devices.map((d) => {
          const meta = DEVICE_STATUS_META[d.status];
          const isThis = current === d.key_thumbprint;
          return (
            <li key={d.id} className="flex items-center gap-3 px-5 py-3">
              <span
                className={`flex size-9 shrink-0 items-center justify-center rounded-full ${isThis ? "bg-primary-soft text-primary" : "bg-surface-muted text-muted-foreground"}`}
              >
                <Smartphone className="size-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {d.label ?? "Perangkat"}
                  {isThis && <span className="ml-1.5 text-xs font-normal text-primary">perangkat ini</span>}
                </p>
                <p className="text-xs text-muted-foreground">Terakhir dipakai {d.last_seen}</p>
              </div>
              <Badge tone={meta.tone}>{meta.label}</Badge>
              {d.status !== "revoked" && (
                <form action={action}>
                  <input type="hidden" name="deviceId" value={d.id} />
                  <input type="hidden" name="status" value="revoked" />
                  <SubmitButton variant="ghost" pendingText="…">
                    Cabut
                  </SubmitButton>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
