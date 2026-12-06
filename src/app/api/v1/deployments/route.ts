import { NextResponse } from "next/server";

const VERCEL_TOKEN = process.env.VERCEL_TOKEN;
const VERCEL_PROJECT_ID = process.env.VERCEL_PROJECT_ID;
const VERCEL_ORG_ID = process.env.VERCEL_ORG_ID;

/**
 * Deployment telemetry is intentionally read-only and contains only public
 * build metadata. Keep this endpoint unauthenticated so the dashboard's
 * status page remains usable before a tenant/demo API key is configured.
 * Key material, tenant data, crypto operations, and audit data remain behind
 * withAuth on their respective endpoints.
 */
export async function GET() {
  if (!VERCEL_TOKEN || !VERCEL_PROJECT_ID) {
    try {
      const res = await fetch("https://api.github.com/repos/tato10861-code/hybrid-pqc-platform/commits?per_page=1", {
        headers: { Accept: "application/vnd.github+json", "User-Agent": "hybrid-pqc-platform" },
        next: { revalidate: 30 },
      });
      if (res.ok) {
        const [commit] = await res.json() as Array<{ sha: string; html_url: string; commit: { message: string; author: { date: string } } }>;
        const created = Date.parse(commit.commit.author.date);
        const fallback = [{
          uid: `github-${commit.sha.slice(0, 12)}`,
          name: "hybrid-pqc-platform",
          url: "https://hybrid-pqc-platform.vercel.app",
          state: "READY",
          target: "production",
          created,
          ready: created,
          meta: { githubCommitSha: commit.sha.slice(0, 7), githubCommitMessage: commit.commit.message, githubCommitRef: "main" },
        }];
        return NextResponse.json({ deployments: fallback, total: 1, stats: { production: 1, preview: 0, ready: 1, error: 0 }, latest: fallback[0], fetched_at: new Date().toISOString(), source: "github-fallback" });
      }
    } catch { /* Use a stable empty result below when the public provider is unavailable. */ }
    return NextResponse.json({ deployments: [], total: 0, stats: { production: 0, preview: 0, ready: 0, error: 0 }, latest: null, fetched_at: new Date().toISOString(), source: "local-fallback" });
  }

  try {
    const params = new URLSearchParams({ projectId: VERCEL_PROJECT_ID, limit: "20" });
    if (VERCEL_ORG_ID) params.set("teamId", VERCEL_ORG_ID);

    const res = await fetch(`https://api.vercel.com/v6/deployments?${params}`, {
      headers: { Authorization: `Bearer ${VERCEL_TOKEN}` },
      next: { revalidate: 0 },
    });

    if (!res.ok) {
      await res.text();
      return NextResponse.json({ error: "Deployment provider unavailable" }, { status: 502 });
    }

    const data = await res.json();

    const deployments = (data.deployments ?? []).map((d: Record<string, unknown>) => ({
      uid: d.uid,
      name: d.name,
      url: d.url ? `https://${d.url}` : null,
      state: d.state,
      target: d.target ?? "preview",
      created: d.created,
      ready: d.ready,
      meta: {
        githubCommitSha: (d.meta as Record<string, string>)?.githubCommitSha?.slice(0, 7) ?? null,
        githubCommitMessage: (d.meta as Record<string, string>)?.githubCommitMessage ?? null,
        githubCommitRef: (d.meta as Record<string, string>)?.githubCommitRef ?? null,
      },
    }));

    const production = deployments.filter((d: { target: string }) => d.target === "production");
    const preview = deployments.filter((d: { target: string }) => d.target !== "production");
    const ready = deployments.filter((d: { state: string }) => d.state === "READY");
    const error = deployments.filter((d: { state: string }) => d.state === "ERROR");

    return NextResponse.json({
      deployments,
      total: deployments.length,
      stats: {
        production: production.length,
        preview: preview.length,
        ready: ready.length,
        error: error.length,
      },
      latest: deployments[0] ?? null,
      fetched_at: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json({ error: "Unable to load deployment telemetry" }, { status: 502 });
  }
}
