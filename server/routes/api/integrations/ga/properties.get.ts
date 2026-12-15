import { defineHandler } from "nitro";
import { GA_PROVIDER, googleApiFetch, verifyUser } from "../../../../utils/integrations";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const data = await googleApiFetch(
    userId,
    GA_PROVIDER,
    "https://analyticsadmin.googleapis.com/v1beta/accountSummaries"
  );
  const properties: Array<{ id: string; name: string; account: string }> = [];
  for (const account of data.accountSummaries || []) {
    for (const prop of account.propertySummaries || []) {
      properties.push({
        id: prop.property,
        name: prop.displayName || prop.property,
        account: account.displayName || "",
      });
    }
  }
  return { properties };
});
