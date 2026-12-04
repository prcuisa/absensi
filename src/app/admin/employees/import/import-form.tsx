"use client";
import { useActionState } from "react";
import { importEmployees } from "@/features/employees/actions";
import { Field, Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";

export function ImportForm() {
  const [state, action] = useActionState(importEmployees, null);
  return (
    <form action={action} className="space-y-4">
      <FormMessage state={state} />
      <Field label="File CSV" htmlFor="file" hint="Maks. 1 MB / 1000 baris.">
        <Input id="file" name="file" type="file" accept=".csv,text/csv" required className="py-2" />
      </Field>
      <SubmitButton pendingText="Mengimpor…">Impor</SubmitButton>
    </form>
  );
}
