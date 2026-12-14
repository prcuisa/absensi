"use client";
import { Menu, X } from "lucide-react";
import { useState } from "react";
import { AdminNav, type AdminNavKey } from "./admin-nav";

export function AdminMobileMenu({
  allowed,
  badges,
  footer,
}: {
  allowed: AdminNavKey[];
  badges?: Partial<Record<AdminNavKey, number>>;
  footer?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex size-9 items-center justify-center rounded-[10px] border border-border lg:hidden"
        aria-label="Buka menu"
        aria-expanded={open}
      >
        <Menu className="size-4" />
      </button>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" className="absolute inset-0 bg-black/40" aria-label="Tutup menu" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 overflow-y-auto bg-surface p-4 shadow-xl">
            <div className="mb-4 flex justify-end">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="inline-flex size-9 items-center justify-center rounded-[10px]"
                aria-label="Tutup menu"
              >
                <X className="size-4" />
              </button>
            </div>
            <AdminNav allowed={allowed} badges={badges} onNavigate={() => setOpen(false)} />
            {footer && <div className="mt-6">{footer}</div>}
          </div>
        </div>
      )}
    </>
  );
}
