import { NextResponse } from "next/server";

const VERCEL_TOKEN = process.env.VERCEL_TOKEN;
const VERCEL_PROJECT_ID = process.env.VERCEL_PROJECT_ID;
const VERCEL_ORG_ID = process.env.VERCEL_ORG_ID;


export async function GET() {
  if (!VERCEL_TOKEN || !VERCEL_PROJECT_ID) {
    return NextResponse.json(
      { error: "VERCEL_TOKEN or VERCEL_PROJECT_ID not configured", deployments: [], total: 0 },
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
      const err = await res.text();
      return NextResponse.json({ error: `Vercel API error: ${res.status}`, detail: err }, { status: res.status });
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
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
