import { UserX } from "lucide-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export function NoEmployeeRecord() {
  return (
    <Card>
      <EmptyState
        icon={<UserX className="size-5" />}
        title="Akun belum terhubung ke data karyawan"
        description="Kamu anggota organisasi ini, tapi belum ada data karyawan dengan email kamu. Minta HR menambahkan kamu di menu Karyawan."
      />
    </Card>
  );
}
