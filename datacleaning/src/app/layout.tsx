import type { Metadata } from "next";
import { IBM_Plex_Sans, Inter } from "next/font/google";
import "./globals.css";
import { SITE_URL } from "@/lib/constants";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "NoNull | Clean data. Start with clarity.",
    template: "%s | NoNull",
  },
  description:
    "Clean and prepare CSV datasets with NoNull. Start with a local file or a Kaggle dataset path.",
  applicationName: "NoNull",
  category: "technology",
  keywords: [
    "CSV data cleaning",
    "dataset preparation",
    "Kaggle dataset",
    "data analysis",
  ],
  robots: { index: true, follow: true },
  icons: { icon: "/main.png", apple: "/main.png" },
};

const inter = Inter({
  variable: "--font-Inter",
  subsets: ["latin"],
});

const ibmplexsans = IBM_Plex_Sans({
  variable: "--font-IBMfont",
  subsets: ["latin"],
});


export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${ibmplexsans.variable} h-full antialiased`}
    >
        <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
