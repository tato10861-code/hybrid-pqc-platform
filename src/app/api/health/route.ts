import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "healthy",
    version: "1.0.0",
    standards: ["FIPS 203", "FIPS 204", "FIPS 205"],
    timestamp: new Date().toISOString(),
  });
}
