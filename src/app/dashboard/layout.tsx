"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

const nav = [
  { href: "/keys", label: "Key Management", icon: "🔑" },
  { href: "/crypto", label: "Crypto Lab", icon: "🧪" },
  { href: "/audit", label: "Audit Log", icon: "🔍" },
  { href: "/deployments", label: "Deployments", icon: "🚀" },
  { href: "/telemetry", label: "Telemetry", icon: "📊" },
  { href: "/policies", label: "Policies", icon: "📋" },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  useEffect(() => {
    void fetch("/api/session").catch(() => undefined);
  }, []);

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#060b18" }}>
      {/* Sidebar */}
      <aside style={{ width: 240, background: "#080f20", borderRight: "1px solid #1a2d4a", display: "flex", flexDirection: "column", position: "fixed", top: 0, left: 0, height: "100vh" }}>
        <div style={{ padding: "20px 20px 16px", borderBottom: "1px solid #1a2d4a" }}>
          <Link href="/" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none" }}>
            <div style={{ width: 32, height: 32, background: "linear-gradient(135deg, #3b82f6, #0ea5e9)", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, flexShrink: 0 }}>🔐</div>
            <div>
              <div style={{ color: "#e2e8f0", fontWeight: 700, fontSize: 15, letterSpacing: "-0.01em" }}>PQC Forge</div>
              <div style={{ color: "#3b82f6", fontSize: 11, fontWeight: 600 }}>Enterprise Platform</div>
            </div>
          </Link>
        </div>

        <nav style={{ flex: 1, padding: "12px 10px", display: "flex", flexDirection: "column", gap: 2 }}>
          {nav.map((item) => {
            const active = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "9px 12px",
                  borderRadius: 8,
                  textDecoration: "none",
                  fontSize: 14,
                  fontWeight: active ? 600 : 400,
                  color: active ? "#e2e8f0" : "#64748b",
                  background: active ? "#1a2d4a" : "transparent",
                  transition: "all 0.15s",
                }}
              >
                <span style={{ fontSize: 16 }}>{item.icon}</span>
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div style={{ padding: "16px", borderTop: "1px solid #1a2d4a" }}>
          <div style={{ background: "#0c1526", border: "1px solid #1a2d4a", borderRadius: 10, padding: "12px" }}>
            <div style={{ fontSize: 11, color: "#22c55e", fontWeight: 600, marginBottom: 4, display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 6, height: 6, background: "#22c55e", borderRadius: "50%", display: "inline-block" }}></span>
              Demo Tenant
            </div>
            <div style={{ fontSize: 12, color: "#94a3b8", fontFamily: "monospace", wordBreak: "break-all" }}>
              {process.env.NEXT_PUBLIC_DEMO_API_KEY ? "Demo credential configured" : "Demo tenant not configured"}
            </div>
            <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>Starter Plan · 100 rpm</div>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <main style={{ marginLeft: 240, flex: 1, padding: "32px", overflowY: "auto" }}>
        {children}
      </main>
    </div>
  );
}
