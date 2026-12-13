import { defineHandler } from "../../../../_libs/h3.mjs";
import { createError, readBody } from "../../../../_libs/h32.mjs";
import { getServiceClient, verifyUser } from "../../../../_chunks/gsc.mjs";
import { PLANS, paddleFetch } from "../../../../_chunks/paddle.mjs";
//#region server/routes/api/billing/paddle/checkout.post.ts
var checkout_post_default = defineHandler(async (event) => {
	const userId = await verifyUser(event);
	const planKey = (await readBody(event))?.plan;
	if (!planKey || !(planKey in PLANS)) throw createError({
		statusCode: 400,
		statusMessage: "plan must be 'growth' or 'business_pro'"
	});
	const plan = PLANS[planKey];
	const supabase = getServiceClient();
	const { data: userData, error: userError } = await supabase.auth.admin.getUserById(userId);
	if (userError || !userData?.user) throw createError({
		statusCode: 401,
		statusMessage: "Invalid or expired session"
	});
	const email = userData.user.email || void 0;
	const { data: existingSub } = await supabase.from("subscriptions").select("paddle_customer_id").eq("user_id", userId).maybeSingle();
	const transactionPayload = {
		items: [{
			price_id: plan.priceId,
			quantity: 1
		}],
		custom_data: {
			user_id: userId,
			plan: planKey
		}
	};
	if (existingSub?.paddle_customer_id) transactionPayload.customer_id = existingSub.paddle_customer_id;
	else if (email) transactionPayload.customer = { email };
	const transaction = await paddleFetch("/transactions", {
		method: "POST",
		body: JSON.stringify(transactionPayload)
	});
	const checkoutUrl = transaction?.checkout?.url || null;
	if (!checkoutUrl) throw createError({
		statusCode: 502,
		statusMessage: "Paddle did not return a checkout URL. Please try again."
	});
	return {
		checkoutUrl,
		transactionId: transaction?.id || null,
		plan: planKey
	};
});
//#endregion
export { checkout_post_default as default };
