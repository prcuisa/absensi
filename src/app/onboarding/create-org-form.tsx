"use client";
import { useActionState, useState } from "react";
import { createOrganization } from "@/features/org/actions";
import { TIMEZONES } from "@/features/org/timezones";
import { Field, Input, Select } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);

export function CreateOrgForm() {
  const [state, action] = useActionState(createOrganization, null);
  const [slug, setSlug] = useState("");
  const [touched, setTouched] = useState(false);

  return (
    <form action={action} className="mt-4 space-y-4" noValidate>
      <FormMessage state={state?.fieldErrors ? null : state} />
      <Field label="Nama perusahaan" htmlFor="name" error={state?.fieldErrors?.name}>
        <Input id="name" name="name" required onChange={(e) => !touched && setSlug(slugify(e.target.value))} />
      </Field>
      <Field label="Slug" htmlFor="slug" hint="Pengenal unik, mis. pt-maju-jaya" error={state?.fieldErrors?.slug}>
        <Input
          id="slug"
          name="slug"
          required
          value={slug}
          onChange={(e) => {
            setTouched(true);
            setSlug(slugify(e.target.value));
          }}
        />
      </Field>
      <Field label="Zona waktu" htmlFor="timezone" error={state?.fieldErrors?.timezone}>
        <Select id="timezone" name="timezone" defaultValue="Asia/Jakarta">
          {TIMEZONES.map((tz) => (
            <option key={tz.value} value={tz.value}>
              {tz.label}
            </option>
          ))}
        </Select>
      </Field>
      <SubmitButton pendingText="Membuat…">Buat organisasi</SubmitButton>
    </form>
  );
}
