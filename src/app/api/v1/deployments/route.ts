import { NextResponse } from "next/server";
import { withAuth } from "@/lib/api-auth";

const VERCEL_TOKEN = process.env.VERCEL_TOKEN;
const VERCEL_PROJECT_ID = process.env.VERCEL_PROJECT_ID;
const VERCEL_ORG_ID = process.env.VERCEL_ORG_ID;


export const GET = withAuth(async () => {
  if (!VERCEL_TOKEN || !VERCEL_PROJECT_ID) {
    return NextResponse.json(
      { error: "Deployment telemetry is not configured", deployments: [], total: 0 },
      { status: 503 }
    );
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
});
