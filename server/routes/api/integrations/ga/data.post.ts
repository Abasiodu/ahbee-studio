import { defineHandler } from "nitro";
import { createError, readBody } from "nitro/h3";
import { GA_PROVIDER, getIntegrationRow, googleApiFetch, verifyUserWithClient } from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const body = await readBody<{ startDate?: string; endDate?: string }>(event);

  const row = await getIntegrationRow(userId, GA_PROVIDER, supabase);
  if (!row || row.status !== "connected") {
    throw createError({ statusCode: 404, statusMessage: "Google Analytics is not connected" });
  }
  if (!row.property_id) {
    throw createError({ statusCode: 400, statusMessage: "No GA4 property selected yet" });
  }

  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  const today = new Date();
  const defaultEnd = new Date(today);
  defaultEnd.setDate(today.getDate() - 1);
  const defaultStart = new Date(defaultEnd);
  defaultStart.setDate(defaultEnd.getDate() - 27);
  const iso = (d: Date) => d.toISOString().slice(0, 10);

  const startDate = body?.startDate && dateRe.test(body.startDate) ? body.startDate : iso(defaultStart);
  const endDate = body?.endDate && dateRe.test(body.endDate) ? body.endDate : iso(defaultEnd);

  const data = await googleApiFetch(
    userId,
    GA_PROVIDER,
    `https://analyticsdata.googleapis.com/v1beta/${row.property_id}:runReport`,
    {
      method: "POST",
      body: JSON.stringify({
        dateRanges: [{ startDate, endDate }],
        metrics: [
          { name: "sessions" },
          { name: "totalUsers" },
          { name: "screenPageViews" },
          { name: "averageSessionDuration" },
          { name: "conversions" },
        ],
        dimensions: [{ name: "date" }],
      }),
    },
    supabase
  );

  const rows = (data.rows || []).map((r: any) => ({
    date: r.dimensionValues?.[0]?.value ?? "",
    sessions: Number(r.metricValues?.[0]?.value ?? 0),
    users: Number(r.metricValues?.[1]?.value ?? 0),
    pageViews: Number(r.metricValues?.[2]?.value ?? 0),
    avgSessionDuration: Number(r.metricValues?.[3]?.value ?? 0),
    conversions: Number(r.metricValues?.[4]?.value ?? 0),
  }));

  const totals = rows.reduce(
    (acc: any, r: any) => ({
      sessions: acc.sessions + r.sessions,
      users: acc.users + r.users,
      pageViews: acc.pageViews + r.pageViews,
      conversions: acc.conversions + r.conversions,
    }),
    { sessions: 0, users: 0, pageViews: 0, conversions: 0 }
  );

  return {
    property: row.property_name || row.property_id,
    property_id: row.property_id,
    startDate,
    endDate,
    totals,
    daily: rows,
  };
});
