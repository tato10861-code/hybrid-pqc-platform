/**
 * Browser-side API client configuration.
 *
 * NEXT_PUBLIC_DEMO_API_KEY must be set at build time for the demo flow.
 * Production deployments should replace this with SSO/OIDC before exposing
 * the dashboard.
 */
export const API_KEY = process.env.NEXT_PUBLIC_DEMO_API_KEY ?? "";

export function apiHeaders(extra?: HeadersInit): HeadersInit {
  return { "x-api-key": API_KEY, ...extra };
}
