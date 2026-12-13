import { defineHandler } from "../../_libs/h3.mjs";
import { createError, readBody } from "../../_libs/h32.mjs";
import { verifyUser } from "../../_chunks/gsc.mjs";
import { consumeFreeAiUsage, getUserPlan } from "../../_chunks/plans.mjs";
//#region server/routes/api/openrouter.post.ts
var openrouter_post_default = defineHandler(async (event) => {
	const userId = await verifyUser(event);
	await consumeFreeAiUsage(userId, await getUserPlan(userId));
	const apiKey = process.env.OPENROUTER_API_KEY;
	if (!apiKey) throw createError({
		statusCode: 500,
		statusMessage: "OpenRouter API key not configured on the server"
	});
	const body = await readBody(event);
	if (!body?.messages || !Array.isArray(body.messages)) throw createError({
		statusCode: 400,
		statusMessage: "messages array is required"
	});
	try {
		const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: `Bearer ${apiKey}`,
				"HTTP-Referer": "https://ahbeeagency.com",
				"X-Title": "Ahbee AI"
			},
			body: JSON.stringify({
				model: body.model || "openrouter/auto",
				messages: body.messages,
				temperature: body.temperature ?? .7,
				max_tokens: body.max_tokens ?? 1e3
			})
		});
		if (!response.ok) {
			const errorText = await response.text();
			throw createError({
				statusCode: response.status,
				statusMessage: `OpenRouter API error: ${errorText}`
			});
		}
		return await response.json();
	} catch (err) {
		if (err.statusCode) throw err;
		throw createError({
			statusCode: 500,
			statusMessage: err.message || "Failed to call OpenRouter API"
		});
	}
});
//#endregion
export { openrouter_post_default as default };
