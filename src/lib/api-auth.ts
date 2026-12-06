/**
 * API authentication middleware for Next.js route handlers.
 * Validates X-API-Key header and returns resolved tenant.
 */

import { NextRequest, NextResponse } from "next/server";
import { DEMO_API_KEY, tenantFromApiKey, tenantCheckRateLimit, type Tenant } from "@/lib/tenancy";
import { auditLog } from "@/lib/audit";

export type AuthContext = {
  tenant: Tenant;
  apiKey: string;
  sourceIp: string | null;
};

export function requireWritable(tenant: Tenant): NextResponse | null {
  if (!tenant.read_only) return null;
  return NextResponse.json(
    { error: "Tenant is read-only", code: "READ_ONLY_TENANT" },
    { status: 403 }
  );
}

export function getSourceIp(req: NextRequest): string | null {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    req.headers.get("x-real-ip") ??
    null
  );
}

export function withAuth(
  handler: (req: NextRequest, ctx: AuthContext) => Promise<NextResponse>
) {
  return async (req: NextRequest): Promise<NextResponse> => {
    const cookieDemoKey = process.env.DEMO_MODE === "true" ? req.cookies.get("pqc_demo_session")?.value : undefined;
    const apiKey = req.headers.get("x-api-key") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? (cookieDemoKey === DEMO_API_KEY ? cookieDemoKey : undefined);
    const sourceIp = getSourceIp(req);

    if (!apiKey) {
      return NextResponse.json(
        { error: "Missing X-API-Key header", code: "UNAUTHENTICATED" },
        { status: 401 }
      );
    }

    const tenant = await tenantFromApiKey(apiKey);
    if (!tenant) {
      await auditLog({
        tenant_id: "unknown",
        actor_id: null,
        action: "auth.failure",
        resource_id: null,
        outcome: "failure",
        source_ip: sourceIp,
        user_agent: req.headers.get("user-agent"),
        details: { reason: "invalid_api_key" },
      });
      return NextResponse.json(
        { error: "Invalid API key", code: "UNAUTHORIZED" },
        { status: 401 }
      );
    }

    if (!(await tenantCheckRateLimit(tenant.tenant_id, tenant.rate_limit_rpm))) {
      await auditLog({
        tenant_id: tenant.tenant_id,
        api_key: apiKey,
        action: "rate_limit.exceeded",
        resource_id: null,
        outcome: "failure",
        source_ip: sourceIp,
        user_agent: req.headers.get("user-agent"),
        details: { limit_rpm: tenant.rate_limit_rpm },
      });
      return NextResponse.json(
        { error: "Rate limit exceeded", code: "RATE_LIMITED", retry_after: 60 },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    return handler(req, { tenant, apiKey, sourceIp });
  };
}

export function apiError(message: string, status: number, code?: string) {
  return NextResponse.json({ error: message, code: code ?? "ERROR" }, { status });
}
