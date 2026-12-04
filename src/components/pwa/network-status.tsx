"use client";
import { WifiOff } from "lucide-react";
import { useSyncExternalStore } from "react";

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

export function useOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

export function NetworkStatus() {
  const online = useOnline();
  if (online) return null;
  return (
    <div
      role="status"
      className="sticky top-0 z-50 flex items-center justify-center gap-2 bg-charcoal px-4 py-1.5 text-xs font-medium text-white"
    >
      <WifiOff className="size-3.5" aria-hidden />
      Kamu sedang offline. Absen akan disimpan sebagai PENDING SYNC dan dikirim saat online.
    </div>
  );
}
