globalThis.__nitro_main__ = import.meta.url;
import { HTTPError, NodeResponse } from "./_libs/h3+rou3+srvx.mjs";
import { H3Core, composeMiddleware, defineHandler, defineLazyEventHandler, toEventHandler } from "./_libs/h3.mjs";
import { createMatcherFromFind, headers, memoizeRouteRulesMatcher } from "./_libs/h33.mjs";
//#region node_modules/.pnpm/nitro@3.0.261103-rc/node_modules/nitro/dist/runtime/internal/polyfills/fast-response.mjs
if (globalThis.Response !== NodeResponse) globalThis.Response = NodeResponse;
//#endregion
//#region node_modules/.pnpm/nitro@3.0.261103-rc/node_modules/nitro/dist/presets/vercel/runtime/isr.mjs
var ISR_URL_PARAM = "__isr_route";
function isrRouteRewrite(reqUrl, xNowRouteMatches) {
	const queryIndex = reqUrl.indexOf("?");
	const reqParams = queryIndex === -1 ? new URLSearchParams() : new URLSearchParams(reqUrl.slice(queryIndex + 1));
	const isrURL = (xNowRouteMatches ? new URLSearchParams(xNowRouteMatches).get("__isr_route") : null) ?? reqParams.get("__isr_route");
	if (!isrURL) return;
	reqParams.delete(ISR_URL_PARAM);
	return [isrURL, reqParams.toString()];
}
//#endregion
//#region node_modules/.pnpm/nitro@3.0.261103-rc/node_modules/nitro/dist/runtime/internal/static-missing.mjs
var static_missing_default = defineHandler(() => {
	throw new HTTPError({
		status: 404,
		headers: { "cache-control": "no-store" }
	});
});
//#endregion
//#region #nitro/virtual/routing
var findRouteRules = /* @__PURE__ */ (() => {
	const $0 = {
		route: "/assets/**",
		rank: 0,
		rules: [{
			name: "headers",
			route: "/assets/**",
			handler: headers,
			options: { "cache-control": "public, max-age=31536000, immutable" }
		}]
	};
	return (m, p) => {
		let r = [];
		if (p.charCodeAt(p.length - 1) === 47) p = p.slice(0, -1);
		let s = p.split("/");
		let l = s.length;
		let _w;
		if (l > 1) {
			if (s[1] === "assets") r.push(l > 2 ? {
				data: $0,
				params: {
					"0": _w = p.slice(8),
					_: _w
				}
			} : {
				data: $0,
				params: {}
			});
		}
		return r.reverse();
	};
})();
var _lazy_8372b8346e8eb0e3 = defineLazyEventHandler(() => import("./_routes/api/billing/paddle/cancel.mjs"));
var _lazy_ab7cf19f2709fa6a = defineLazyEventHandler(() => import("./_routes/api/billing/paddle/checkout.mjs"));
var _lazy_032c8a688a3c9824 = defineLazyEventHandler(() => import("./_routes/api/billing/paddle/status.mjs"));
var _lazy_79542b05dd952b7d = defineLazyEventHandler(() => import("./_routes/api/billing/paddle/webhook.mjs"));
var _lazy_d2ce3657352b3e93 = defineLazyEventHandler(() => import("./_routes/api/integrations/gsc/callback.mjs"));
var _lazy_a1d1cfd73b0d545d = defineLazyEventHandler(() => import("./_routes/api/integrations/gsc/data.mjs"));
var _lazy_62ff03a6fbbcdf32 = defineLazyEventHandler(() => import("./_routes/api/integrations/gsc/disconnect.mjs"));
var _lazy_b0022c66945a7cfd = defineLazyEventHandler(() => import("./_routes/api/integrations/gsc/properties.mjs"));
var _lazy_e9cbce039660725d = defineLazyEventHandler(() => import("./_routes/api/integrations/gsc/select_property.mjs"));
var _lazy_348186909e11f129 = defineLazyEventHandler(() => import("./_routes/api/integrations/gsc/start.mjs"));
var _lazy_0569b34b70acd172 = defineLazyEventHandler(() => import("./_routes/api/integrations/gsc/status.mjs"));
var _lazy_ba842a50e47c9fd2 = defineLazyEventHandler(() => import("./_routes/api/openrouter.mjs"));
var _lazy_9ea4a45ee34c5b70 = defineLazyEventHandler(() => import("./_routes/api/seo_audit.mjs"));
var _lazy_dccfdfbde07165aa = defineLazyEventHandler(() => import("./_chunks/renderer-template.mjs"));
var findRoute = /* @__PURE__ */ (() => {
	const $13 = {
		__proto__: null,
		"/api/billing/paddle/cancel": {
			__proto__: null,
			"POST": {
				route: "/api/billing/paddle/cancel",
				method: "post",
				handler: _lazy_8372b8346e8eb0e3
			}
		},
		"/api/billing/paddle/checkout": {
			__proto__: null,
			"POST": {
				route: "/api/billing/paddle/checkout",
				method: "post",
				handler: _lazy_ab7cf19f2709fa6a
			}
		},
		"/api/billing/paddle/status": {
			__proto__: null,
			"GET": {
				route: "/api/billing/paddle/status",
				method: "get",
				handler: _lazy_032c8a688a3c9824
			}
		},
		"/api/billing/paddle/webhook": {
			__proto__: null,
			"POST": {
				route: "/api/billing/paddle/webhook",
				method: "post",
				handler: _lazy_79542b05dd952b7d
			}
		},
		"/api/integrations/gsc/callback": {
			__proto__: null,
			"GET": {
				route: "/api/integrations/gsc/callback",
				method: "get",
				handler: _lazy_d2ce3657352b3e93
			}
		},
		"/api/integrations/gsc/data": {
			__proto__: null,
			"POST": {
				route: "/api/integrations/gsc/data",
				method: "post",
				handler: _lazy_a1d1cfd73b0d545d
			}
		},
		"/api/integrations/gsc/disconnect": {
			__proto__: null,
			"POST": {
				route: "/api/integrations/gsc/disconnect",
				method: "post",
				handler: _lazy_62ff03a6fbbcdf32
			}
		},
		"/api/integrations/gsc/properties": {
			__proto__: null,
			"GET": {
				route: "/api/integrations/gsc/properties",
				method: "get",
				handler: _lazy_b0022c66945a7cfd
			}
		},
		"/api/integrations/gsc/select-property": {
			__proto__: null,
			"POST": {
				route: "/api/integrations/gsc/select-property",
				method: "post",
				handler: _lazy_e9cbce039660725d
			}
		},
		"/api/integrations/gsc/start": {
			__proto__: null,
			"GET": {
				route: "/api/integrations/gsc/start",
				method: "get",
				handler: _lazy_348186909e11f129
			}
		},
		"/api/integrations/gsc/status": {
			__proto__: null,
			"GET": {
				route: "/api/integrations/gsc/status",
				method: "get",
				handler: _lazy_0569b34b70acd172
			}
		},
		"/api/openrouter": {
			__proto__: null,
			"POST": {
				route: "/api/openrouter",
				method: "post",
				handler: _lazy_ba842a50e47c9fd2
			}
		},
		"/api/seo-audit": {
			__proto__: null,
			"POST": {
				route: "/api/seo-audit",
				method: "post",
				handler: _lazy_9ea4a45ee34c5b70
			}
		}
	}, $14 = {
		route: "/**",
		handler: _lazy_dccfdfbde07165aa
	};
	return (m, p) => {
		if (p.charCodeAt(p.length - 1) === 47) p = p.slice(0, -1);
		let _n = $13[p];
		if (_n !== void 0) {
			let _d = _n[m];
			if (_d === void 0) _d = _n[""];
			if (_d !== void 0) return { data: _d };
		}
		let l = p.split("/").length;
		let _w;
		return l > 1 ? {
			data: $14,
			params: {
				"0": _w = p.slice(1),
				_: _w
			}
		} : {
			data: $14,
			params: {}
		};
	};
})();
var findRoutedMiddleware = /* @__PURE__ */ (() => {
	const $0 = toEventHandler(static_missing_default), $1 = (s, c, e) => {
		for (; c < e; c++) if (!s[c]) return false;
		return true;
	};
	return (m, p) => {
		let r = [];
		if (p.charCodeAt(p.length - 1) === 47) p = p.slice(0, -1);
		let s = p.split("/");
		let l = s.length;
		if (l > 1) {
			if (s[1] === "assets") {
				if (m === "GET") {
					if (l > 2 && $1(s, 2, l)) r.push({
						data: $0,
						params: { "path": p.slice(8) }
					});
				} else if (m === "HEAD") {
					if (l > 2 && $1(s, 2, l)) r.push({
						data: $0,
						params: { "path": p.slice(8) }
					});
				}
			}
		}
		return r.reverse();
	};
})();
[].filter(Boolean);
//#endregion
//#region node_modules/.pnpm/nitro@3.0.261103-rc/node_modules/nitro/dist/runtime/internal/error/utils.mjs
function createErrorHeaders(error, event, unhandled) {
	const headers = new Headers(unhandled ? {} : error.headers);
	const errHeaders = event.res?.errHeaders;
	if (errHeaders) for (const [name, value] of errHeaders) if (name === "set-cookie") headers.append(name, value);
	else headers.set(name, value);
	return headers;
}
//#endregion
//#region node_modules/.pnpm/nitro@3.0.261103-rc/node_modules/nitro/dist/runtime/internal/error/prod.mjs
var errorHandler = (error, event) => {
	const res = defaultHandler(error, event);
	return new NodeResponse(typeof res.body === "string" ? res.body : JSON.stringify(res.body, null, 2), res);
};
function defaultHandler(error, event) {
	const unhandled = error.unhandled ?? !HTTPError.isError(error);
	const { status = 500, statusText = "" } = unhandled ? {} : error;
	if (status === 404) {
		const url = event.url || new URL(event.req.url);
		const baseURL = "/";
		if (/^\/[^/]/.test(baseURL) && !url.pathname.startsWith(baseURL)) return {
			status: 302,
			headers: new Headers({ location: `${baseURL}${url.pathname.slice(1)}${url.search}` })
		};
	}
	const headers = createErrorHeaders(error, event, unhandled);
	headers.set("content-type", "application/json; charset=utf-8");
	return {
		status,
		statusText,
		headers,
		body: {
			error: true,
			...unhandled ? {
				status,
				unhandled: true
			} : typeof error.toJSON === "function" ? error.toJSON() : {
				status,
				statusText,
				message: error.message
			}
		}
	};
}
//#endregion
//#region #nitro/virtual/error-handler
var errorHandlers = [errorHandler];
async function error_handler_default(error, event) {
	for (const handler of errorHandlers) try {
		const response = await handler(error, event, { defaultHandler });
		if (response) return response;
	} catch (error) {
		console.error(error);
	}
}
//#endregion
//#region #nitro/virtual/app
function createNitroApp() {
	const captureError = (error, errorCtx) => {
		if (errorCtx?.event) {
			const errors = errorCtx.event.req.context?.nitro?.errors;
			if (errors) errors.push({
				error,
				context: errorCtx
			});
		}
	};
	const h3App = createH3App({ onError(error, event) {
		return error_handler_default(error, event);
	} });
	let appHandler = (req) => {
		req.context ||= {};
		req.context.nitro = req.context.nitro || { errors: [] };
		return h3App.fetch(req);
	};
	return {
		fetch: appHandler,
		h3: h3App,
		hooks: void 0,
		captureError
	};
}
function initNitroPlugins(app) {
	return app;
}
function createH3App(config) {
	const h3App = new H3Core(config);
	h3App["~findRoute"] = (event) => {
		event.context.routeRules = getRouteRules(event.req.method, event.url.pathname).routeRules;
		if (event.req.method === "HEAD") {
			const route = findRoute("HEAD", event.url.pathname);
			return route?.data.method ? route : findRoute("GET", event.url.pathname);
		}
		return findRoute(event.req.method, event.url.pathname) ?? findMethodNotAllowed(event.req.method, event.url.pathname);
	};
	const findMethodNotAllowed = createMethodNotAllowedMatcher(findRoute, ["GET", "POST"]);
	h3App["~middleware"].push(createRouteRulesMiddleware());
	h3App["~middleware"].push(createRoutedMiddleware(findRoutedMiddleware));
	h3App["~middleware"].push(createCacheRuleMiddleware());
	return h3App;
}
//#endregion
//#region node_modules/.pnpm/nitro@3.0.261103-rc/node_modules/nitro/dist/runtime/internal/app.mjs
var APP_ID = "default";
function useNitroApp() {
	let instance = useNitroApp._instance;
	if (instance) return instance;
	instance = useNitroApp._instance = createNitroApp();
	globalThis.__nitro__ = globalThis.__nitro__ || {};
	globalThis.__nitro__[APP_ID] = instance;
	initNitroPlugins(instance);
	return instance;
}
function getRouteRules(method, pathname) {
	return matchRouteRules(method, pathname);
}
function createRouteRulesMiddleware() {
	const middleware = (event, next) => {
		const { rules, cache } = resolveRouteRuleChains(event.req.method, event.url.pathname);
		if (cache) event[kCacheRule] = cache;
		return rules ? rules(event, next) : next();
	};
	return markUntraced(middleware);
}
function createCacheRuleMiddleware() {
	const middleware = (event, next) => {
		const cache = event[kCacheRule];
		return cache ? cache(event, next) : next();
	};
	return markUntraced(middleware);
}
function createRoutedMiddleware(findRoutedMiddleware) {
	const root = { children: /* @__PURE__ */ new Map() };
	const middleware = (event, next) => {
		const matched = findRoutedMiddleware(event.req.method, event.url.pathname);
		if (matched.length === 0) return next();
		let node = root;
		for (const entry of matched) {
			let child = node.children.get(entry);
			if (!child) {
				child = { children: /* @__PURE__ */ new Map() };
				node.children.set(entry, child);
			}
			node = child;
		}
		return (node.chain ??= composeMiddleware(matched.map((r) => r.data)))(event, next);
	};
	return markUntraced(middleware);
}
function createMethodNotAllowedMatcher(findRoute, methods) {
	return (method, pathname) => {
		let allow;
		for (const m of methods) if (m !== method && findRoute(m, pathname)) allow = allow ? `${allow}, ${m}` : m;
		if (!allow) return;
		return { data: { handler: () => new HTTPError({
			status: 405,
			statusText: "Method Not Allowed",
			message: `Method ${method} is not allowed for ${pathname} (allowed: ${allow})`,
			headers: { allow }
		}) } };
	};
}
var _matchRouteRules;
function matchRouteRules(method, pathname) {
	return (_matchRouteRules ??= memoizeRouteRulesMatcher(createMatcherFromFind(findRouteRules)))(method, pathname);
}
var kCacheRule = /* @__PURE__ */ Symbol("nitro.cacheRule");
var _routeRuleChains = /* @__PURE__ */ new WeakMap();
function resolveRouteRuleChains(method, pathname) {
	const { matchedRules, routeRuleMiddleware } = matchRouteRules(method, pathname);
	if (routeRuleMiddleware.length === 0) return {};
	let chains = _routeRuleChains.get(routeRuleMiddleware);
	if (!chains) {
		const hasCache = !!matchedRules.cache?.handler;
		const rules = hasCache ? routeRuleMiddleware.slice(0, -1) : routeRuleMiddleware;
		chains = {
			rules: rules.length > 0 ? composeMiddleware(rules) : void 0,
			cache: hasCache ? routeRuleMiddleware.at(-1) : void 0
		};
		_routeRuleChains.set(routeRuleMiddleware, chains);
	}
	return chains;
}
function markUntraced(middleware) {
	middleware.__traced__ = true;
	return middleware;
}
//#endregion
//#region node_modules/.pnpm/nitro@3.0.261103-rc/node_modules/nitro/dist/presets/vercel/runtime/vercel.web.mjs
var nitroApp = useNitroApp();
var vercel_web_default = { async fetch(req, context) {
	const isrURL = isrRouteRewrite(req.url, req.headers.get("x-now-route-matches"));
	if (isrURL) {
		const { routeRules } = getRouteRules("", isrURL[0]);
		if (routeRules?.isr) req = new Request(new URL(isrURL[0] + (isrURL[1] ? `?${isrURL[1]}` : ""), req.url).href, req);
	}
	req.runtime ??= { name: "vercel" };
	req.runtime.vercel = { context };
	let ip;
	Object.defineProperty(req, "ip", { get() {
		const h = req.headers.get("x-forwarded-for");
		return ip ??= h?.split(",").shift()?.trim();
	} });
	req.waitUntil = context?.waitUntil;
	return nitroApp.fetch(req);
} };
//#endregion
export { vercel_web_default as default };
