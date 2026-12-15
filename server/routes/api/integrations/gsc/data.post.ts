import { defineHandler } from "nitro";
import { readBody, createError } from "nitro/h3";
import { getIntegrationRow, verifyUserWithClient } from "../../../../utils/integrations";
import { googleFetch, GSC_PROVIDER } from "../../../../utils/gsc";

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function normalizeRows(rows: any[] | undefined) {
  return (rows || []).map((r) => ({
    key: r.keys?.[0] ?? "",
    clicks: r.clicks ?? 0,
    impressions: r.impressions ?? 0,
    ctr: r.ctr ?? 0,
    position: r.position ?? 0,
  }));
}

export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  // TEMPORARY (pre-launch testing): visibility plan gate removed.
  // Restore `await requirePlan(userId, "business_pro")` before launch.
  const body = await readBody<{ startDate?: string; endDate?: string }>(event);

  const row = await getIntegrationRow(userId, GSC_PROVIDER, supabase);
  if (!row || row.status !== "connected") {
    throw createError({ statusCode: 404, statusMessage: "Google Search Console is not connected" });
  }
  if (!row.property_id) {
    throw createError({ statusCode: 400, statusMessage: "No Search Console property selected yet" });
  }

  const today = new Date();
  const defaultEnd = new Date(today);
  defaultEnd.setDate(today.getDate() - 2); // GSC data lags ~2 days
  const defaultStart = new Date(defaultEnd);
  defaultStart.setDate(defaultEnd.getDate() - 27);

  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  const startDate = body?.startDate && dateRe.test(body.startDate) ? body.startDate : isoDate(defaultStart);
  const endDate = body?.endDate && dateRe.test(body.endDate) ? body.endDate : isoDate(defaultEnd);

  const site = encodeURIComponent(row.property_id);
  const base = `/webmasters/v3/sites/${site}/searchAnalytics/query`;

  const query = async (dimensions: string[], rowLimit = 25) => {
    const data = await googleFetch(
      userId,
      base,
      {
        method: "POST",
        body: JSON.stringify({
          startDate,
          endDate,
          dimensions,
          rowLimit,
          dataState: "final",
        }),
      },
      supabase
    );
    return data.rows || [];
  };

  const [totalsRows, queryRows, pageRows, dateRows] = await Promise.all([
    query([], 1),
    query(["query"], 25),
    query(["page"], 25),
    query(["date"], 100),
  ]);

  const totals = totalsRows[0] || { clicks: 0, impressions: 0, ctr: 0, position: 0 };

  return {
    property: row.property_name || row.property_id,
    property_id: row.property_id,
    startDate,
    endDate,
    totals: {
      clicks: totals.clicks ?? 0,
      impressions: totals.impressions ?? 0,
      ctr: totals.ctr ?? 0,
      position: totals.position ?? 0,
    },
    topQueries: normalizeRows(queryRows),
    topPages: normalizeRows(pageRows),
    daily: normalizeRows(dateRows),
  };
});
