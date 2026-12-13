import { defineConfig } from "nitro";

export default defineConfig({
  serverDir: "./server",
  preset: "vercel",
  // Vercel Hobby allows max 12 Serverless Functions per deployment.
  // The vercel preset emits one route per API endpoint (13) plus the SPA
  // catch-all (1) = 14 counted functions. Route rules below collapse all
  // /api/* traffic into the single __server function (which already bundles
  // every handler), so the generated config counts 1 function total.
  // All endpoint URLs and handlers are unchanged.
  routeRules: {
    "/api/**": {
      // @ts-expect-error - vercel preset option, not in base RouteRules type
      vercel: { function: "__server" },
    },
  },
});
