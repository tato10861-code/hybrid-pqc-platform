import { NextResponse } from "next/server";
import { DEMO_API_KEY } from "@/lib/tenancy";

export function GET() {
  if (process.env.DEMO_MODE !== "true") {
    return NextResponse.json({ error: "Demo session is disabled" }, { status: 404 });
  }
  const response = NextResponse.json({ authenticated: true, tenant_id: "tenant_demo", mode: "demo" });
  response.cookies.set("pqc_demo_session", DEMO_API_KEY, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60,
  });
  return response;
}
