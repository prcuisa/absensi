"use client";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function ErrorBoundary({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center px-5 py-16 text-center">
      <h1 className="text-lg font-semibold">Terjadi kesalahan</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Coba lagi. Jika terus terjadi, hubungi admin{error.digest ? ` dengan kode ${error.digest}` : ""}.
      </p>
      <Button className="mt-6" onClick={() => reset()}>
        Coba lagi
      </Button>
    </main>
  );
}
