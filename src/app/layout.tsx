import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { ServiceWorkerRegistrar } from "@/components/pwa/service-worker-registrar";
import { NetworkStatus } from "@/components/pwa/network-status";
import { publicEnv } from "@/lib/env";

export const metadata: Metadata = {
  title: { default: "Absensi by PRCUISA", template: "%s · Absensi by PRCUISA" },
  description: "Smarter Attendance. Secure Workforce. Platform absensi & manajemen tenaga kerja oleh PRCUISA Labs.",
  applicationName: "Absensi by PRCUISA",
  metadataBase: new URL(publicEnv.NEXT_PUBLIC_APP_URL),
  appleWebApp: { capable: true, title: "Absensi", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#009AA5" },
    { media: "(prefers-color-scheme: dark)", color: "#111313" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" suppressHydrationWarning className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <NetworkStatus />
          {children}
          <ServiceWorkerRegistrar />
        </ThemeProvider>
      </body>
    </html>
  );
}
