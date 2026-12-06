import { NextResponse } from "next/server";
import { dbReady, databaseConfigured } from "@/lib/db";

export async function GET() {
  let database = "not_configured";
  try {
    const sql = await dbReady();
    database = sql ? "neon_ready" : "ephemeral_development";
  } catch {
    database = "unavailable";
  }
  const ready = database !== "unavailable" && (databaseConfigured || process.env.NODE_ENV !== "production");
  return NextResponse.json({
    status: ready ? "healthy" : "degraded",
    version: "1.0.0",
    standards: ["FIPS 203", "FIPS 204"],
    storage: database,
    timestamp: new Date().toISOString(),
  }, { status: ready ? 200 : 503 });
}
