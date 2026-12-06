/**
 * Browser-side API client configuration.
 *
 * The demo key is intentionally read-only. Production deployments should set
 * NEXT_PUBLIC_DEMO_API_KEY to a tenant-scoped credential or replace this demo
 * flow with SSO/OIDC before exposing the dashboard.
 */
export const API_KEY = process.env.NEXT_PUBLIC_DEMO_API_KEY ?? "pqc_live_demo_key_readonly_1234";

export function apiHeaders(extra?: HeadersInit): HeadersInit {
  return { "x-api-key": API_KEY, ...extra };
}
