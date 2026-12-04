import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requirePermission } from "@/lib/auth/context";
import { CSV_HEADERS } from "@/features/employees/schema";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Impor karyawan" };

export default async function ImportEmployeesPage() {
  await requirePermission("employees.manage");
  const sample = `${CSV_HEADERS.join(",")}\nEMP-0101,Siti Aminah,siti@perusahaan.co.id,+6281234567890,Staf Admin,Kantor Pusat,Operasional,Reguler,permanent,2026-01-05`;
  return (
    <>
      <Link href="/admin/employees" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Karyawan
      </Link>
      <PageHeader title="Impor karyawan (CSV)" description="Semua baris divalidasi dulu. Jika ada satu yang salah, tidak ada data yang disimpan." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <ImportForm />
        </Card>
        <Card className="p-5 text-sm">
          <p className="font-medium">Format</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            <li>Kolom wajib: employee_code, full_name, email.</li>
            <li>branch, department, shift diisi dengan nama yang sudah ada.</li>
            <li>employment_type: permanent, contract, intern, freelance, daily.</li>
            <li>join_date: YYYY-MM-DD. Pemisah koma atau titik koma.</li>
            <li>Semua karyawan impor mendapat peran Karyawan.</li>
          </ul>
          <pre className="mt-4 overflow-x-auto rounded-[10px] bg-surface-muted p-3 text-xs">{sample}</pre>
        </Card>
      </div>
    </>
  );
}
