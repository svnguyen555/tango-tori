import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tango Tori",
  description:
    "Turn highlighted vocabulary from Japanese books into reviewed Anki cards.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
