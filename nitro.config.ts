import { defineConfig } from "nitro";

export default defineConfig({
  serverDir: "./server",
  preset: "vercel",
  runtimeConfig: {
    turnUrls: "",
    turnSharedSecret: "",
    meteredTurnUsername: "",
    meteredTurnPassword: "",
    meteredTurnUrls: "",
  },
  vercel: {
    functions: {
      // Emit ONLY the single combined __server function.
      // Without this, Nitro also emits one function per API route,
      // which exceeds Vercel Hobby's 12-function limit.
      split: false,
    },
  },
});
