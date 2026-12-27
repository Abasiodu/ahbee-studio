import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { verifyUser } from "../../../utils/gsc";

export default defineHandler(async (event) => {
  await verifyUser(event);
  throw createError({ statusCode: 410, statusMessage: "New wallet deposits are no longer available. Existing deposits remain available for verification and reconciliation." });
});
