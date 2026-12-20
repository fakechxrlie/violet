import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/space-grotesk/wght.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import { AccountProvider } from "@/components/account-provider";
import { pitch } from "@/lib/violet";
import "./globals.css";

export const metadata: Metadata = {
  title: "VIOLET — Safety, Control, Performance",
  description: pitch,
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#08080a",
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <AccountProvider>{children}</AccountProvider>
      </body>
    </html>
  );
}
