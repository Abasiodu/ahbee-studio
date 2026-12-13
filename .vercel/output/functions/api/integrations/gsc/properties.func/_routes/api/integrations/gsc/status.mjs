import { defineHandler } from "../../../../_libs/h3.mjs";
import { getIntegrationRow, toPublicStatus, verifyUser } from "../../../../_chunks/gsc.mjs";
//#region server/routes/api/integrations/gsc/status.get.ts
var status_get_default = defineHandler(async (event) => {
	return { integration: toPublicStatus(await getIntegrationRow(await verifyUser(event))) };
});
//#endregion
export { status_get_default as default };
