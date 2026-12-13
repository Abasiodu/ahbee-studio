import { defineHandler } from "../../../../_libs/h3.mjs";
import { createError } from "../../../../_libs/h32.mjs";
import { GSC_PROVIDER, getServiceClient, verifyUser } from "../../../../_chunks/gsc.mjs";
//#region server/routes/api/integrations/gsc/disconnect.post.ts
var disconnect_post_default = defineHandler(async (event) => {
	const userId = await verifyUser(event);
	const supabase = getServiceClient();
	const { data: row } = await supabase.from("integrations").select("access_token, refresh_token").eq("user_id", userId).eq("provider", GSC_PROVIDER).maybeSingle();
	const tokenToRevoke = row?.refresh_token || row?.access_token;
	if (tokenToRevoke) try {
		await fetch("https://oauth2.googleapis.com/revoke", {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({ token: tokenToRevoke })
		});
	} catch {}
	const { error } = await supabase.from("integrations").delete().eq("user_id", userId).eq("provider", GSC_PROVIDER);
	if (error) throw createError({
		statusCode: 500,
		statusMessage: `Database error: ${error.message}`
	});
	return { ok: true };
});
//#endregion
export { disconnect_post_default as default };
