import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const inter = localFont({
  src: "./fonts/Inter-Variable.woff2",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
});

const bebas = localFont({
  src: "./fonts/BebasNeue-Regular.woff2",
  variable: "--font-bebas",
  weight: "400",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Eventflix", template: "%s · Eventflix" },
  description: "Our family's weddings and functions, all in one place.",
  // Private family site: never listed by search engines.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0e0e12",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${bebas.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col pb-16 md:pb-0">{children}</body>
    </html>
  );
}
