import React from "react";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Hybrid PQC Platform — Post-Quantum Cryptography as a Service",
  description: "Enterprise-grade Post-Quantum Cryptography platform. ML-KEM-768, ML-DSA-65, hybrid key exchange, multi-tenant key management. NIST FIPS 203/204/205 compliant.",
  keywords: ["post-quantum cryptography", "ML-KEM", "ML-DSA", "hybrid PQC", "quantum-safe", "FIPS 203", "FIPS 204"],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
