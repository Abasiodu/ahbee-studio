import { HTTPError, NullProtoObj, hasProp } from "./h3+rou3+srvx.mjs";
import { redirect } from "./h3.mjs";
//#region node_modules/.pnpm/h3@2.1.1_crossws@0.4.17_srvx@1.0.10__ocache@0.3.2/node_modules/h3/dist/h3.mjs
function parseURLEncodedBody(body) {
	return collectEntries(new URLSearchParams(body).entries());
}
function parseFormData(form) {
	return collectEntries(form.entries());
}
function collectEntries(entries) {
	const parsed = new NullProtoObj();
	for (const [key, value] of entries) if (hasProp(parsed, key)) {
		if (!Array.isArray(parsed[key])) parsed[key] = [parsed[key]];
		parsed[key].push(value);
	} else parsed[key] = value;
	return parsed;
}
async function readBody(event, options) {
	const mediaType = (event.req.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
	const type = options?.type;
	if (type === "formData") {
		let form;
		try {
			form = await event.req.formData();
		} catch (error) {
			if (HTTPError.isError(error)) throw error;
			throw new HTTPError({
				status: 400,
				statusText: "Bad Request",
				message: "Invalid form data body"
			});
		}
		return parseFormData(form);
	}
	if (!type && mediaType === "multipart/form-data") throw new HTTPError({
		status: 415,
		statusText: "Unsupported Media Type",
		message: "Multipart bodies are not supported"
	});
	const text = await event.req.text();
	if (type === "text") return text;
	if (!text) return;
	if (type === "urlencoded" || !type && mediaType === "application/x-www-form-urlencoded") return parseURLEncodedBody(text);
	try {
		return JSON.parse(text);
	} catch {
		throw new HTTPError({
			status: 400,
			statusText: "Bad Request",
			message: "Invalid JSON body"
		});
	}
}
function createError(arg1, arg2) {
	return new HTTPError(arg1, arg2);
}
function getRequestHeader(event, name) {
	return event.req.headers.get(name) || void 0;
}
function readRawBody(event, encoding = "utf8") {
	return encoding ? event.req.text() : event.req.arrayBuffer().then((r) => new Uint8Array(r));
}
var sendRedirect = (_, loc, code) => redirect(loc, code);
//#endregion
export { createError, getRequestHeader, readBody, readRawBody, sendRedirect };
