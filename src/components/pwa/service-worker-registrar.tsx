"use client";
import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

/** Registers /sw.js and offers a reload when a new version is waiting. */
export function ServiceWorkerRegistrar() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    navigator.serviceWorker.register("/sw.js", { scope: "/" }).then((reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) setWaiting(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const sw = reg.installing;
        sw?.addEventListener("statechange", () => {
          if (sw.state === "installed" && navigator.serviceWorker.controller) setWaiting(sw);
        });
      });
      const interval = window.setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
      return () => window.clearInterval(interval);
    });

    return () => navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
  }, []);

  if (!waiting) return null;
  return (
    <div className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+5rem)] z-50 mx-auto flex max-w-md items-center gap-3 rounded-[14px] border border-border bg-surface p-3 shadow-lg md:bottom-6">
      <RefreshCw className="size-4 shrink-0 text-primary" aria-hidden />
      <p className="flex-1 text-sm">Versi baru Absensi tersedia.</p>
      <button
        type="button"
        onClick={() => waiting.postMessage({ type: "SKIP_WAITING" })}
        className="rounded-[8px] bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
      >
        Perbarui
      </button>
    </div>
  );
}
