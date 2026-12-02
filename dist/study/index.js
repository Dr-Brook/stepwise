//#region node_modules/hono/dist/request/constants.js
var GET_MATCH_RESULT = Symbol();
//#endregion
//#region node_modules/hono/dist/utils/buffer.js
var bufferToFormData = (arrayBuffer, contentType) => {
	return new Response(arrayBuffer, { headers: { "Content-Type": contentType.replace(/^[^;]+/, (mediaType) => mediaType.toLowerCase()) } }).formData();
};
//#endregion
//#region node_modules/hono/dist/utils/body.js
var MAX_NESTED_OBJECTS = 1e4;
var isRawRequest = (request) => "headers" in request;
var parseBody = async (request, options = Object.create(null)) => {
	const { all = false, dot = false } = options;
	const mediaType = (isRawRequest(request) ? request.headers : request.raw.headers).get("Content-Type")?.split(";")[0].trim().toLowerCase();
	if (mediaType === "multipart/form-data" || mediaType === "application/x-www-form-urlencoded") return parseFormData(request, {
		all,
		dot
	});
	return {};
};
/**
* Parses form data from a request.
*
* @template T - The type of the parsed body data.
* @param {HonoRequest | Request} request - The request object containing form data.
* @param {ParseBodyOptions} options - Options for parsing the form data.
* @returns {Promise<T>} The parsed body data.
*/
async function parseFormData(request, options) {
	if (!isRawRequest(request) && request.bodyCache.formData) return convertFormDataToBodyData(await request.bodyCache.formData, options);
	const headers = isRawRequest(request) ? request.headers : request.raw.headers;
	const formDataPromise = bufferToFormData(await request.arrayBuffer(), headers.get("Content-Type") || "");
	if (!isRawRequest(request)) request.bodyCache.formData = formDataPromise;
	const formData = await formDataPromise;
	if (formData) return convertFormDataToBodyData(formData, options);
	return {};
}
/**
* Converts form data to body data based on the provided options.
*
* @template T - The type of the parsed body data.
* @param {FormData} formData - The form data to convert.
* @param {ParseBodyOptions} options - Options for parsing the form data.
* @returns {T} The converted body data.
*/
function convertFormDataToBodyData(formData, options) {
	const form = Object.create(null);
	const nestingState = { count: 0 };
	formData.forEach((value, key) => {
		if (!(options.all || key.endsWith("[]"))) form[key] = value;
		else handleParsingAllValues(form, key, value);
	});
	if (options.dot) Object.entries(form).forEach(([key, value]) => {
		if (key.includes(".")) {
			handleParsingNestedValues(form, key, value, nestingState);
			delete form[key];
		}
	});
	return form;
}
/**
* Handles parsing all values for a given key, supporting multiple values as arrays.
*
* @param {BodyData} form - The form data object.
* @param {string} key - The key to parse.
* @param {FormDataEntryValue} value - The value to assign.
*/
var handleParsingAllValues = (form, key, value) => {
	if (form[key] !== void 0) {
		if (Array.isArray(form[key])) form[key].push(value);
		else form[key] = [form[key], value];
	} else if (!key.endsWith("[]")) form[key] = value;
	else form[key] = [value];
};
/**
* Handles parsing nested values using dot notation keys.
*
* @param {BodyData} form - The form data object.
* @param {string} key - The dot notation key.
* @param {BodyDataValue} value - The value to assign.
*/
var handleParsingNestedValues = (form, key, value, state) => {
	if (/(?:^|\.)__proto__\./.test(key)) return;
	let nestedForm = form;
	const keys = key.split(".", 34);
	if (keys.length > 33) throwNestingLimitExceeded();
	keys.forEach((key, index) => {
		if (index === keys.length - 1) nestedForm[key] = value;
		else {
			if (!nestedForm[key] || typeof nestedForm[key] !== "object" || Array.isArray(nestedForm[key]) || nestedForm[key] instanceof File) {
				if (state.count++ >= MAX_NESTED_OBJECTS) throwNestingLimitExceeded();
				nestedForm[key] = Object.create(null);
			}
			nestedForm = nestedForm[key];
		}
	});
};
var throwNestingLimitExceeded = () => {
	throw new Error("Nesting limit exceeded");
};
//#endregion
//#region node_modules/hono/dist/utils/url.js
var splitPath = (path) => {
	const paths = path.split("/");
	if (paths[0] === "") paths.shift();
	return paths;
};
var splitRoutingPath = (routePath) => {
	const { groups, path } = extractGroupsFromPath(routePath);
	return replaceGroupMarks(splitPath(path), groups);
};
var extractGroupsFromPath = (path) => {
	const groups = [];
	path = path.replace(/\{[^}]+\}/g, (match, index) => {
		const mark = `@${index}`;
		groups.push([mark, match]);
		return mark;
	});
	return {
		groups,
		path
	};
};
var replaceGroupMarks = (paths, groups) => {
	for (let i = groups.length - 1; i >= 0; i--) {
		const [mark] = groups[i];
		for (let j = paths.length - 1; j >= 0; j--) if (paths[j].includes(mark)) {
			paths[j] = paths[j].replace(mark, groups[i][1]);
			break;
		}
	}
	return paths;
};
var patternCache = {};
var getPattern = (label, next) => {
	if (label === "*") return "*";
	const match = label.match(/^\:([^\{\}]+)(?:\{(.+)\})?$/);
	if (match) {
		const cacheKey = `${label}#${next}`;
		if (!patternCache[cacheKey]) {
			if (match[2]) patternCache[cacheKey] = next && next[0] !== ":" && next[0] !== "*" ? [
				cacheKey,
				match[1],
				new RegExp(`^${match[2]}(?=/${next})`)
			] : [
				label,
				match[1],
				new RegExp(`^${match[2]}$`)
			];
			else patternCache[cacheKey] = [
				label,
				match[1],
				true
			];
		}
		return patternCache[cacheKey];
	}
	return null;
};
var tryDecode = (str, decoder) => {
	try {
		return decoder(str);
	} catch {
		return str.replace(/(?:%[0-9A-Fa-f]{2})+/g, (match) => {
			try {
				return decoder(match);
			} catch {
				return match;
			}
		});
	}
};
/**
* Try to apply decodeURI() to given string.
* If it fails, skip invalid percent encoding or invalid UTF-8 sequences, and apply decodeURI() to the rest as much as possible.
* @param str The string to decode.
* @returns The decoded string that sometimes contains undecodable percent encoding.
* @example
* tryDecodeURI('Hello%20World') // 'Hello World'
* tryDecodeURI('Hello%20World/%A4%A2') // 'Hello World/%A4%A2'
*/
var tryDecodeURI = (str) => tryDecode(str, decodeURI);
var getPath = (request) => {
	const url = request.url;
	const start = url.indexOf("/", url.indexOf(":") + 4);
	let i = start;
	for (; i < url.length; i++) {
		const charCode = url.charCodeAt(i);
		if (charCode === 37) {
			const queryIndex = url.indexOf("?", i);
			const hashIndex = url.indexOf("#", i);
			const end = queryIndex === -1 ? hashIndex === -1 ? void 0 : hashIndex : hashIndex === -1 ? queryIndex : Math.min(queryIndex, hashIndex);
			const path = url.slice(start, end);
			return tryDecodeURI(path.includes("%25") ? path.replace(/%25/g, "%2525") : path);
		} else if (charCode === 63 || charCode === 35) break;
	}
	return url.slice(start, i);
};
var getPathNoStrict = (request) => {
	const result = getPath(request);
	return result.length > 1 && result.at(-1) === "/" ? result.slice(0, -1) : result;
};
/**
* Merge paths.
* @param {string[]} ...paths - The paths to merge.
* @returns {string} The merged path.
* @example
* mergePath('/api', '/users') // '/api/users'
* mergePath('/api/', '/users') // '/api/users'
* mergePath('/api', '/') // '/api'
* mergePath('/api/', '/') // '/api/'
*/
var mergePath = (base, sub, ...rest) => {
	if (rest.length) sub = mergePath(sub, ...rest);
	return `${base?.[0] === "/" ? "" : "/"}${base}${sub === "/" ? "" : `${base?.at(-1) === "/" ? "" : "/"}${sub?.[0] === "/" ? sub.slice(1) : sub}`}`;
};
var checkOptionalParameter = (path) => {
	if (path.charCodeAt(path.length - 1) !== 63 || !path.includes(":")) return null;
	const segments = path.split("/");
	const results = [];
	let basePath = "";
	segments.forEach((segment) => {
		if (segment !== "" && !/\:/.test(segment)) basePath += "/" + segment;
		else if (/\:/.test(segment)) {
			if (segment.charCodeAt(segment.length - 1) === 63) {
				if (results.length === 0 && basePath === "") results.push("/");
				else results.push(basePath);
				const optionalSegment = segment.slice(0, -1);
				basePath += "/" + optionalSegment;
				results.push(basePath);
			} else basePath += "/" + segment;
		}
	});
	return results.filter((v, i, a) => a.indexOf(v) === i);
};
var tryDecodeURIComponent = (str) => str.indexOf("%") !== -1 ? tryDecode(str, decodeURIComponent_) : str;
var _decodeURI = (value) => {
	if (value.indexOf("+") !== -1) value = value.replace(/\+/g, " ");
	return tryDecodeURIComponent(value);
};
var _getQueryParam = (url, key, multiple) => {
	const hashIndex = url.indexOf("#", 8);
	if (hashIndex !== -1) url = url.slice(0, hashIndex);
	let encoded;
	if (!multiple && key && key.indexOf("%") === -1 && key.indexOf("+") === -1) {
		let keyIndex = url.indexOf("?", 8);
		if (keyIndex === -1) return;
		if (!url.startsWith(key, keyIndex + 1)) keyIndex = url.indexOf(`&${key}`, keyIndex + 1);
		while (keyIndex !== -1) {
			const trailingKeyCode = url.charCodeAt(keyIndex + key.length + 1);
			if (trailingKeyCode === 61) {
				const valueIndex = keyIndex + key.length + 2;
				const endIndex = url.indexOf("&", valueIndex);
				return _decodeURI(url.slice(valueIndex, endIndex === -1 ? void 0 : endIndex));
			} else if (trailingKeyCode == 38 || isNaN(trailingKeyCode)) return "";
			keyIndex = url.indexOf(`&${key}`, keyIndex + 1);
		}
		encoded = /[%+]/.test(url);
		if (!encoded) return;
	}
	const results = Object.create(null);
	encoded ??= /[%+]/.test(url);
	let keyIndex = url.indexOf("?", 8);
	while (keyIndex !== -1) {
		const nextKeyIndex = url.indexOf("&", keyIndex + 1);
		let valueIndex = url.indexOf("=", keyIndex);
		if (valueIndex > nextKeyIndex && nextKeyIndex !== -1) valueIndex = -1;
		let name = url.slice(keyIndex + 1, valueIndex === -1 ? nextKeyIndex === -1 ? void 0 : nextKeyIndex : valueIndex);
		if (encoded) name = _decodeURI(name);
		keyIndex = nextKeyIndex;
		if (name === "") continue;
		let value;
		if (valueIndex === -1) value = "";
		else {
			value = url.slice(valueIndex + 1, nextKeyIndex === -1 ? void 0 : nextKeyIndex);
			if (encoded) value = _decodeURI(value);
		}
		if (multiple) {
			if (!(results[name] && Array.isArray(results[name]))) results[name] = [];
			results[name].push(value);
		} else results[name] ??= value;
	}
	return key ? results[key] : results;
};
var getQueryParam = _getQueryParam;
var getQueryParams = (url, key) => {
	return _getQueryParam(url, key, true);
};
var decodeURIComponent_ = decodeURIComponent;
//#endregion
//#region node_modules/hono/dist/request.js
var HonoRequest = class {
	/**
	* `.raw` can get the raw Request object.
	*
	* @see {@link https://hono.dev/docs/api/request#raw}
	*
	* @example
	* ```ts
	* // For Cloudflare Workers
	* app.post('/', async (c) => {
	*   const metadata = c.req.raw.cf?.hostMetadata?
	*   ...
	* })
	* ```
	*/
	raw;
	#validatedData;
	#matchResult;
	routeIndex = 0;
	/**
	* `.path` can get the pathname of the request.
	*
	* @see {@link https://hono.dev/docs/api/request#path}
	*
	* @example
	* ```ts
	* app.get('/about/me', (c) => {
	*   const pathname = c.req.path // `/about/me`
	* })
	* ```
	*/
	path;
	bodyCache = {};
	constructor(request, path = "/", matchResult = [[]]) {
		this.raw = request;
		this.path = path;
		this.#matchResult = matchResult;
	}
	param(key) {
		return key ? this.#getDecodedParam(key) : this.#getAllDecodedParams();
	}
	#getDecodedParam(key) {
		const paramKey = this.#matchResult[0][this.routeIndex]?.[1][key];
		const param = this.#getParamValue(paramKey);
		return param && tryDecodeURIComponent(param);
	}
	#getAllDecodedParams() {
		const decoded = {};
		const keys = Object.keys(this.#matchResult[0][this.routeIndex]?.[1] ?? {});
		for (const key of keys) {
			const value = this.#getParamValue(this.#matchResult[0][this.routeIndex][1][key]);
			if (value !== void 0) decoded[key] = tryDecodeURIComponent(value);
		}
		return decoded;
	}
	#getParamValue(paramKey) {
		return this.#matchResult[1] ? this.#matchResult[1][paramKey] : paramKey;
	}
	query(key) {
		return getQueryParam(this.url, key);
	}
	queries(key) {
		return getQueryParams(this.url, key);
	}
	header(name) {
		if (name) return this.raw.headers.get(name) ?? void 0;
		const headerData = Object.create(null);
		this.raw.headers.forEach((value, key) => {
			headerData[key] = value;
		});
		return headerData;
	}
	async parseBody(options) {
		return parseBody(this, options);
	}
	#cachedBody = (key) => {
		const { bodyCache, raw } = this;
		const cachedBody = bodyCache[key];
		if (cachedBody) return cachedBody;
		for (const anyCachedKey in bodyCache) return bodyCache[anyCachedKey].then((body) => {
			if (anyCachedKey === "json") body = JSON.stringify(body);
			const contentType = anyCachedKey === "formData" ? void 0 : raw.headers.get("content-type");
			return new Response(body, { headers: contentType ? { "Content-Type": contentType } : void 0 })[key]();
		});
		return bodyCache[key] = raw[key]();
	};
	/**
	* `.json()` can parse Request body of type `application/json`
	*
	* @see {@link https://hono.dev/docs/api/request#json}
	*
	* @example
	* ```ts
	* app.post('/entry', async (c) => {
	*   const body = await c.req.json()
	* })
	* ```
	*/
	json() {
		return this.#cachedBody("text").then((text) => JSON.parse(text));
	}
	/**
	* `.text()` can parse Request body of type `text/plain`
	*
	* @see {@link https://hono.dev/docs/api/request#text}
	*
	* @example
	* ```ts
	* app.post('/entry', async (c) => {
	*   const body = await c.req.text()
	* })
	* ```
	*/
	text() {
		return this.#cachedBody("text");
	}
	/**
	* `.arrayBuffer()` parse Request body as an `ArrayBuffer`
	*
	* @see {@link https://hono.dev/docs/api/request#arraybuffer}
	*
	* @example
	* ```ts
	* app.post('/entry', async (c) => {
	*   const body = await c.req.arrayBuffer()
	* })
	* ```
	*/
	arrayBuffer() {
		return this.#cachedBody("arrayBuffer");
	}
	/**
	* `.bytes()` parses the request body as a `Uint8Array`.
	*
	* @see {@link https://hono.dev/docs/api/request#bytes}
	*
	* @example
	* ```ts
	* app.post('/entry', async (c) => {
	*   const body = await c.req.bytes()
	* })
	* ```
	*/
	bytes() {
		return this.#cachedBody("arrayBuffer").then((buffer) => new Uint8Array(buffer));
	}
	/**
	* Parses the request body as a `Blob`.
	* @example
	* ```ts
	* app.post('/entry', async (c) => {
	*   const body = await c.req.blob();
	* });
	* ```
	* @see https://hono.dev/docs/api/request#blob
	*/
	blob() {
		return this.#cachedBody("blob");
	}
	/**
	* Parses the request body as `FormData`.
	* @example
	* ```ts
	* app.post('/entry', async (c) => {
	*   const body = await c.req.formData();
	* });
	* ```
	* @see https://hono.dev/docs/api/request#formdata
	*/
	formData() {
		return this.#cachedBody("formData");
	}
	/**
	* Adds validated data to the request.
	*
	* @param target - The target of the validation.
	* @param data - The validated data to add.
	*/
	addValidatedData(target, data) {
		(this.#validatedData ??= {})[target] = data;
	}
	valid(target) {
		return this.#validatedData?.[target];
	}
	/**
	* `.url` can get the request url strings.
	*
	* @see {@link https://hono.dev/docs/api/request#url}
	*
	* @example
	* ```ts
	* app.get('/about/me', (c) => {
	*   const url = c.req.url // `http://localhost:8787/about/me`
	*   ...
	* })
	* ```
	*/
	get url() {
		return this.raw.url;
	}
	/**
	* `.method` can get the method name of the request.
	*
	* @see {@link https://hono.dev/docs/api/request#method}
	*
	* @example
	* ```ts
	* app.get('/about/me', (c) => {
	*   const method = c.req.method // `GET`
	* })
	* ```
	*/
	get method() {
		return this.raw.method;
	}
	get [GET_MATCH_RESULT]() {
		return this.#matchResult;
	}
	/**
	* `.matchedRoutes` can return a matched route in the handler
	*
	* @deprecated
	*
	* Use matchedRoutes helper defined in "hono/route" instead.
	*
	* @see {@link https://hono.dev/docs/api/request#matchedroutes}
	*
	* @example
	* ```ts
	* app.use('*', async function logger(c, next) {
	*   await next()
	*   c.req.matchedRoutes.forEach(({ handler, method, path }, i) => {
	*     const name = handler.name || (handler.length < 2 ? '[handler]' : '[middleware]')
	*     console.log(
	*       method,
	*       ' ',
	*       path,
	*       ' '.repeat(Math.max(10 - path.length, 0)),
	*       name,
	*       i === c.req.routeIndex ? '<- respond from here' : ''
	*     )
	*   })
	* })
	* ```
	*/
	get matchedRoutes() {
		return this.#matchResult[0].map(([[, route]]) => route);
	}
	/**
	* `.routePath` can retrieve the path registered within the handler
	*
	* @deprecated
	*
	* Use routePath helper defined in "hono/route" instead.
	*
	* @see {@link https://hono.dev/docs/api/request#routepath}
	*
	* @example
	* ```ts
	* app.get('/posts/:id', (c) => {
	*   return c.json({ path: c.req.routePath })
	* })
	* ```
	*/
	get routePath() {
		return this.#matchResult[0].map(([[, route]]) => route)[this.routeIndex].path;
	}
};
//#endregion
//#region node_modules/hono/dist/utils/html.js
/**
* @module
* HTML utility.
*/
var HtmlEscapedCallbackPhase = {
	Stringify: 1,
	BeforeStream: 2,
	Stream: 3
};
var raw = (value, callbacks) => {
	const escapedString = new String(value);
	escapedString.isEscaped = true;
	escapedString.callbacks = callbacks;
	return escapedString;
};
var resolveCallback = async (str, phase, preserveCallbacks, context, buffer) => {
	if (typeof str === "object" && !(str instanceof String)) {
		if (!(str instanceof Promise)) str = str.toString();
		if (str instanceof Promise) str = await str;
	}
	const callbacks = str.callbacks;
	if (!callbacks?.length) return Promise.resolve(str);
	if (buffer) buffer[0] += str;
	else buffer = [str];
	const resStr = Promise.all(callbacks.map((c) => c({
		phase,
		buffer,
		context
	}))).then((res) => Promise.all(res.filter(Boolean).map((str) => resolveCallback(str, phase, false, context, buffer))).then(() => buffer[0]));
	if (preserveCallbacks) return raw(await resStr, callbacks);
	else return resStr;
};
//#endregion
//#region node_modules/hono/dist/context.js
var TEXT_PLAIN = "text/plain; charset=UTF-8";
var setDefaultContentType = (contentType, headers) => {
	return {
		"Content-Type": contentType,
		...headers
	};
};
var createResponseInstance = (body, init) => new Response(body, init);
var Context = class {
	#rawRequest;
	#req;
	/**
	* `.env` can get bindings (environment variables, secrets, KV namespaces, D1 database, R2 bucket etc.) in Cloudflare Workers.
	*
	* @see {@link https://hono.dev/docs/api/context#env}
	*
	* @example
	* ```ts
	* // Environment object for Cloudflare Workers
	* app.get('*', async c => {
	*   const counter = c.env.COUNTER
	* })
	* ```
	*/
	env = {};
	#var;
	finalized = false;
	/**
	* `.error` can get the error object from the middleware if the Handler throws an error.
	*
	* @see {@link https://hono.dev/docs/api/context#error}
	*
	* @example
	* ```ts
	* app.use('*', async (c, next) => {
	*   await next()
	*   if (c.error) {
	*     // do something...
	*   }
	* })
	* ```
	*/
	error;
	#status;
	#executionCtx;
	#res;
	#layout;
	#renderer;
	#notFoundHandler;
	#preparedHeaders;
	#matchResult;
	#path;
	/**
	* Creates an instance of the Context class.
	*
	* @param req - The Request object.
	* @param options - Optional configuration options for the context.
	*/
	constructor(req, options) {
		this.#rawRequest = req;
		if (options) {
			this.#executionCtx = options.executionCtx;
			this.env = options.env;
			this.#notFoundHandler = options.notFoundHandler;
			this.#path = options.path;
			this.#matchResult = options.matchResult;
		}
	}
	/**
	* `.req` is the instance of {@link HonoRequest}.
	*/
	get req() {
		this.#req ??= new HonoRequest(this.#rawRequest, this.#path, this.#matchResult);
		return this.#req;
	}
	/**
	* @see {@link https://hono.dev/docs/api/context#event}
	* The FetchEvent associated with the current request.
	*
	* @throws Will throw an error if the context does not have a FetchEvent.
	*/
	get event() {
		if (this.#executionCtx && "respondWith" in this.#executionCtx) return this.#executionCtx;
		else throw Error("This context has no FetchEvent");
	}
	/**
	* @see {@link https://hono.dev/docs/api/context#executionctx}
	* The ExecutionContext associated with the current request.
	*
	* @throws Will throw an error if the context does not have an ExecutionContext.
	*/
	get executionCtx() {
		if (this.#executionCtx) return this.#executionCtx;
		else throw Error("This context has no ExecutionContext");
	}
	/**
	* @see {@link https://hono.dev/docs/api/context#res}
	* The Response object for the current request.
	*/
	get res() {
		return this.#res ||= createResponseInstance(null, { headers: this.#preparedHeaders ??= new Headers() });
	}
	/**
	* Sets the Response object for the current request.
	*
	* @param _res - The Response object to set.
	*/
	set res(_res) {
		if (this.#res && _res) {
			_res = createResponseInstance(_res.body, _res);
			for (const [k, v] of this.#res.headers.entries()) {
				if (k === "content-type") continue;
				if (k === "set-cookie") {
					const cookies = this.#res.headers.getSetCookie();
					_res.headers.delete("set-cookie");
					for (const cookie of cookies) _res.headers.append("set-cookie", cookie);
				} else _res.headers.set(k, v);
			}
		}
		this.#res = _res;
		this.finalized = true;
	}
	/**
	* `.render()` can create a response within a layout.
	*
	* @see {@link https://hono.dev/docs/api/context#render-setrenderer}
	*
	* @example
	* ```ts
	* app.get('/', (c) => {
	*   return c.render('Hello!')
	* })
	* ```
	*/
	render = (...args) => {
		this.#renderer ??= (content) => this.html(content);
		return this.#renderer(...args);
	};
	/**
	* Sets the layout for the response.
	*
	* @param layout - The layout to set.
	* @returns The layout function.
	*/
	setLayout = (layout) => this.#layout = layout;
	/**
	* Gets the current layout for the response.
	*
	* @returns The current layout function.
	*/
	getLayout = () => this.#layout;
	/**
	* `.setRenderer()` can set the layout in the custom middleware.
	*
	* @see {@link https://hono.dev/docs/api/context#render-setrenderer}
	*
	* @example
	* ```tsx
	* app.use('*', async (c, next) => {
	*   c.setRenderer((content) => {
	*     return c.html(
	*       <html>
	*         <body>
	*           <p>{content}</p>
	*         </body>
	*       </html>
	*     )
	*   })
	*   await next()
	* })
	* ```
	*/
	setRenderer = (renderer) => {
		this.#renderer = renderer;
	};
	/**
	* `.header()` can set headers.
	*
	* @see {@link https://hono.dev/docs/api/context#header}
	*
	* @example
	* ```ts
	* app.get('/welcome', (c) => {
	*   // Set headers
	*   c.header('X-Message', 'Hello!')
	*   c.header('Content-Type', 'text/plain')
	*
	*   // Append multiple headers using the append option (e.g. Vary)
	*   c.header('Vary', 'Accept-Encoding', { append: true })
	*   c.header('Vary', 'User-Agent', { append: true })
	*
	*   return c.body('Thank you for coming')
	* })
	* ```
	*/
	header = (name, value, options) => {
		if (this.finalized) this.#res = createResponseInstance(this.#res.body, this.#res);
		const headers = this.#res ? this.#res.headers : this.#preparedHeaders ??= new Headers();
		if (value === void 0) headers.delete(name);
		else if (options?.append) headers.append(name, value);
		else headers.set(name, value);
	};
	status = (status) => {
		this.#status = status;
	};
	/**
	* `.set()` can set the value specified by the key.
	*
	* @see {@link https://hono.dev/docs/api/context#set-get}
	*
	* @example
	* ```ts
	* app.use('*', async (c, next) => {
	*   c.set('message', 'Hono is hot!!')
	*   await next()
	* })
	* ```
	*/
	set = (key, value) => {
		this.#var ??= /* @__PURE__ */ new Map();
		this.#var.set(key, value);
	};
	/**
	* `.get()` can use the value specified by the key.
	*
	* @see {@link https://hono.dev/docs/api/context#set-get}
	*
	* @example
	* ```ts
	* app.get('/', (c) => {
	*   const message = c.get('message')
	*   return c.text(`The message is "${message}"`)
	* })
	* ```
	*/
	get = (key) => {
		return this.#var ? this.#var.get(key) : void 0;
	};
	/**
	* `.var` can access the value of a variable.
	*
	* @see {@link https://hono.dev/docs/api/context#var}
	*
	* @example
	* ```ts
	* const result = c.var.client.oneMethod()
	* ```
	*/
	get var() {
		if (!this.#var) return {};
		return Object.fromEntries(this.#var);
	}
	#newResponse(data, arg, headers) {
		let responseHeaders = this.#res ? new Headers(this.#res.headers) : this.#preparedHeaders;
		if (typeof arg === "object" && arg.headers) {
			responseHeaders ??= new Headers();
			for (const [key, value] of new Headers(arg.headers)) if (key === "set-cookie") responseHeaders.append(key, value);
			else responseHeaders.set(key, value);
		}
		if (headers) {
			if (!responseHeaders) {
				let count = 0;
				for (const k in headers) if (++count > 1 || typeof headers[k] !== "string") {
					responseHeaders = new Headers();
					break;
				}
			}
			if (responseHeaders) for (const k in headers) {
				const v = headers[k];
				if (typeof v === "string") responseHeaders.set(k, v);
				else {
					responseHeaders.delete(k);
					for (const v2 of v) responseHeaders.append(k, v2);
				}
			}
		}
		return createResponseInstance(data, {
			status: typeof arg === "number" ? arg : arg?.status ?? this.#status,
			headers: responseHeaders ?? headers
		});
	}
	newResponse = (...args) => this.#newResponse(...args);
	/**
	* `.body()` can return the HTTP response.
	* You can set headers with `.header()` and set HTTP status code with `.status`.
	* This can also be set in `.text()`, `.json()` and so on.
	*
	* @see {@link https://hono.dev/docs/api/context#body}
	*
	* @example
	* ```ts
	* app.get('/welcome', (c) => {
	*   // Set headers
	*   c.header('X-Message', 'Hello!')
	*   c.header('Content-Type', 'text/plain')
	*   // Set HTTP status code
	*   c.status(201)
	*
	*   // Return the response body
	*   return c.body('Thank you for coming')
	* })
	* ```
	*/
	body = (data, arg, headers) => this.#newResponse(data, arg, headers);
	/**
	* `.text()` can render text as `Content-Type:text/plain`.
	*
	* @see {@link https://hono.dev/docs/api/context#text}
	*
	* @example
	* ```ts
	* app.get('/say', (c) => {
	*   return c.text('Hello!')
	* })
	* ```
	*/
	text = (text, arg, headers) => {
		return !this.#preparedHeaders && !this.#status && !arg && !headers && !this.finalized ? new Response(text) : this.#newResponse(text, arg, setDefaultContentType(TEXT_PLAIN, headers));
	};
	/**
	* `.json()` can render JSON as `Content-Type:application/json`.
	*
	* @see {@link https://hono.dev/docs/api/context#json}
	*
	* @example
	* ```ts
	* app.get('/api', (c) => {
	*   return c.json({ message: 'Hello!' })
	* })
	* ```
	*/
	json = (object, arg, headers) => {
		return this.#newResponse(JSON.stringify(object), arg, setDefaultContentType("application/json", headers));
	};
	html = (html, arg, headers) => {
		const res = (html) => this.#newResponse(html, arg, setDefaultContentType("text/html; charset=UTF-8", headers));
		return typeof html === "object" ? resolveCallback(html, HtmlEscapedCallbackPhase.Stringify, false, {}).then(res) : res(html);
	};
	/**
	* `.redirect()` can Redirect, default status code is 302.
	*
	* @see {@link https://hono.dev/docs/api/context#redirect}
	*
	* @example
	* ```ts
	* app.get('/redirect', (c) => {
	*   return c.redirect('/')
	* })
	* app.get('/redirect-permanently', (c) => {
	*   return c.redirect('/', 301)
	* })
	* ```
	*/
	redirect = (location, status) => {
		const locationString = String(location);
		this.header("Location", !/[^\x00-\xFF]/.test(locationString) ? locationString : encodeURI(locationString));
		return this.newResponse(null, status ?? 302);
	};
	/**
	* `.notFound()` can return the Not Found Response.
	*
	* @see {@link https://hono.dev/docs/api/context#notfound}
	*
	* @example
	* ```ts
	* app.get('/notfound', (c) => {
	*   return c.notFound()
	* })
	* ```
	*/
	notFound = () => {
		this.#notFoundHandler ??= () => createResponseInstance();
		return this.#notFoundHandler(this);
	};
};
//#endregion
//#region node_modules/hono/dist/compose.js
/**
* Compose middleware functions into a single function based on `koa-compose` package.
*
* @template E - The environment type.
*
* @param {[[Function, unknown], unknown][] | [[Function]][]} middleware - An array of middleware functions and their corresponding parameters.
* @param {ErrorHandler<E>} [onError] - An optional error handler function.
* @param {NotFoundHandler<E>} [onNotFound] - An optional not-found handler function.
*
* @returns {(context: Context, next?: Next) => Promise<Context>} - A composed middleware function.
*/
var compose = (middleware, onError, onNotFound) => {
	return (context, next) => {
		let index = -1;
		return dispatch(0);
		/**
		* Dispatch the middleware functions.
		*
		* @param {number} i - The current index in the middleware array.
		*
		* @returns {Promise<Context>} - A promise that resolves to the context.
		*/
		async function dispatch(i) {
			if (i <= index) throw new Error("next() called multiple times");
			index = i;
			let res;
			let isError = false;
			let handler;
			if (middleware[i]) {
				handler = middleware[i][0][0];
				context.req.routeIndex = i;
			} else handler = i === middleware.length && next || void 0;
			if (handler) try {
				res = await handler(context, () => dispatch(i + 1));
			} catch (err) {
				if (err instanceof Error && onError) {
					context.error = err;
					res = await onError(err, context);
					isError = true;
				} else throw err;
			}
			else if (context.finalized === false && onNotFound) res = await onNotFound(context);
			if (res && (context.finalized === false || isError)) context.res = res;
			return context;
		}
	};
};
//#endregion
//#region node_modules/hono/dist/router.js
/**
* Array of supported HTTP methods.
*/
var METHODS = [
	"get",
	"post",
	"put",
	"delete",
	"options",
	"patch",
	"query"
];
/**
* Error message indicating that a route cannot be added because the matcher is already built.
*/
var MESSAGE_MATCHER_IS_ALREADY_BUILT = "Can not add a route since the matcher is already built.";
/**
* Error class representing an unsupported path error.
*/
var UnsupportedPathError = class extends Error {};
//#endregion
//#region node_modules/hono/dist/utils/constants.js
/**
* Constant used to mark a composed handler.
*/
var COMPOSED_HANDLER = "__COMPOSED_HANDLER";
//#endregion
//#region node_modules/hono/dist/hono-base.js
/**
* @module
* This module is the base module for the Hono object.
*/
var notFoundHandler = (c) => {
	return c.text("404 Not Found", 404);
};
var errorHandler = (err, c) => {
	if ("getResponse" in err) {
		const res = err.getResponse();
		return c.newResponse(res.body, res);
	}
	console.error(err);
	return c.text("Internal Server Error", 500);
};
var Hono$1 = class Hono {
	get;
	post;
	put;
	delete;
	options;
	patch;
	query;
	all;
	on;
	use;
	router;
	getPath;
	_basePath = "/";
	#path = "/";
	routes = [];
	constructor(options = {}) {
		[...METHODS, "all"].forEach((method) => {
			this[method] = (args1, ...args) => {
				const methodName = method.toUpperCase();
				if (typeof args1 === "string") this.#path = args1;
				else this.#addRoute(methodName, this.#path, args1);
				args.forEach((handler) => {
					this.#addRoute(methodName, this.#path, handler);
				});
				return this;
			};
		});
		this.on = (method, path, ...handlers) => {
			for (const p of [path].flat()) {
				this.#path = p;
				for (const m of [method].flat()) {
					const methodName = m.toUpperCase();
					for (const handler of handlers) this.#addRoute(methodName, this.#path, handler);
				}
			}
			return this;
		};
		this.use = (arg1, ...handlers) => {
			if (typeof arg1 === "string") this.#path = arg1;
			else {
				this.#path = "*";
				handlers.unshift(arg1);
			}
			handlers.forEach((handler) => {
				this.#addRoute("ALL", this.#path, handler);
			});
			return this;
		};
		const { strict, ...optionsWithoutStrict } = options;
		Object.assign(this, optionsWithoutStrict);
		this.getPath = strict ?? true ? options.getPath ?? getPath : getPathNoStrict;
	}
	#clone() {
		const clone = new Hono({
			router: this.router,
			getPath: this.getPath
		});
		clone.errorHandler = this.errorHandler;
		clone.#notFoundHandler = this.#notFoundHandler;
		clone.routes = this.routes;
		return clone;
	}
	#notFoundHandler = notFoundHandler;
	errorHandler = errorHandler;
	/**
	* `.route()` allows grouping other Hono instance in routes.
	*
	* @see {@link https://hono.dev/docs/api/routing#grouping}
	*
	* @param {string} path - base Path
	* @param {Hono} app - other Hono instance
	* @returns {Hono} routed Hono instance
	*
	* @example
	* ```ts
	* const app = new Hono()
	* const app2 = new Hono()
	*
	* app2.get("/user", (c) => c.text("user"))
	* app.route("/api", app2) // GET /api/user
	* ```
	*/
	route(path, app) {
		const subApp = this.basePath(path);
		app.routes.map((r) => {
			let handler;
			if (app.errorHandler === errorHandler) handler = r.handler;
			else {
				handler = async (c, next) => (await compose([], app.errorHandler)(c, () => r.handler(c, next))).res;
				handler[COMPOSED_HANDLER] = r.handler;
			}
			subApp.#addRoute(r.method, r.path, handler, r.basePath);
		});
		return this;
	}
	/**
	* `.basePath()` allows base paths to be specified.
	*
	* @see {@link https://hono.dev/docs/api/routing#base-path}
	*
	* @param {string} path - base Path
	* @returns {Hono} changed Hono instance
	*
	* @example
	* ```ts
	* const api = new Hono().basePath('/api')
	* ```
	*/
	basePath(path) {
		const subApp = this.#clone();
		subApp._basePath = mergePath(this._basePath, path);
		return subApp;
	}
	/**
	* `.onError()` handles an error and returns a customized Response.
	*
	* @see {@link https://hono.dev/docs/api/hono#error-handling}
	*
	* @param {ErrorHandler} handler - request Handler for error
	* @returns {Hono} changed Hono instance
	*
	* @example
	* ```ts
	* app.onError((err, c) => {
	*   console.error(`${err}`)
	*   return c.text('Custom Error Message', 500)
	* })
	* ```
	*/
	onError = (handler) => {
		this.errorHandler = handler;
		return this;
	};
	/**
	* `.notFound()` allows you to customize a Not Found Response.
	*
	* @see {@link https://hono.dev/docs/api/hono#not-found}
	*
	* @param {NotFoundHandler} handler - request handler for not-found
	* @returns {Hono} changed Hono instance
	*
	* @example
	* ```ts
	* app.notFound((c) => {
	*   return c.text('Custom 404 Message', 404)
	* })
	* ```
	*/
	notFound = (handler) => {
		this.#notFoundHandler = handler;
		return this;
	};
	/**
	* `.mount()` allows you to mount applications built with other frameworks into your Hono application.
	*
	* @deprecated Use `mount()` from `hono/mount` instead. `.mount()` will be removed in v5.
	*
	* @see {@link https://hono.dev/docs/api/hono#mount}
	*
	* @param {string} path - base Path
	* @param {Function} applicationHandler - other Request Handler
	* @param {MountOptions} [options] - options of `.mount()`
	* @returns {Hono} mounted Hono instance
	*
	* @example
	* ```ts
	* import { Router as IttyRouter } from 'itty-router'
	* import { Hono } from 'hono'
	* // Create itty-router application
	* const ittyRouter = IttyRouter()
	* // GET /itty-router/hello
	* ittyRouter.get('/hello', () => new Response('Hello from itty-router'))
	*
	* const app = new Hono()
	* app.mount('/itty-router', ittyRouter.handle)
	* ```
	*
	* @example
	* ```ts
	* const app = new Hono()
	* // Send the request to another application without modification.
	* app.mount('/app', anotherApp, {
	*   replaceRequest: (req) => req,
	* })
	* ```
	*/
	mount(path, applicationHandler, options) {
		let replaceRequest;
		let optionHandler;
		if (options) {
			if (typeof options === "function") optionHandler = options;
			else {
				optionHandler = options.optionHandler;
				if (options.replaceRequest === false) replaceRequest = (request) => request;
				else replaceRequest = options.replaceRequest;
			}
		}
		const getOptions = optionHandler ? (c) => {
			const options = optionHandler(c);
			return Array.isArray(options) ? options : [options];
		} : (c) => {
			let executionContext = void 0;
			try {
				executionContext = c.executionCtx;
			} catch {}
			return [c.env, executionContext];
		};
		replaceRequest ||= (() => {
			const mergedPath = mergePath(this._basePath, path);
			const pathPrefixLength = mergedPath === "/" ? 0 : mergedPath.length;
			return (request) => {
				const url = new URL(request.url);
				url.pathname = this.getPath(request).slice(pathPrefixLength) || "/";
				return new Request(url, request);
			};
		})();
		const handler = async (c, next) => {
			const res = await applicationHandler(replaceRequest(c.req.raw), ...getOptions(c));
			if (res) return res;
			await next();
		};
		this.#addRoute("ALL", mergePath(path, "*"), handler);
		return this;
	}
	#addRoute(method, path, handler, baseRoutePath) {
		path = mergePath(this._basePath, path);
		const r = {
			basePath: baseRoutePath !== void 0 ? mergePath(this._basePath, baseRoutePath) : this._basePath,
			path,
			method,
			handler
		};
		this.router.add(method, path, [handler, r]);
		this.routes.push(r);
	}
	#handleError(err, c) {
		if (err instanceof Error) return this.errorHandler(err, c);
		throw err;
	}
	#dispatch(request, executionCtx, env, method) {
		if (method === "HEAD") return (async () => new Response(null, await this.#dispatch(request, executionCtx, env, "GET")))();
		const path = this.getPath(request, { env });
		const matchResult = this.router.match(method, path);
		const c = new Context(request, {
			path,
			matchResult,
			env,
			executionCtx,
			notFoundHandler: this.#notFoundHandler
		});
		if (matchResult[0].length === 1) {
			let res;
			try {
				res = matchResult[0][0][0][0](c, async () => {
					c.res = await this.#notFoundHandler(c);
				});
			} catch (err) {
				return this.#handleError(err, c);
			}
			return res instanceof Promise ? res.then((resolved) => resolved || (c.finalized ? c.res : this.#notFoundHandler(c))).catch((err) => this.#handleError(err, c)) : res ?? this.#notFoundHandler(c);
		}
		const composed = compose(matchResult[0], this.errorHandler, this.#notFoundHandler);
		return (async () => {
			try {
				const context = await composed(c);
				if (!context.finalized) throw new Error("Context is not finalized. Did you forget to return a Response object or `await next()`?");
				return context.res;
			} catch (err) {
				return this.#handleError(err, c);
			}
		})();
	}
	/**
	* `.fetch()` will be entry point of your app.
	*
	* @see {@link https://hono.dev/docs/api/hono#fetch}
	*
	* @param {Request} request - request Object of request
	* @param {Env} env - env Object
	* @param {ExecutionContext} executionCtx - context of execution
	* @returns {Response | Promise<Response>} response of request
	*
	*/
	fetch = (request, ...rest) => {
		return this.#dispatch(request, rest[1], rest[0], request.method);
	};
	/**
	* `.request()` is a useful method for testing.
	* You can pass a URL or pathname to send a GET request.
	* app will return a Response object.
	* ```ts
	* test('GET /hello is ok', async () => {
	*   const res = await app.request('/hello')
	*   expect(res.status).toBe(200)
	* })
	* ```
	* @see https://hono.dev/docs/api/hono#request
	*/
	request = (input, requestInit, Env, executionCtx) => {
		if (input instanceof Request) return this.fetch(requestInit ? new Request(input, requestInit) : input, Env, executionCtx);
		input = input.toString();
		return this.fetch(new Request(/^https?:\/\//.test(input) ? input : `http://localhost${mergePath("/", input)}`, requestInit), Env, executionCtx);
	};
	/**
	* `.fire()` automatically adds a global fetch event listener.
	* This can be useful for environments that adhere to the Service Worker API, such as non-ES module Cloudflare Workers.
	* @deprecated
	* Use `fire` from `hono/service-worker` instead.
	* ```ts
	* import { Hono } from 'hono'
	* import { fire } from 'hono/service-worker'
	*
	* const app = new Hono()
	* // ...
	* fire(app)
	* ```
	* @see https://hono.dev/docs/api/hono#fire
	* @see https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API
	* @see https://developers.cloudflare.com/workers/reference/migrate-to-module-workers/
	*/
	fire = () => {
		addEventListener("fetch", (event) => {
			event.respondWith(this.#dispatch(event.request, event, void 0, event.request.method));
		});
	};
};
//#endregion
//#region node_modules/hono/dist/router/utils.js
var createNullObject = () => Object.create(null);
//#endregion
//#region node_modules/hono/dist/router/reg-exp-router/matcher.js
var emptyParam = [];
function match(method, path) {
	const matchers = this.buildAllMatchers();
	const match = ((method, path) => {
		const matcher = matchers[method] || matchers["ALL"];
		const staticMatch = matcher[2][path];
		if (staticMatch) return staticMatch;
		const match = path.match(matcher[0]);
		if (!match) return [[], emptyParam];
		const index = match.indexOf("", 1);
		return [matcher[1][index], match];
	});
	this.match = match;
	return match(method, path);
}
//#endregion
//#region node_modules/hono/dist/router/reg-exp-router/node.js
var LABEL_REG_EXP_STR = "[^/]+";
var TAIL_WILDCARD_REG_EXP_STR = "(?:|/.*)";
var PATH_ERROR = Symbol();
var regExpMetaChars = /* @__PURE__ */ new Set(".\\+*[^]$()");
/**
* Sort order:
* 1. literal
* 2. special pattern (e.g. :label{[0-9]+})
* 3. common label pattern (e.g. :label)
* 4. wildcard
*/
function compareKey(a, b) {
	if (a.length === 1) return b.length === 1 ? a < b ? -1 : 1 : -1;
	if (b.length === 1) return 1;
	if (a === ".*" || a === "(?:|/.*)") return b === "(?:|/.*)" ? -1 : 1;
	else if (b === ".*" || b === "(?:|/.*)") return -1;
	if (a === "[^/]+") return 1;
	else if (b === "[^/]+") return -1;
	return a.length === b.length ? a < b ? -1 : 1 : b.length - a.length;
}
var Node$1 = class Node {
	#index;
	#varIndex;
	#children = createNullObject();
	insert(tokens, index, paramMap, context, isStatic) {
		let node = this;
		for (let i = 0, len = tokens.length; i < len; i++) {
			const token = tokens[i];
			const pattern = token.length === 1 ? token === "*" ? i === len - 1 ? [
				"",
				"",
				".*"
			] : [
				"",
				"",
				LABEL_REG_EXP_STR
			] : null : token === "/*" ? [
				"",
				"",
				TAIL_WILDCARD_REG_EXP_STR
			] : token.match(/^\:([^\{\}]+)(?:\{(.+)\})?$/);
			let nextNode;
			if (pattern) {
				const name = pattern[1];
				let regexpStr = pattern[2] || "[^/]+";
				if (name && pattern[2]) {
					if (regexpStr === ".*") throw PATH_ERROR;
					regexpStr = regexpStr.replace(/^\((?!\?:)(?=[^)]+\)$)/, "(?:");
					if (/\((?!\?:)/.test(regexpStr)) throw PATH_ERROR;
					if (regexpStr.length === 1 && regExpMetaChars.has(regexpStr)) throw PATH_ERROR;
				}
				nextNode = node.#children[regexpStr];
				if (!nextNode) {
					if (regexpStr !== ".*" && regexpStr !== "(?:|/.*)") {
						for (const k in node.#children) if ((regexpStr.length > 1 || k.length > 1) && k !== ".*" && k !== "(?:|/.*)") throw PATH_ERROR;
					}
					nextNode = node.#children[regexpStr] = new Node();
				}
				if (name !== "") {
					nextNode.#varIndex ??= context.varIndex++;
					paramMap.push([name, nextNode.#varIndex]);
				}
			} else {
				nextNode = node.#children[token];
				if (!nextNode) {
					for (const k in node.#children) if (k.length > 1 && k !== ".*" && k !== "(?:|/.*)") throw PATH_ERROR;
					nextNode = node.#children[token] = new Node();
				}
			}
			node = nextNode;
		}
		if (node.#index !== void 0) throw PATH_ERROR;
		node.#index = isStatic ? -1 : index;
	}
	buildRegExpStr() {
		const strList = Object.keys(this.#children).sort(compareKey).map((k) => {
			const c = this.#children[k];
			const childStr = c.buildRegExpStr();
			return childStr === "" ? "" : (typeof c.#varIndex === "number" ? `(${k})@${c.#varIndex}` : regExpMetaChars.has(k) ? `\\${k}` : k) + childStr;
		}).filter(Boolean);
		if (typeof this.#index === "number" && this.#index !== -1) strList.unshift(`#${this.#index}`);
		if (strList.length === 0) return "";
		if (strList.length === 1) return strList[0];
		return "(?:" + strList.join("|") + ")";
	}
};
//#endregion
//#region node_modules/hono/dist/router/reg-exp-router/trie.js
var Trie = class {
	#context = { varIndex: 0 };
	#root = new Node$1();
	#index = 0;
	paths = createNullObject();
	insert(path, isStatic) {
		if (isStatic) {
			this.#root.insert(path.split(""), 0, [], this.#context, true);
			return;
		}
		const paramAssoc = [];
		const groups = [];
		let markedPath = path;
		for (let i = 0;;) {
			let replaced = false;
			markedPath = markedPath.replace(/\{[^}]+\}/g, (m) => {
				const mark = `@\\${i}`;
				groups[i] = [mark, m];
				i++;
				replaced = true;
				return mark;
			});
			if (!replaced) break;
		}
		/**
		*  - pattern (:label, :label{0-9]+}, ...)
		*  - /* wildcard
		*  - character
		*/
		const tokens = markedPath.match(/(?::[^\/]+)|(?:\/\*$)|./g) || [];
		for (let i = groups.length - 1; i >= 0; i--) {
			const [mark] = groups[i];
			for (let j = tokens.length - 1; j >= 0; j--) if (tokens[j].indexOf(mark) !== -1) {
				tokens[j] = tokens[j].replace(mark, groups[i][1]);
				break;
			}
		}
		this.#root.insert(tokens, this.#index, paramAssoc, this.#context, false);
		this.paths[path] = [this.#index++, paramAssoc];
	}
	buildRegExp() {
		let regexp = this.#root.buildRegExpStr();
		if (regexp === "") return [
			/^$/,
			[],
			[]
		];
		let captureIndex = 0;
		const indexReplacementMap = [];
		const paramReplacementMap = [];
		regexp = regexp.replace(/#(\d+)|@(\d+)|\.\*\$/g, (_, handlerIndex, paramIndex) => {
			if (handlerIndex !== void 0) {
				indexReplacementMap[++captureIndex] = Number(handlerIndex);
				return "$()";
			}
			if (paramIndex !== void 0) {
				paramReplacementMap[Number(paramIndex)] = ++captureIndex;
				return "";
			}
			return "";
		});
		return [
			new RegExp(`^${regexp}`),
			indexReplacementMap,
			paramReplacementMap
		];
	}
};
//#endregion
//#region node_modules/hono/dist/router/reg-exp-router/router.js
var wildcardRegExpCache = createNullObject();
function buildWildcardRegExp(path) {
	return wildcardRegExpCache[path] ??= new RegExp(`^${path.replace(/\/:[^/{}]+(?:\{\[\^\/]\+})?(?=[/{]|$)|\/?\*$|([.\\+*[^\]$()?{}|])/g, (match, metaChar) => metaChar ? `\\${metaChar}` : match === "/*" ? TAIL_WILDCARD_REG_EXP_STR : match === "*" ? ".*" : `/:${LABEL_REG_EXP_STR}`)}$`);
}
function findMiddleware(middleware, path) {
	for (const k of Object.keys(middleware).sort((a, b) => b.length - a.length)) if (buildWildcardRegExp(k).test(path)) return [...middleware[k]];
}
var RegExpRouter = class {
	name = "RegExpRouter";
	#middleware;
	#routes;
	#tries;
	constructor() {
		this.#middleware = { ["ALL"]: createNullObject() };
		this.#routes = { ["ALL"]: createNullObject() };
		this.#tries = { ["ALL"]: new Trie() };
	}
	#insertPath(method, path) {
		try {
			this.#tries[method].insert(path, !/\*|\/:/.test(path));
		} catch (e) {
			throw e === PATH_ERROR ? new UnsupportedPathError(path) : e;
		}
	}
	add(method, path, handler) {
		const middleware = this.#middleware;
		const routes = this.#routes;
		if (!middleware) throw new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT);
		if (!middleware[method]) {
			this.#tries[method] = new Trie();
			for (const handlerMap of [middleware, routes]) {
				handlerMap[method] = createNullObject();
				for (const p in handlerMap["ALL"]) {
					handlerMap[method][p] = [...handlerMap["ALL"][p]];
					this.#insertPath(method, p);
				}
			}
		}
		if (path === "/*") path = "*";
		const methods = method === "ALL" ? Object.keys(middleware) : [method];
		if (/\*$/.test(path)) {
			const re = buildWildcardRegExp(path);
			for (const m of methods) if (!middleware[m][path]) {
				this.#insertPath(m, path);
				middleware[m][path] = findMiddleware(middleware[m], path) || findMiddleware(middleware["ALL"], path) || [];
			}
			for (const handlerMap of [middleware, routes]) for (const m of methods) for (const p in handlerMap[m]) re.test(p) && handlerMap[m][p].push([handler, path]);
			return;
		}
		const paths = checkOptionalParameter(path) || [path];
		for (const path of paths) for (const m of methods) {
			if (!routes[m][path]) {
				this.#insertPath(m, path);
				routes[m][path] = findMiddleware(middleware[m], path) || findMiddleware(middleware["ALL"], path) || [];
			}
			routes[m][path].push([handler, path]);
		}
	}
	match = match;
	buildAllMatchers() {
		const matchers = createNullObject();
		for (const method of Object.keys(this.#routes)) matchers[method] = this.#buildMatcher(method);
		this.#middleware = this.#routes = this.#tries = void 0;
		wildcardRegExpCache = createNullObject();
		return matchers;
	}
	#buildMatcher(method) {
		const middleware = this.#middleware[method];
		const routes = this.#routes[method];
		const trie = this.#tries[method];
		const staticMap = createNullObject();
		const handlerData = [];
		const [regexp, indexReplacementMap, paramReplacementMap] = trie.buildRegExp();
		for (const r of [middleware, routes]) for (const path in r) {
			const handlers = r[path];
			const pathData = trie.paths[path];
			if (!pathData) {
				staticMap[path] = [handlers.map(([h]) => [h, createNullObject()]), emptyParam];
				continue;
			}
			handlerData[pathData[0]] = handlers.map(([h, handlerPath]) => [h, trie.paths[handlerPath][1].reduceRight((map, [key], i) => {
				map[key] = paramReplacementMap[pathData[1][i][1]];
				return map;
			}, createNullObject())]);
		}
		return [
			regexp,
			indexReplacementMap.map((i) => handlerData[i]),
			staticMap
		];
	}
};
//#endregion
//#region node_modules/hono/dist/router/smart-router/router.js
var SmartRouter = class {
	name = "SmartRouter";
	#routers = [];
	#routes = [];
	constructor(init) {
		this.#routers = init.routers;
	}
	add(method, path, handler) {
		if (!this.#routes) throw new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT);
		this.#routes.push([
			method,
			path,
			handler
		]);
	}
	match(method, path) {
		if (!this.#routes) throw new Error("Fatal error");
		const routers = this.#routers;
		const routes = this.#routes;
		const len = routers.length;
		let i = 0;
		let res;
		for (; i < len; i++) {
			const router = routers[i];
			try {
				for (let i = 0, len = routes.length; i < len; i++) router.add(...routes[i]);
				res = router.match(method, path);
			} catch (e) {
				if (e instanceof UnsupportedPathError) continue;
				throw e;
			}
			this.match = router.match.bind(router);
			this.#routers = [router];
			this.#routes = void 0;
			break;
		}
		if (i === len) throw new Error("Fatal error");
		this.name = `SmartRouter + ${this.activeRouter.name}`;
		return res;
	}
	get activeRouter() {
		if (this.#routes || this.#routers.length !== 1) throw new Error("No active router has been determined yet.");
		return this.#routers[0];
	}
};
//#endregion
//#region node_modules/hono/dist/router/trie-router/node.js
var emptyParams = createNullObject();
var order = 0;
var Node = class Node {
	#methods = [];
	#children = createNullObject();
	#patterns = [];
	#pattern;
	#params = emptyParams;
	insert(method, path, handler) {
		let curNode = this;
		const parts = splitRoutingPath(path);
		const possibleKeys = /* @__PURE__ */ new Set();
		let i = 0;
		for (const p of parts) {
			const nextP = parts[++i];
			const pattern = getPattern(p, nextP) || (nextP === void 0 && p && p.indexOf("*") === p.length - 1 ? p : null);
			const isParam = Array.isArray(pattern);
			const key = isParam ? pattern[0] : pattern || p;
			const child = curNode.#children[key] ||= new Node();
			if (pattern && !child.#pattern) {
				child.#pattern = pattern;
				curNode.#patterns.push(child);
			}
			curNode = child;
			if (isParam) possibleKeys.add(pattern[1]);
		}
		curNode.#methods.push({ [method]: {
			handler,
			possibleKeys: [...possibleKeys],
			score: ++order
		} });
	}
	#pushHandlerSets(handlerSets, node, method, nodeParams, params) {
		for (let i = 0, len = node.#methods.length; i < len; i++) {
			const m = node.#methods[i];
			const handlerSet = m[method] || m["ALL"];
			if (handlerSet) {
				handlerSet.params = createNullObject();
				handlerSets.push(handlerSet);
				for (let i = 0, len = handlerSet.possibleKeys.length; i < len; i++) {
					const key = handlerSet.possibleKeys[i];
					handlerSet.params[key] = params?.[key] && !i ? params[key] : nodeParams[key] ?? params?.[key];
				}
			}
		}
	}
	search(method, path) {
		const handlerSets = [];
		this.#params = emptyParams;
		let curNodes = [this];
		const parts = splitPath(path);
		const curNodesQueue = [];
		const len = parts.length;
		let partOffsets = null;
		for (let i = 0; i < len; i++) {
			const part = parts[i];
			const isLast = i === len - 1;
			const tempNodes = [];
			for (let j = 0, len2 = curNodes.length; j < len2; j++) {
				const node = curNodes[j];
				const nextNode = node.#children[part];
				if (nextNode) {
					nextNode.#params = node.#params;
					if (isLast) {
						if (nextNode.#children["*"]) this.#pushHandlerSets(handlerSets, nextNode.#children["*"], method, node.#params);
						this.#pushHandlerSets(handlerSets, nextNode, method, node.#params);
					} else tempNodes.push(nextNode);
				}
				for (const child of node.#patterns) {
					const pattern = child.#pattern;
					const params = node.#params === emptyParams ? {} : { ...node.#params };
					if (typeof pattern === "string") {
						if (pattern === "*" || part.startsWith(pattern.slice(0, -1))) {
							this.#pushHandlerSets(handlerSets, child, method, node.#params);
							if (pattern === "*") {
								child.#params = params;
								tempNodes.push(child);
							}
						}
						continue;
					}
					const [, name, matcher] = pattern;
					if (!part && matcher === true) continue;
					if (matcher !== true) {
						if (!partOffsets) {
							partOffsets = [];
							let offset = path[0] === "/" ? 1 : 0;
							for (let p = 0; p < len; p++) {
								partOffsets[p] = offset;
								offset += parts[p].length + 1;
							}
						}
						const restPathString = path.slice(partOffsets[i]);
						const m = matcher.exec(restPathString);
						if (m) {
							params[name] = m[0];
							this.#pushHandlerSets(handlerSets, child, method, node.#params, params);
							if (m[0].length === restPathString.length && child.#children["*"]) this.#pushHandlerSets(handlerSets, child.#children["*"], method, node.#params, params);
							for (const _ in child.#children) {
								child.#params = params;
								const componentCount = m[0].match(/\//g)?.length ?? 0;
								(curNodesQueue[componentCount] ||= []).push(child);
								break;
							}
							continue;
						}
					}
					if (matcher === true || matcher.test(part)) {
						params[name] = part;
						if (isLast) {
							this.#pushHandlerSets(handlerSets, child, method, params, node.#params);
							if (child.#children["*"]) this.#pushHandlerSets(handlerSets, child.#children["*"], method, params, node.#params);
						} else {
							child.#params = params;
							tempNodes.push(child);
						}
					}
				}
			}
			const shifted = curNodesQueue.shift();
			curNodes = shifted ? tempNodes.concat(shifted) : tempNodes;
		}
		if (handlerSets[1]) handlerSets.sort((a, b) => {
			return a.score - b.score;
		});
		return [handlerSets.map(({ handler, params }) => [handler, params])];
	}
};
//#endregion
//#region node_modules/hono/dist/router/trie-router/router.js
var TrieRouter = class {
	name = "TrieRouter";
	#node = new Node();
	add(method, path, handler) {
		for (const result of checkOptionalParameter(path) || [path]) this.#node.insert(method, result, handler);
	}
	match(method, path) {
		return this.#node.search(method, path);
	}
};
//#endregion
//#region node_modules/hono/dist/hono.js
/**
* The Hono class extends the functionality of the HonoBase class.
* It sets up routing and allows for custom options to be passed.
*
* @template E - The environment type.
* @template S - The schema type.
* @template BasePath - The base path type.
*/
var Hono = class extends Hono$1 {
	/**
	* Creates an instance of the Hono class.
	*
	* @param options - Optional configuration options for the Hono instance.
	*/
	constructor(options = {}) {
		super(options);
		this.router = options.router ?? new SmartRouter({ routers: [new RegExpRouter(), new TrieRouter()] });
	}
};
//#endregion
//#region node_modules/jose/dist/webapi/lib/buffer_utils.js
var encoder = new TextEncoder();
var decoder = new TextDecoder();
var strictDecoder = new TextDecoder("utf-8", { fatal: !0 });
function concat(...buffers) {
	const size = buffers.reduce((acc, { length }) => acc + length, 0), buf = new Uint8Array(size);
	let i = 0;
	for (const buffer of buffers) buf.set(buffer, i), i += buffer.length;
	return buf;
}
var NON_ASCII = /[^\x00-\x7f]/;
function encode(string) {
	if (typeof string == "string" && string.length >= 128) {
		if (NON_ASCII.test(string)) throw new TypeError("non-ASCII string encountered in encode()");
		return encoder.encode(string);
	}
	const bytes = new Uint8Array(string.length);
	for (let i = 0; i < string.length; i++) {
		const code = string.charCodeAt(i);
		if (code > 127) throw new TypeError("non-ASCII string encountered in encode()");
		bytes[i] = code;
	}
	return bytes;
}
function decodeBase64(encoded, url = !1) {
	if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded, { alphabet: url ? "base64url" : "base64" });
	if (url) {
		if (encoded.includes("+") || encoded.includes("/")) throw new TypeError("Invalid base64url");
		encoded = encoded.replace(/-/g, "+").replace(/_/g, "/");
	}
	const binary = atob(encoded), bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes;
}
//#endregion
//#region node_modules/jose/dist/webapi/util/errors.js
var JOSEError = class extends Error {
	static code = "ERR_JOSE_GENERIC";
	code = "ERR_JOSE_GENERIC";
	constructor(message, options) {
		super(message, options), this.name = this.constructor.name, Error.captureStackTrace?.(this, this.constructor);
	}
};
var JWTClaimValidationFailed = class extends JOSEError {
	static code = "ERR_JWT_CLAIM_VALIDATION_FAILED";
	code = "ERR_JWT_CLAIM_VALIDATION_FAILED";
	claim;
	reason;
	payload;
	constructor(message, payload, claim = "unspecified", reason = "unspecified") {
		super(message, { cause: {
			claim,
			reason,
			payload
		} }), this.claim = claim, this.reason = reason, this.payload = payload;
	}
};
var JWTExpired = class extends JOSEError {
	static code = "ERR_JWT_EXPIRED";
	code = "ERR_JWT_EXPIRED";
	claim;
	reason;
	payload;
	constructor(message, payload, claim = "unspecified", reason = "unspecified") {
		super(message, { cause: {
			claim,
			reason,
			payload
		} }), this.claim = claim, this.reason = reason, this.payload = payload;
	}
};
var JOSEAlgNotAllowed = class extends JOSEError {
	static code = "ERR_JOSE_ALG_NOT_ALLOWED";
	code = "ERR_JOSE_ALG_NOT_ALLOWED";
};
var JOSENotSupported = class extends JOSEError {
	static code = "ERR_JOSE_NOT_SUPPORTED";
	code = "ERR_JOSE_NOT_SUPPORTED";
};
var JWSInvalid = class extends JOSEError {
	static code = "ERR_JWS_INVALID";
	code = "ERR_JWS_INVALID";
};
var JWTInvalid = class extends JOSEError {
	static code = "ERR_JWT_INVALID";
	code = "ERR_JWT_INVALID";
};
var JWKSInvalid = class extends JOSEError {
	static code = "ERR_JWKS_INVALID";
	code = "ERR_JWKS_INVALID";
};
var JWKSNoMatchingKey = class extends JOSEError {
	static code = "ERR_JWKS_NO_MATCHING_KEY";
	code = "ERR_JWKS_NO_MATCHING_KEY";
	constructor(message = "no applicable key found in the JSON Web Key Set", options) {
		super(message, options);
	}
};
var JWKSMultipleMatchingKeys = class extends JOSEError {
	[Symbol.asyncIterator] = async function* () {};
	static code = "ERR_JWKS_MULTIPLE_MATCHING_KEYS";
	code = "ERR_JWKS_MULTIPLE_MATCHING_KEYS";
	constructor(message = "multiple matching keys found in the JSON Web Key Set", options) {
		super(message, options);
	}
};
var JWKSTimeout = class extends JOSEError {
	static code = "ERR_JWKS_TIMEOUT";
	code = "ERR_JWKS_TIMEOUT";
	constructor(message = "request timed out", options) {
		super(message, options);
	}
};
var JWSSignatureVerificationFailed = class extends JOSEError {
	static code = "ERR_JWS_SIGNATURE_VERIFICATION_FAILED";
	code = "ERR_JWS_SIGNATURE_VERIFICATION_FAILED";
	constructor(message = "signature verification failed", options) {
		super(message, options);
	}
};
//#endregion
//#region node_modules/jose/dist/webapi/util/base64url.js
var invalid = "The input to be decoded is not correctly encoded.";
function decode(input) {
	try {
		return decodeBase64(typeof input == "string" ? input : decoder.decode(input), !0);
	} catch (cause) {
		throw new TypeError(invalid, { cause });
	}
}
//#endregion
//#region node_modules/jose/dist/webapi/lib/validate.js
function isObject(input) {
	if (typeof input != "object" || input === null || Object.prototype.toString.call(input) !== "[object Object]") return !1;
	const prototype = Object.getPrototypeOf(input);
	return prototype === null || Object.getPrototypeOf(prototype) === null;
}
function isJwkSet(input) {
	return isObject(input) && Array.isArray(input.keys) && Array.from(input.keys).every(isObject);
}
function isDisjoint(...headers) {
	const parameters = /* @__PURE__ */ new Set();
	for (const header of headers) if (header) for (const parameter of Object.keys(header)) {
		if (parameters.has(parameter)) return !1;
		parameters.add(parameter);
	}
	return !0;
}
function decodeBase64url(value, label, ErrorClass) {
	try {
		return decode(value);
	} catch (cause) {
		throw new ErrorClass(`Failed to base64url decode the ${label}`, { cause });
	}
}
function encodeAsciiMember(value, label, ErrorClass) {
	try {
		return encode(value);
	} catch (cause) {
		throw new ErrorClass(`The ${label} is not a valid base64url string`, { cause });
	}
}
function parseJoseHeader(encodedProtectedHeader, ErrorClass, message) {
	let parsed;
	try {
		parsed = JSON.parse(strictDecoder.decode(decode(encodedProtectedHeader)));
	} catch (cause) {
		throw new ErrorClass(message, { cause });
	}
	if (!isObject(parsed)) throw new ErrorClass(message);
	return parsed;
}
var JWS_RECOGNIZED = {
	__proto__: null,
	b64: !0
};
function validateAlgorithms(option, algorithms) {
	if (algorithms !== void 0 && (!Array.isArray(algorithms) || algorithms.some((s) => typeof s != "string"))) throw new TypeError(`"${option}" option must be an array of strings`);
	return algorithms === void 0 ? void 0 : new Set(algorithms);
}
function validateCrit(Err, recognizedDefault, recognizedOption, protectedHeader, joseHeader) {
	if (joseHeader.crit !== void 0 && protectedHeader?.crit === void 0) throw new Err("\"crit\" (Critical) Header Parameter MUST be integrity protected");
	if (!protectedHeader || protectedHeader.crit === void 0) return [];
	if (!Array.isArray(protectedHeader.crit) || protectedHeader.crit.length === 0 || protectedHeader.crit.some((input) => typeof input != "string" || input.length === 0)) throw new Err("\"crit\" (Critical) Header Parameter MUST be an array of non-empty strings when present");
	const recognized = recognizedOption === void 0 ? recognizedDefault : {
		__proto__: null,
		...recognizedOption,
		...recognizedDefault
	};
	for (const parameter of protectedHeader.crit) {
		if (!(parameter in recognized)) throw new JOSENotSupported(`Extension Header Parameter "${parameter}" is not recognized`);
		if (!Object.hasOwn(joseHeader, parameter) || joseHeader[parameter] === void 0) throw new Err(`Extension Header Parameter "${parameter}" is missing`);
		if (recognized[parameter] && (!Object.hasOwn(protectedHeader, parameter) || protectedHeader[parameter] === void 0)) throw new Err(`Extension Header Parameter "${parameter}" MUST be integrity protected`);
	}
	return protectedHeader.crit;
}
function validateB64(protectedHeader, extensions) {
	if (extensions.includes("b64")) {
		const b64 = protectedHeader.b64;
		if (typeof b64 != "boolean") throw new JWSInvalid("The \"b64\" (base64url-encode payload) Header Parameter must be a boolean");
		return b64;
	}
	return !0;
}
//#endregion
//#region node_modules/jose/dist/webapi/lib/key.js
var tag = (key) => key[Symbol.toStringTag];
var jwkMatchesOp = (entry, key, usage) => {
	const { alg } = entry;
	if (key.use !== void 0) {
		const expected = usage === "sign" || usage === "verify" ? "sig" : "enc";
		if (key.use !== expected) throw new TypeError(`Invalid key for this operation, its "use" must be "${expected}" when present`);
	}
	if (key.alg !== void 0 && key.alg !== alg) throw new TypeError(`Invalid key for this operation, its "alg" must be "${alg}" when present`);
	if (Array.isArray(key.key_ops)) {
		const expectedKeyOp = usage === "encrypt" || usage === "decrypt" ? entry.ops?.[usage === "encrypt" ? 0 : 1] : usage;
		if (expectedKeyOp && !key.key_ops.includes(expectedKeyOp)) throw new TypeError(`Invalid key for this operation, its "key_ops" must include "${expectedKeyOp}" when present`);
	}
};
async function prepareKey(entry, key, usage) {
	const { alg, secret } = entry, requiresPrivateKey = usage === "decrypt" || usage === "sign";
	if (secret && key instanceof Uint8Array) return key;
	let normalized, keyObject;
	if (isObject(key)) {
		if (normalized = normalizeJwk(key), typeof normalized.kty != "string") throw invalidKeyType(alg, key, secret);
		if (!(secret ? normalized.kty === "oct" && typeof normalized.k == "string" : normalized.kty !== "oct" && (requiresPrivateKey ? normalized.kty === "AKP" && typeof normalized.priv == "string" || typeof normalized.d == "string" : normalized.d === void 0 && normalized.priv === void 0))) throw new TypeError(secret ? "JSON Web Key for symmetric algorithms must have JWK \"kty\" (Key Type) equal to \"oct\" and the JWK \"k\" (Key Value) present" : `JSON Web Key for this operation must be a ${requiresPrivateKey ? "private" : "public"} JWK`);
		if (jwkMatchesOp(entry, normalized, usage), normalized.kty === "oct") return decode(normalized.k);
		if (!Object.isFrozen(key)) {
			const { key_ops } = key;
			Array.isArray(key_ops) && Object.freeze(key_ops), Object.freeze(key);
		}
	} else {
		if (!isKeyLike(key)) throw invalidKeyType(alg, key, secret);
		const expectedType = secret ? "secret" : requiresPrivateKey ? "private" : "public";
		if (key.type !== expectedType && (secret || [
			"secret",
			"public",
			"private"
		].includes(key.type))) throw new TypeError(`${tag(key)} instances must be of type "${expectedType}" for the ${alg} algorithm`);
		if (isCryptoKey(key)) return key;
		if (keyObject = key, keyObject.type === "secret") return keyObject.export();
	}
	cache ||= /* @__PURE__ */ new WeakMap();
	const cacheKey = key;
	let cached = cache.get(cacheKey);
	if (cached?.[alg]) return cached[alg];
	if (cached || cache.set(cacheKey, cached = {}), keyObject && typeof keyObject.toCryptoKey == "function") {
		const isPublic = keyObject.type === "public", crv = nist[keyObject.asymmetricKeyDetails?.namedCurve], params = entry.resolve?.({
			crv,
			asymmetricKeyType: keyObject.asymmetricKeyType
		}) ?? entry.subtle;
		return cached[alg] = keyObject.toCryptoKey(params, isPublic, entry.usages[isPublic ? 0 : 1]);
	}
	return normalized ??= keyObject.export({ format: "jwk" }), normalized.alg = alg, cached[alg] = await jwkToKey(entry, normalized);
}
var cache;
var nist = {
	__proto__: null,
	prime256v1: "P-256",
	secp384r1: "P-384",
	secp521r1: "P-521"
};
var isCryptoKey = (key) => {
	if (key?.[Symbol.toStringTag] === "CryptoKey") return !0;
	try {
		return key instanceof CryptoKey;
	} catch {
		return !1;
	}
};
var isKeyObject = (key) => key?.[Symbol.toStringTag] === "KeyObject";
var isKeyLike = (key) => isCryptoKey(key) || isKeyObject(key);
function message(msg, actual, ...types) {
	if (types.length > 2) {
		const last = types.pop();
		msg += `one of type ${types.join(", ")}, or ${last}.`;
	} else types.length === 2 ? msg += `one of type ${types[0]} or ${types[1]}.` : msg += `of type ${types[0]}.`;
	return actual == null ? msg += ` Received ${actual}` : typeof actual == "function" && actual.name ? msg += ` Received function ${actual.name}` : typeof actual == "object" && actual != null && actual.constructor?.name && (msg += ` Received an instance of ${actual.constructor.name}`), msg;
}
function invalidKeyType(alg, actual, secret) {
	const types = [
		"CryptoKey",
		"KeyObject",
		"JSON Web Key"
	];
	return secret && types.push("Uint8Array"), new TypeError(message(`Key for the ${alg} algorithm must be `, actual, ...types));
}
var unusable = (name, prop = "algorithm.name") => /* @__PURE__ */ new TypeError(`CryptoKey does not support this operation, its ${prop} must be ${name}`);
function checkUsage(key, usage) {
	if (usage && !key.usages.includes(usage)) throw new TypeError(`CryptoKey does not support this operation, its usages must include ${usage}.`);
}
function checkModulusLength(alg, key) {
	const { modulusLength } = key.algorithm;
	if (typeof modulusLength != "number" || modulusLength < 2048) throw new TypeError(`${alg} requires key modulusLength to be 2048 bits or larger`);
}
function checkCryptoKey(key, expected, usage) {
	const algorithm = key.algorithm;
	if (algorithm.name !== expected.name) throw unusable(expected.name);
	if (expected.hash && algorithm.hash?.name !== expected.hash) throw unusable(expected.hash, "algorithm.hash");
	if (expected.namedCurve && algorithm.namedCurve !== expected.namedCurve) throw unusable(expected.namedCurve, "algorithm.namedCurve");
	if (expected.length !== void 0 && algorithm.length !== expected.length) throw unusable(expected.length, "algorithm.length");
	checkUsage(key, usage);
}
function snapshotJwk(jwk) {
	return {
		__proto__: null,
		...jwk
	};
}
function normalizeJwk(jwk) {
	const normalized = snapshotJwk(jwk);
	if (normalized.ext !== void 0 && typeof normalized.ext != "boolean") throw new TypeError("\"ext\" (Extractable) Parameter must be a boolean");
	if (normalized.key_ops !== void 0) {
		const value = normalized.key_ops, keyOps = Array.isArray(value) ? [...value] : void 0;
		if (!keyOps || keyOps.some((operation) => typeof operation != "string") || new Set(keyOps).size !== keyOps.length) throw new TypeError("\"key_ops\" (Key Operations) Parameter must be an array of unique strings");
		normalized.key_ops = keyOps;
	}
	return normalized;
}
async function jwkToKey(entry, jwk, extractable) {
	if (!entry.kty.includes(jwk.kty)) throw new JOSENotSupported("Invalid or unsupported JWK \"alg\" (Algorithm) Parameter value");
	const algorithm = entry.resolve?.({
		kty: jwk.kty,
		crv: jwk.crv
	}) ?? entry.subtle, isPrivate = !!(jwk.d || jwk.priv), keyData = {
		...jwk,
		ext: extractable ?? jwk.ext
	};
	return keyData.kty !== "AKP" && delete keyData.alg, delete keyData.use, crypto.subtle.importKey("jwk", keyData, algorithm, keyData.ext ?? !isPrivate, jwk.key_ops ?? entry.usages[isPrivate ? 1 : 0]);
}
async function rawKey(key, expected, usage, extractable = !1) {
	return key instanceof Uint8Array && (key = await crypto.subtle.importKey("raw", key, expected, extractable, [usage])), checkCryptoKey(key, expected, usage), key;
}
//#endregion
//#region node_modules/jose/dist/webapi/lib/key_descriptor.js
function table(entries) {
	const out = { __proto__: null };
	for (const alg in entries) out[alg] = {
		...entries[alg],
		alg
	};
	return out;
}
//#endregion
//#region node_modules/jose/dist/webapi/lib/jws_algorithms.js
var sig = [["verify"], ["sign"]];
function hmac(bits) {
	const subtle = {
		name: "HMAC",
		hash: `SHA-${bits}`
	};
	return {
		kty: ["oct"],
		secret: !0,
		subtle,
		signing: subtle,
		usages: sig
	};
}
function rsa(bits, saltLength) {
	const subtle = {
		name: saltLength ? "RSA-PSS" : "RSASSA-PKCS1-v1_5",
		hash: `SHA-${bits}`
	};
	return {
		kty: ["RSA"],
		subtle,
		signing: saltLength ? {
			...subtle,
			saltLength
		} : subtle,
		usages: sig,
		minRsaBits: 2048
	};
}
function ecdsa(crv, bits) {
	return {
		kty: ["EC"],
		crv,
		subtle: {
			name: "ECDSA",
			namedCurve: crv
		},
		signing: {
			name: "ECDSA",
			hash: `SHA-${bits}`
		},
		usages: sig
	};
}
function eddsa() {
	const subtle = { name: "Ed25519" };
	return {
		kty: ["OKP"],
		crv: "Ed25519",
		subtle,
		signing: subtle,
		usages: sig
	};
}
function mldsa(parameterSet) {
	const subtle = { name: `ML-DSA-${parameterSet}` };
	return {
		kty: ["AKP"],
		subtle,
		signing: subtle,
		usages: sig
	};
}
var JWS = table({
	HS256: hmac(256),
	HS384: hmac(384),
	HS512: hmac(512),
	RS256: rsa(256),
	RS384: rsa(384),
	RS512: rsa(512),
	PS256: rsa(256, 32),
	PS384: rsa(384, 48),
	PS512: rsa(512, 64),
	ES256: ecdsa("P-256", 256),
	ES384: ecdsa("P-384", 384),
	ES512: ecdsa("P-521", 512),
	EdDSA: eddsa(),
	Ed25519: eddsa(),
	"ML-DSA-44": mldsa(44),
	"ML-DSA-65": mldsa(65),
	"ML-DSA-87": mldsa(87)
});
function jwsAlgorithm(alg) {
	const entry = typeof alg == "string" ? JWS[alg] : void 0;
	if (!entry) throw new JOSENotSupported(`alg ${alg} is not supported either by JOSE or your javascript runtime`);
	return entry;
}
//#endregion
//#region node_modules/jose/dist/webapi/lib/jws_verify.js
function prepareVerify(options) {
	return [options && validateAlgorithms("algorithms", options.algorithms), options?.crit];
}
function parseProtectedHeader(encodedProtectedHeader) {
	return encodedProtectedHeader === void 0 ? {} : parseJoseHeader(encodedProtectedHeader, JWSInvalid, "JWS Protected Header is invalid");
}
function encodeCompactUnencodedPayload(payload) {
	try {
		return encode(payload);
	} catch (cause) {
		throw new JWSInvalid("JWS Compact Serialization payload must use only ASCII characters", { cause });
	}
}
async function verifySignature(jws, shared, key, encodeUnencodedPayload, parsedProtected) {
	const { protected: encodedProtectedHeader, header, payload: inputPayload } = jws, protectedHeader = parsedProtected ?? parseProtectedHeader(encodedProtectedHeader);
	if (!isDisjoint(protectedHeader, header)) throw new JWSInvalid("JWS Protected and JWS Unprotected Header Parameter names must be disjoint");
	const joseHeader = {
		...protectedHeader,
		...header
	}, b64 = validateB64(protectedHeader, validateCrit(JWSInvalid, JWS_RECOGNIZED, shared[1], protectedHeader, joseHeader)), { alg } = joseHeader;
	if (typeof alg != "string" || !alg) throw new JWSInvalid("JWS \"alg\" (Algorithm) Header Parameter missing or invalid");
	if (shared[0] && !shared[0].has(alg)) throw new JOSEAlgNotAllowed("\"alg\" (Algorithm) Header Parameter value not allowed");
	if (b64) {
		if (typeof inputPayload != "string") throw new JWSInvalid("JWS Payload must be a string");
	} else if (typeof inputPayload != "string" && !(inputPayload instanceof Uint8Array)) throw new JWSInvalid("JWS Payload must be a string or an Uint8Array instance");
	const signingPayload = b64 || typeof inputPayload != "string" ? inputPayload : encodeUnencodedPayload(inputPayload);
	let resolvedKey = !1;
	typeof key == "function" && (key = await key(protectedHeader, jws), resolvedKey = !0);
	const entry = jwsAlgorithm(alg), signingInput = concat(encodedProtectedHeader !== void 0 ? encode(encodedProtectedHeader) : /* @__PURE__ */ new Uint8Array(), encode("."), typeof signingPayload == "string" ? shared[2] ??= encodeAsciiMember(signingPayload, "payload", JWSInvalid) : signingPayload), signature = decodeBase64url(jws.signature, "signature", JWSInvalid), verificationKey = await prepareKey(entry, key, "verify"), cryptoKey = await rawKey(verificationKey, entry.subtle, "verify");
	entry.minRsaBits && checkModulusLength(entry.alg, cryptoKey);
	let verified = !1;
	try {
		verified = await crypto.subtle.verify(entry.signing, cryptoKey, signature, signingInput);
	} catch (cause) {
		throw new JWSSignatureVerificationFailed(void 0, { cause });
	}
	if (!verified) throw new JWSSignatureVerificationFailed();
	const result = { payload: typeof signingPayload == "string" ? decodeBase64url(signingPayload, "payload", JWSInvalid) : signingPayload };
	return encodedProtectedHeader !== void 0 && (result.protectedHeader = protectedHeader), header !== void 0 && (result.unprotectedHeader = header), resolvedKey ? [{
		...result,
		key: verificationKey
	}, b64] : [result, b64];
}
async function verifyCompact(jws, shared, key) {
	if (jws instanceof Uint8Array && (jws = decoder.decode(jws)), typeof jws != "string") throw new JWSInvalid("Compact JWS must be a string or Uint8Array");
	const { 0: protectedHeader, 1: payload, 2: signature, length } = jws.split(".");
	if (length !== 3) throw new JWSInvalid("Invalid Compact JWS");
	return verifySignature({
		payload,
		protected: protectedHeader,
		signature
	}, shared, key, encodeCompactUnencodedPayload);
}
//#endregion
//#region node_modules/jose/dist/webapi/lib/jwt_claims_set.js
var epoch = (date) => Math.floor(date.getTime() / 1e3);
var multipliers = {
	s: 1,
	m: 60,
	h: 3600,
	d: 86400,
	w: 604800,
	y: 31557600
};
var REGEX = /^(\+|\-)? ?(\d+|\d+\.\d+) ?(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)(?: (ago|from now))?$/i;
var checkFailed = "check_failed";
function invalidDuration() {
	throw new TypeError("Invalid time period format");
}
function secs(str) {
	typeof str != "string" && invalidDuration();
	const matched = REGEX.exec(str);
	(!matched || matched[4] && matched[1]) && invalidDuration();
	const value = parseFloat(matched[2]), durationSeconds = Math.round(value * multipliers[matched[3][0].toLowerCase()]);
	return Number.isFinite(durationSeconds) || invalidDuration(), matched[1] === "-" || matched[4] === "ago" ? -durationSeconds : durationSeconds;
}
function validateInput(label, input) {
	if (!Number.isFinite(input)) throw new TypeError(`Invalid ${label} input`);
	return input;
}
var normalizeTyp = (value) => {
	const normalized = value.toLowerCase();
	return value.includes("/") ? normalized : `application/${normalized}`;
};
var checkAudiencePresence = (audPayload, audOption) => typeof audPayload == "string" ? audOption.includes(audPayload) : Array.isArray(audPayload) ? audOption.some((aud) => audPayload.includes(aud)) : !1;
function validateNumericDate(claimsSet, claim, required = !1) {
	const value = claimsSet[claim];
	if (!(value === void 0 && !required)) {
		if (typeof value != "number") throw new JWTClaimValidationFailed(`"${claim}" claim must be a number`, claimsSet, claim, "invalid");
		return value;
	}
}
function unexpectedClaim(claimsSet, claim) {
	throw new JWTClaimValidationFailed(`unexpected "${claim}" claim value`, claimsSet, claim, checkFailed);
}
function validateClaimsSet(protectedHeader, claimsSetBytes, options = {}) {
	let claimsSet;
	try {
		claimsSet = JSON.parse(strictDecoder.decode(claimsSetBytes));
	} catch (cause) {
		throw new JWTInvalid("JWT Claims Set must be a top-level JSON object", { cause });
	}
	if (!isObject(claimsSet)) throw new JWTInvalid("JWT Claims Set must be a top-level JSON object");
	const { typ } = options;
	if (typ !== void 0 && (typeof protectedHeader.typ != "string" || normalizeTyp(protectedHeader.typ) !== normalizeTyp(typ))) throw new JWTClaimValidationFailed("unexpected \"typ\" JWT header value", claimsSet, "typ", checkFailed);
	const { requiredClaims = [], issuer, subject, audience, maxTokenAge } = options, presenceCheck = [...requiredClaims];
	maxTokenAge !== void 0 && presenceCheck.push("iat"), audience !== void 0 && presenceCheck.push("aud"), subject !== void 0 && presenceCheck.push("sub"), issuer !== void 0 && presenceCheck.push("iss");
	for (const claim of new Set(presenceCheck.reverse())) if (!Object.hasOwn(claimsSet, claim)) throw new JWTClaimValidationFailed(`missing required "${claim}" claim`, claimsSet, claim, "missing");
	issuer !== void 0 && !(Array.isArray(issuer) ? issuer : [issuer]).includes(claimsSet.iss) && unexpectedClaim(claimsSet, "iss"), subject !== void 0 && claimsSet.sub !== subject && unexpectedClaim(claimsSet, "sub"), audience !== void 0 && !checkAudiencePresence(claimsSet.aud, typeof audience == "string" ? [audience] : audience) && unexpectedClaim(claimsSet, "aud");
	const { clockTolerance } = options;
	let tolerance = 0;
	if (typeof clockTolerance == "string") tolerance = secs(clockTolerance);
	else if (clockTolerance !== void 0) {
		if (typeof clockTolerance != "number") throw new TypeError("Invalid clockTolerance option type");
		tolerance = clockTolerance;
	}
	validateInput("clockTolerance option", tolerance);
	const { currentDate } = options, now = validateInput("currentDate option", epoch(currentDate === void 0 ? /* @__PURE__ */ new Date() : currentDate)), iat = validateNumericDate(claimsSet, "iat", maxTokenAge !== void 0), nbf = validateNumericDate(claimsSet, "nbf");
	if (nbf !== void 0 && nbf > now + tolerance) throw new JWTClaimValidationFailed("\"nbf\" claim timestamp check failed", claimsSet, "nbf", checkFailed);
	const exp = validateNumericDate(claimsSet, "exp");
	if (exp !== void 0 && exp <= now - tolerance) throw new JWTExpired("\"exp\" claim timestamp check failed", claimsSet, "exp", checkFailed);
	if (maxTokenAge !== void 0) {
		const age = now - iat, max = validateInput("maxTokenAge option", typeof maxTokenAge == "number" ? maxTokenAge : secs(maxTokenAge));
		if (age - tolerance > max) throw new JWTExpired("\"iat\" claim timestamp check failed (too far in the past)", claimsSet, "iat", checkFailed);
		if (age < -tolerance) throw new JWTClaimValidationFailed("\"iat\" claim timestamp check failed (it should be in the past)", claimsSet, "iat", checkFailed);
	}
	return claimsSet;
}
//#endregion
//#region node_modules/jose/dist/webapi/jwt/verify.js
async function jwtVerify(jwt, key, options) {
	const [verified, b64] = await verifyCompact(jwt, prepareVerify(options), key);
	if (!b64) throw new JWTInvalid("JWTs MUST NOT use unencoded payload");
	const payload = validateClaimsSet(verified.protectedHeader, verified.payload, options);
	return {
		...verified,
		payload
	};
}
//#endregion
//#region node_modules/jose/dist/webapi/jwks/local.js
function isUsableJWK(jwk, entry, alg, kid) {
	const { kty, key_ops: keyOps, ext, kid: jwkKid, alg: jwkAlg, use, crv } = jwk;
	return (ext === void 0 || typeof ext == "boolean") && (keyOps === void 0 || Array.isArray(keyOps) && keyOps.every((operation, index) => typeof operation == "string" && keyOps.indexOf(operation) === index) && keyOps.includes("verify")) && entry.kty.includes(kty) && (kid === void 0 || typeof kid == "string" && kid === jwkKid) && (jwkAlg === void 0 ? kty !== "AKP" : alg === jwkAlg) && (use === void 0 || use === "sig") && (!entry.crv || crv === entry.crv);
}
async function importWithAlgCache(cache, jwk, entry) {
	const cached = cache.get(jwk) || cache.set(jwk, {}).get(jwk), { alg } = entry;
	if (cached[alg] === void 0) {
		const pending = jwkToKey(entry, jwk, !0).then((key) => {
			if (key.type !== "public") throw new JWKSInvalid("JSON Web Key Set members must be public keys");
			return cached[alg] = key, key;
		}).catch((error) => {
			throw cached[alg] === pending && delete cached[alg], error;
		});
		cached[alg] = pending;
	}
	return cached[alg];
}
function createLocalJWKSet(jwks) {
	let snapshot;
	try {
		snapshot = structuredClone(jwks);
	} catch (cause) {
		throw new JWKSInvalid("JSON Web Key Set malformed", { cause });
	}
	if (!isJwkSet(snapshot)) throw new JWKSInvalid("JSON Web Key Set malformed");
	const metadata = snapshot.keys.map((jwk) => {
		const normalized = snapshotJwk(jwk);
		return Array.isArray(normalized.key_ops) && (normalized.key_ops = [...normalized.key_ops]), normalized;
	}), cached = /* @__PURE__ */ new WeakMap();
	return Object.defineProperty(async (protectedHeader, token) => {
		const { alg, kid } = {
			...protectedHeader,
			...token?.header
		}, entry = typeof alg == "string" ? JWS[alg] : void 0;
		if (!entry || entry.secret) throw new JOSENotSupported("Unsupported \"alg\" value for a JSON Web Key Set");
		const candidates = snapshot.keys.filter((_, index) => isUsableJWK(metadata[index], entry, alg, kid)), { 0: jwk, length } = candidates;
		if (!length) throw new JWKSNoMatchingKey();
		if (length !== 1) {
			const error = new JWKSMultipleMatchingKeys();
			throw error[Symbol.asyncIterator] = async function* () {
				for (const jwk2 of candidates) try {
					yield await importWithAlgCache(cached, jwk2, entry);
				} catch {}
			}, error;
		}
		return importWithAlgCache(cached, jwk, entry);
	}, "jwks", { value: () => structuredClone(snapshot) });
}
//#endregion
//#region node_modules/jose/dist/webapi/jwks/remote.js
function isCloudflareWorkers() {
	return typeof WebSocketPair < "u" || typeof navigator < "u" && navigator.userAgent === "Cloudflare-Workers" || typeof EdgeRuntime < "u" && EdgeRuntime === "vercel";
}
var USER_AGENT;
(typeof navigator > "u" || !navigator.userAgent?.startsWith?.("Mozilla/5.0 ")) && (USER_AGENT = "jose/v6.2.13");
var customFetch = /* @__PURE__ */ Symbol();
async function fetchJwks(url, headers, signal, fetchImpl = fetch) {
	const response = await fetchImpl(url, {
		method: "GET",
		signal,
		redirect: "manual",
		headers
	}).catch((err) => {
		throw err.name === "TimeoutError" ? new JWKSTimeout(void 0, { cause: err }) : err;
	});
	if (response.status !== 200) throw new JOSEError("Expected 200 OK from the JSON Web Key Set HTTP response");
	try {
		return await response.json();
	} catch (cause) {
		throw new JOSEError("Failed to parse the JSON Web Key Set HTTP response as JSON", { cause });
	}
}
var jwksCache = /* @__PURE__ */ Symbol();
function isFreshFor(timestamp, duration) {
	return Number.isFinite(timestamp) && Date.now() < timestamp + duration;
}
function validateDuration(value, fallback, option) {
	if (Number.isNaN(value)) throw new TypeError(`"${option}" option must not be NaN`);
	return typeof value == "number" ? value : fallback;
}
function createRemoteJWKSet(url, options) {
	if (!(url instanceof URL)) throw new TypeError("url must be an instance of URL");
	const href = new URL(url.href).href, opts = options ?? {}, timeoutOption = opts.timeoutDuration;
	if (typeof timeoutOption == "number" && (!Number.isInteger(timeoutOption) || timeoutOption < 0)) throw new TypeError("\"timeoutDuration\" option must be a non-negative integer");
	const timeoutDuration = typeof timeoutOption == "number" ? timeoutOption : 5e3, cooldownDuration = validateDuration(opts.cooldownDuration, 3e4, "cooldownDuration"), cacheMaxAge = validateDuration(opts.cacheMaxAge, 6e5, "cacheMaxAge"), headers = new Headers(opts.headers);
	USER_AGENT && !headers.has("User-Agent") && headers.set("User-Agent", USER_AGENT), headers.has("accept") || headers.set("accept", "application/json, application/jwk-set+json");
	const fetchImpl = opts[customFetch], cache = opts[jwksCache];
	let jwksTimestamp, pendingFetch, reloadSequence = 0, appliedSequence = 0, local;
	if (cache && typeof cache == "object") {
		const { uat, jwks } = cache;
		isFreshFor(uat, cacheMaxAge) && isJwkSet(jwks) && (jwksTimestamp = uat, local = createLocalJWKSet(jwks));
	}
	const reload = async () => {
		if (pendingFetch && isCloudflareWorkers() && (pendingFetch = void 0), !pendingFetch) {
			const sequence = ++reloadSequence, current = pendingFetch = fetchJwks(href, headers, AbortSignal.timeout(timeoutDuration), fetchImpl).then((json) => {
				const next = createLocalJWKSet(json);
				if (sequence <= appliedSequence) return;
				local = next;
				const updatedAt = Date.now();
				cache && (cache.uat = updatedAt, cache.jwks = json), jwksTimestamp = updatedAt, appliedSequence = sequence;
			}).finally(() => {
				pendingFetch === current && (pendingFetch = void 0);
			});
		}
		await pendingFetch;
	};
	return Object.defineProperties(async (protectedHeader, token) => {
		(!local || !isFreshFor(jwksTimestamp, cacheMaxAge)) && await reload();
		try {
			return await local(protectedHeader, token);
		} catch (err) {
			if (err instanceof JWKSNoMatchingKey && !isFreshFor(jwksTimestamp, cooldownDuration)) return await reload(), local(protectedHeader, token);
			throw err;
		}
	}, {
		coolingDown: {
			get: () => isFreshFor(jwksTimestamp, cooldownDuration),
			enumerable: !0
		},
		fresh: {
			get: () => isFreshFor(jwksTimestamp, cacheMaxAge),
			enumerable: !0
		},
		reload: {
			value: reload,
			enumerable: !0
		},
		reloading: {
			get: () => !!pendingFetch,
			enumerable: !0
		},
		jwks: {
			value: () => local?.jwks(),
			enumerable: !0
		}
	});
}
var AUTH_ROUTE_PREFIX = "/auth/freebuff";
var TRANSACTION_TTL = 600;
var SESSION_COOKIE_TTL = 2592e3;
var REFRESH_SKEW_SECONDS = 30;
var MAX_COOKIE_LENGTH = 4e3;
var FETCH_TIMEOUT_MS = 8e3;
var LOOPBACK$1 = /* @__PURE__ */ new Set([
	"localhost",
	"127.0.0.1",
	"[::1]"
]);
var ALL_SCOPES = [
	"openid",
	"email",
	"profile"
];
var PROMPTS = /* @__PURE__ */ new Set([
	"login",
	"consent",
	"select_account"
]);
var NO_STORE = {
	"Cache-Control": "private, no-store",
	"Referrer-Policy": "no-referrer",
	"X-Content-Type-Options": "nosniff"
};
function checkedUrl(value, allowLoopback, what) {
	let url;
	try {
		url = new URL(value);
	} catch {
		throw new Error(`${what} must be an absolute URL.`);
	}
	const loopbackHttp = allowLoopback && LOOPBACK$1.has(url.hostname) && url.protocol === "http:";
	if (url.protocol !== "https:" && !loopbackHttp || url.username || url.password || url.search || url.hash) throw new Error(`${what} must be an https URL without credentials, query or fragment (http is allowed only for localhost with allowInsecureLocalhost).`);
	return url;
}
function base64url(bytes) {
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function randomToken() {
	return base64url(crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(32)));
}
async function pkceChallenge(verifier) {
	const bytes = new TextEncoder().encode(verifier);
	const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
	return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", buffer)));
}
/**
* Same-origin check for state-changing browser requests. A page served with
* `Referrer-Policy: no-referrer` posts `Origin: null` even to itself;
* `Sec-Fetch-Site` is browser-set and cannot be forged by page script.
*/
function isSameOriginRequest(request, origin) {
	const header = request.headers.get("origin");
	if (header && header !== "null") return header === origin;
	return request.headers.get("sec-fetch-site") === "same-origin";
}
function timingSafeEqual(left, right) {
	if (left.length !== right.length) return false;
	let diff = 0;
	for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
	return diff === 0;
}
/** Ambiguous (duplicated) cookies read as absent: fail closed. */
function readCookie(header, name) {
	const values = (header ?? "").split(";").map((part) => part.trim()).filter((part) => part.startsWith(`${name}=`));
	if (values.length !== 1) return null;
	const value = values[0].slice(name.length + 1);
	return value && value.length <= MAX_COOKIE_LENGTH ? value : null;
}
/** A same-origin path, never another origin or one of the auth routes. */
function safeReturnTo(value) {
	if (!value || value.length > 2048 || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(value)) return "/";
	const base = "https://return-to.invalid";
	let url;
	try {
		url = new URL(value, base);
	} catch {
		return "/";
	}
	if (url.origin !== base || url.pathname === "/auth/freebuff" || url.pathname.startsWith(`/auth/freebuff/`)) return "/";
	return `${url.pathname}${url.search}${url.hash}`;
}
function userFrom(claims, scopes) {
	if (typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 255) return null;
	const user = { sub: claims.sub };
	if (scopes.includes("email")) {
		if (typeof claims.email === "string" && claims.email.length <= 320) user.email = claims.email;
		if (typeof claims.email_verified === "boolean") user.email_verified = claims.email_verified;
	}
	if (scopes.includes("profile")) {
		if (typeof claims.name === "string" && claims.name.length <= 200) user.name = claims.name;
		if (typeof claims.picture === "string" && claims.picture.startsWith("https://") && claims.picture.length <= 1024) user.picture = claims.picture;
	}
	return user;
}
function json(body, status = 200, cookies = []) {
	const headers = new Headers({
		...NO_STORE,
		"Content-Type": "application/json; charset=utf-8"
	});
	for (const cookie of cookies) headers.append("Set-Cookie", cookie);
	return new Response(JSON.stringify(body), {
		status,
		headers
	});
}
function redirect(location, cookies = []) {
	const headers = new Headers({
		...NO_STORE,
		Location: location
	});
	for (const cookie of cookies) headers.append("Set-Cookie", cookie);
	return new Response(null, {
		status: 303,
		headers
	});
}
function problem(status, message, cookies = []) {
	const headers = new Headers({
		...NO_STORE,
		"Content-Type": "text/plain; charset=utf-8"
	});
	for (const cookie of cookies) headers.append("Set-Cookie", cookie);
	return new Response(message, {
		status,
		headers
	});
}
async function readJson(response) {
	const text = await response.text();
	if (text.length > 65536) throw new Error("Freebuff response too large");
	const value = JSON.parse(text);
	if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Unexpected Freebuff response");
	return value;
}
function createFreebuffAuth(options) {
	const allowLoopback = options.allowInsecureLocalhost === true;
	const issuer = (options.issuer ?? "https://freebuff.com/oidc").replace(/\/$/, "");
	const issuerUrl = checkedUrl(issuer, allowLoopback, "issuer");
	const base = checkedUrl(options.baseUrl, allowLoopback, "baseUrl");
	if (base.pathname !== "/") throw new Error("baseUrl must be an origin, without a path.");
	const origin = base.origin;
	const clientId = options.clientId;
	if (!/^[A-Za-z0-9_-]{1,200}$/.test(clientId ?? "")) throw new Error("clientId is missing or malformed; use the ID from Freebuff provisioning.");
	const scopes = ALL_SCOPES.filter((scope) => scope === "openid" || (options.scopes ?? ALL_SCOPES).includes(scope));
	const now = options.now ?? Date.now;
	const fetcher = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
	const secure = base.protocol === "https:";
	const cookiePrefix = secure ? "__Host-" : "";
	const sessionCookie = `${cookiePrefix}freebuff_session`;
	const transactionCookie = (state) => `${cookiePrefix}freebuff_txn-${state.slice(0, 16)}`;
	const callbackUrl = `${origin}${AUTH_ROUTE_PREFIX}/callback`;
	const setCookie = (name, value, maxAge) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
	const clearCookie = (name) => setCookie(name, "", 0);
	const sessionCookieFor = (session) => {
		const value = `v1~${session.accessToken}~${session.refreshToken}`;
		if (value.length > MAX_COOKIE_LENGTH) throw new Error("Freebuff session is too large for a cookie");
		return setCookie(sessionCookie, value, SESSION_COOKIE_TTL);
	};
	async function freebuffFetch(input, init = {}) {
		const response = await fetcher(input, {
			...init,
			redirect: "manual",
			credentials: "omit",
			signal: init.signal ?? AbortSignal.timeout(FETCH_TIMEOUT_MS)
		});
		if (response.status >= 300 && response.status < 400) {
			await response.body?.cancel();
			throw new Error("Freebuff endpoint returned a redirect");
		}
		return response;
	}
	let discovery;
	function endpoints() {
		discovery ??= (async () => {
			const response = await freebuffFetch(`${issuer}/.well-known/openid-configuration`, { headers: { accept: "application/json" } });
			if (!response.ok) throw new Error(`Freebuff discovery failed: ${response.status}`);
			const document = await readJson(response);
			if (document.issuer !== issuer) throw new Error("Freebuff discovery named a different issuer");
			const endpoint = (name, required = true) => {
				const value = document[name];
				if (typeof value !== "string") {
					if (required) throw new Error(`Freebuff discovery is missing ${name}`);
					return null;
				}
				const url = checkedUrl(value, allowLoopback, name);
				if (url.origin !== issuerUrl.origin) throw new Error(`Freebuff ${name} left the issuer origin`);
				return url.href;
			};
			return {
				authorization: endpoint("authorization_endpoint"),
				token: endpoint("token_endpoint"),
				revocation: endpoint("revocation_endpoint", false),
				keys: createRemoteJWKSet(new URL(endpoint("jwks_uri")), {
					[customFetch]: (url, init) => freebuffFetch(url, init),
					timeoutDuration: FETCH_TIMEOUT_MS
				})
			};
		})().catch((error) => {
			discovery = void 0;
			throw error;
		});
		return discovery;
	}
	function readSession(request) {
		const value = readCookie(request.headers.get("cookie"), sessionCookie);
		const match = value ? /^v1~([A-Za-z0-9._-]+)~(fbrt_[A-Za-z0-9_-]+)$/.exec(value) : null;
		return match ? {
			accessToken: match[1],
			refreshToken: match[2]
		} : null;
	}
	async function verifyAccessToken(token) {
		try {
			const { payload } = await jwtVerify(token, (await endpoints()).keys, {
				issuer,
				audience: clientId,
				algorithms: ["RS256"],
				typ: "at+jwt",
				requiredClaims: [
					"sub",
					"exp",
					"iat",
					"client_id"
				],
				clockTolerance: 5,
				currentDate: new Date(now())
			});
			if (payload.client_id !== clientId) return null;
			const user = userFrom(payload, scopes);
			if (!user) return null;
			if (payload.exp <= Math.floor(now() / 1e3) + REFRESH_SKEW_SECONDS) return "expired";
			return {
				user,
				expiresAt: payload.exp
			};
		} catch (error) {
			return error instanceof JWTExpired ? "expired" : null;
		}
	}
	/** New tokens, `invalid` (the session is over), or `unavailable` (try again later). */
	async function refresh(refreshToken) {
		let response;
		try {
			response = await freebuffFetch((await endpoints()).token, {
				method: "POST",
				headers: {
					"content-type": "application/x-www-form-urlencoded",
					accept: "application/json"
				},
				body: new URLSearchParams({
					grant_type: "refresh_token",
					client_id: clientId,
					refresh_token: refreshToken
				})
			});
		} catch {
			return "unavailable";
		}
		const body = await readJson(response).catch(() => null);
		if (!response.ok) return body?.error === "invalid_grant" || body?.error === "invalid_client" ? "invalid" : "unavailable";
		if (typeof body?.access_token !== "string" || typeof body.refresh_token !== "string") return "unavailable";
		const verified = await verifyAccessToken(body.access_token);
		if (!verified || verified === "expired") return "unavailable";
		return {
			accessToken: body.access_token,
			refreshToken: body.refresh_token,
			user: verified.user
		};
	}
	async function authenticate(request) {
		const session = readSession(request);
		if (!session) return {
			user: null,
			cookies: []
		};
		const verified = await verifyAccessToken(session.accessToken);
		if (verified && verified !== "expired") return {
			user: verified.user,
			cookies: []
		};
		if (verified === null) return {
			user: null,
			cookies: []
		};
		const refreshed = await refresh(session.refreshToken);
		if (refreshed === "invalid") return {
			user: null,
			cookies: [clearCookie(sessionCookie)]
		};
		if (refreshed === "unavailable") return {
			user: null,
			cookies: []
		};
		return {
			user: refreshed.user,
			cookies: [sessionCookieFor(refreshed)]
		};
	}
	const contexts = /* @__PURE__ */ new WeakMap();
	async function getUser(request) {
		const context = contexts.get(request);
		if (context) {
			context.result ??= authenticate(request);
			return (await context.result).user;
		}
		const session = readSession(request);
		if (!session) return null;
		const verified = await verifyAccessToken(session.accessToken);
		return verified && verified !== "expired" ? verified.user : null;
	}
	async function signIn(url) {
		let authorization;
		try {
			authorization = (await endpoints()).authorization;
		} catch {
			return problem(503, "Sign in with Freebuff is temporarily unavailable. Please try again.");
		}
		const state = randomToken();
		const nonce = randomToken();
		const verifier = randomToken();
		const target = new URL(authorization);
		target.search = new URLSearchParams({
			response_type: "code",
			client_id: clientId,
			redirect_uri: callbackUrl,
			scope: scopes.join(" "),
			state,
			nonce,
			code_challenge: await pkceChallenge(verifier),
			code_challenge_method: "S256"
		}).toString();
		const prompt = url.searchParams.get("prompt");
		if (prompt && PROMPTS.has(prompt)) target.searchParams.set("prompt", prompt);
		const transaction = base64url(new TextEncoder().encode(JSON.stringify({
			s: state,
			n: nonce,
			v: verifier,
			r: safeReturnTo(url.searchParams.get("returnTo"))
		})));
		return redirect(target.href, [setCookie(transactionCookie(state), transaction, TRANSACTION_TTL)]);
	}
	function readTransaction(request, state) {
		const raw = readCookie(request.headers.get("cookie"), transactionCookie(state));
		if (!raw) return null;
		try {
			const padded = raw.replace(/-/g, "+").replace(/_/g, "/");
			const decoded = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(padded), (char) => char.charCodeAt(0))));
			if (typeof decoded.s !== "string" || typeof decoded.n !== "string" || typeof decoded.v !== "string" || !timingSafeEqual(decoded.s, state)) return null;
			return {
				nonce: decoded.n,
				verifier: decoded.v,
				returnTo: safeReturnTo(typeof decoded.r === "string" ? decoded.r : "/")
			};
		} catch {
			return null;
		}
	}
	async function callback(request, url) {
		const params = url.searchParams;
		const state = params.get("state") ?? "";
		if (!/^[A-Za-z0-9_-]{43}$/.test(state) || [...params.keys()].some((key) => params.getAll(key).length > 1)) return problem(400, "This sign-in link is invalid. Please sign in again.");
		const transaction = readTransaction(request, state);
		const clearTransaction = clearCookie(transactionCookie(state));
		if (!transaction) return problem(400, "This sign-in expired or was started in another browser. Please sign in again.", [clearTransaction]);
		if (params.get("iss") !== issuer) return problem(400, "Sign-in response came from an unexpected issuer.", [clearTransaction]);
		const error = params.get("error");
		if (error) {
			if (error === "access_denied") return redirect(transaction.returnTo, [clearTransaction]);
			return problem(400, "Sign in with Freebuff did not complete. Please try again.", [clearTransaction]);
		}
		const code = params.get("code");
		if (!code || code.length > 512) return problem(400, "This sign-in link is invalid. Please sign in again.", [clearTransaction]);
		try {
			const { token, keys } = await endpoints();
			const response = await freebuffFetch(token, {
				method: "POST",
				headers: {
					"content-type": "application/x-www-form-urlencoded",
					accept: "application/json"
				},
				body: new URLSearchParams({
					grant_type: "authorization_code",
					client_id: clientId,
					code,
					redirect_uri: callbackUrl,
					code_verifier: transaction.verifier
				})
			});
			const tokens = await readJson(response);
			if (!response.ok || typeof tokens.id_token !== "string" || typeof tokens.access_token !== "string" || typeof tokens.refresh_token !== "string") throw new Error("token exchange failed");
			const { payload } = await jwtVerify(tokens.id_token, keys, {
				issuer,
				audience: clientId,
				algorithms: ["RS256"],
				requiredClaims: [
					"sub",
					"exp",
					"iat",
					"nonce"
				],
				maxTokenAge: TRANSACTION_TTL,
				clockTolerance: 5,
				currentDate: new Date(now())
			});
			if (typeof payload.nonce !== "string" || !timingSafeEqual(payload.nonce, transaction.nonce) || payload.azp !== void 0 && payload.azp !== clientId) throw new Error("ID token is not bound to this sign-in");
			const access = await verifyAccessToken(tokens.access_token);
			if (!access || access === "expired" || access.user.sub !== payload.sub) throw new Error("access token does not match the ID token");
			return redirect(transaction.returnTo, [sessionCookieFor({
				accessToken: tokens.access_token,
				refreshToken: tokens.refresh_token
			}), clearTransaction]);
		} catch {
			return problem(400, "Sign in with Freebuff could not be completed. Please try again.", [clearTransaction]);
		}
	}
	async function signOut(request, url) {
		if (!isSameOriginRequest(request, origin)) return problem(403, "Sign-out must be submitted from this site.");
		const session = readSession(request);
		if (session) try {
			const { revocation } = await endpoints();
			if (revocation) await freebuffFetch(revocation, {
				method: "POST",
				headers: { "content-type": "application/x-www-form-urlencoded" },
				body: new URLSearchParams({
					client_id: clientId,
					token: session.refreshToken,
					token_type_hint: "refresh_token"
				})
			});
		} catch {}
		let returnTo = url.searchParams.get("returnTo");
		const type = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
		if (!returnTo && type === "application/x-www-form-urlencoded") {
			const text = await request.text().catch(() => "");
			if (text.length <= 4096) returnTo = new URLSearchParams(text).get("returnTo");
		}
		return redirect(safeReturnTo(returnTo), [clearCookie(sessionCookie)]);
	}
	async function handle(request) {
		const url = new URL(request.url);
		if (!url.pathname.startsWith(`/auth/freebuff/`)) return null;
		const route = url.pathname.slice(14);
		const method = request.method;
		switch (route) {
			case "/signin": return method === "GET" ? signIn(url) : problem(405, "Use GET.");
			case "/callback": return method === "GET" ? callback(request, url) : problem(405, "Use GET.");
			case "/signout": return method === "POST" ? signOut(request, url) : problem(405, "Use POST.");
			case "/session": {
				if (method !== "GET") return problem(405, "Use GET.");
				const { user, cookies } = await authenticate(request);
				return json({ user }, 200, cookies);
			}
			default: return null;
		}
	}
	function wrap(handler) {
		return async (request, ...rest) => {
			const own = await handle(request);
			if (own) return own;
			const context = {};
			contexts.set(request, context);
			const response = await handler(request, ...rest);
			const cookies = context.result ? (await context.result).cookies : [];
			if (cookies.length === 0 || response.status === 101) return response;
			const headers = new Headers(response.headers);
			for (const cookie of cookies) headers.append("Set-Cookie", cookie);
			headers.set("Cache-Control", "private, no-store");
			return new Response(response.body, {
				status: response.status,
				statusText: response.statusText,
				headers
			});
		};
	}
	return {
		issuer,
		clientId,
		handle,
		authenticate,
		getUser,
		wrap
	};
}
//#endregion
//#region src/worker/auth.ts
var LOOPBACK = /* @__PURE__ */ new Set([
	"localhost",
	"127.0.0.1",
	"[::1]"
]);
var DEV_USER = {
	sub: "dev-user",
	name: "Alex Morgan",
	email: "alex@example.com",
	email_verified: true
};
function isLoopback(request) {
	return LOOPBACK.has(new URL(request.url).hostname);
}
function authMode(env, request) {
	if (env.AUTH_MODE === "session") return "session";
	if (env.FREEBUFF_CLIENT_ID && env.APP_ORIGIN) return "freebuff";
	return !env.FREEBUFF_CLIENT_ID && !env.APP_ORIGIN && isLoopback(request) ? "development" : "off";
}
var cached;
/** One auth instance per isolate; recreated only if the config changes. */
function getAuth(env) {
	if (!env.FREEBUFF_CLIENT_ID || !env.APP_ORIGIN) return null;
	const baseUrl = env.APP_ORIGIN;
	const key = `${env.FREEBUFF_CLIENT_ID}|${env.FREEBUFF_ISSUER ?? ""}|${baseUrl}`;
	if (cached?.key !== key) cached = {
		key,
		auth: createFreebuffAuth({
			clientId: env.FREEBUFF_CLIENT_ID,
			issuer: env.FREEBUFF_ISSUER || void 0,
			baseUrl,
			allowInsecureLocalhost: new URL(baseUrl).protocol === "http:" && LOOPBACK.has(new URL(baseUrl).hostname)
		})
	};
	return cached.auth;
}
async function currentUser(env, request) {
	const auth = getAuth(env);
	if (auth) return auth.getUser(request);
	return authMode(env, request) === "development" ? DEV_USER : null;
}
function appOrigin(env, request) {
	return env.APP_ORIGIN || (authMode(env, request) === "development" ? new URL(request.url).origin : null);
}
/** Requires a signed-in user and, for mutations, a same-origin request. */
var requireUser = async (c, next) => {
	c.header("Cache-Control", "private, no-store");
	const request = c.req.raw;
	const origin = appOrigin(c.env, request);
	if (request.method !== "GET" && request.method !== "HEAD" && (!origin || !isSameOriginRequest(request, origin))) return c.json({ error: "Cross-origin request refused." }, 403);
	const user = await currentUser(c.env, request);
	if (!user) return c.json({ error: "Sign in required." }, 401);
	c.set("user", user);
	await next();
};
function privateJson(c, body, status = 200) {
	c.header("Cache-Control", "private, no-store");
	return c.json(body, status);
}
//#endregion
//#region src/worker/db.ts
var SCHEMA = [
	`CREATE TABLE IF NOT EXISTS users (
    owner_sub TEXT PRIMARY KEY,
    seeded_at INTEGER,
    created_at INTEGER NOT NULL
  )`,
	`CREATE TABLE IF NOT EXISTS decks (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    hue INTEGER NOT NULL DEFAULT 250,
    last_studied_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
	`CREATE INDEX IF NOT EXISTS decks_owner ON decks(owner_sub, updated_at DESC)`,
	`CREATE TABLE IF NOT EXISTS cards (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    deck_id TEXT NOT NULL,
    term TEXT NOT NULL,
    definition TEXT NOT NULL,
    image_key TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
	`CREATE INDEX IF NOT EXISTS cards_deck ON cards(owner_sub, deck_id, position)`,
	`CREATE TABLE IF NOT EXISTS card_progress (
    card_id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    deck_id TEXT NOT NULL,
    correct INTEGER NOT NULL DEFAULT 0,
    incorrect INTEGER NOT NULL DEFAULT 0,
    streak INTEGER NOT NULL DEFAULT 0,
    mastery INTEGER NOT NULL DEFAULT 0,
    next_due INTEGER,
    last_seen INTEGER
  )`,
	`CREATE INDEX IF NOT EXISTS progress_deck ON card_progress(owner_sub, deck_id)`,
	`CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    deck_id TEXT NOT NULL,
    mode TEXT NOT NULL,
    score INTEGER NOT NULL,
    total INTEGER NOT NULL,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
	`CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(owner_sub, created_at DESC)`,
	`CREATE TABLE IF NOT EXISTS tutor_usage (
    owner_sub TEXT NOT NULL,
    day TEXT NOT NULL,
    messages INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (owner_sub, day)
  )`
];
var COLUMNS = [
	`ALTER TABLE decks ADD COLUMN section TEXT`,
	`ALTER TABLE decks ADD COLUMN chapter TEXT`,
	`ALTER TABLE decks ADD COLUMN topic TEXT`
];
var ready = /* @__PURE__ */ new WeakMap();
function ensureSchema(db) {
	let pending = ready.get(db);
	if (!pending) {
		pending = db.batch(SCHEMA.map((sql) => db.prepare(sql))).then(async () => {
			for (const sql of COLUMNS) try {
				await db.prepare(sql).run();
			} catch {}
		}).catch((error) => {
			ready.delete(db);
			throw error;
		});
		ready.set(db, pending);
	}
	return pending;
}
var requireDb = async (c, next) => {
	const db = c.env.DB;
	if (!db) return c.json({
		error: "database_missing",
		message: "No database is attached yet. Add D1 storage named DB and redeploy."
	}, 503);
	await ensureSchema(db);
	c.set("db", db);
	await next();
};
var id = () => crypto.randomUUID();
var now = () => Date.now();
function hueFor(text) {
	let h = 0;
	for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) % 360;
	return h;
}
var DECK_SELECT = `
  SELECT d.*,
    (SELECT COUNT(*) FROM cards c WHERE c.deck_id = d.id AND c.owner_sub = d.owner_sub) AS card_count,
    (SELECT COUNT(*) FROM card_progress p WHERE p.deck_id = d.id AND p.owner_sub = d.owner_sub AND p.mastery >= 80) AS mastered,
    (SELECT COALESCE(AVG(COALESCE(p.mastery, 0)), 0) FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id WHERE c.deck_id = d.id AND c.owner_sub = d.owner_sub) AS mastery,
    (SELECT COUNT(*) FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id WHERE c.deck_id = d.id AND c.owner_sub = d.owner_sub AND (p.next_due IS NULL OR p.next_due <= ?)) AS due_count
  FROM decks d`;
function mapDeck(r) {
	return {
		id: r.id,
		title: r.title,
		description: r.description ?? null,
		section: r.section ?? null,
		chapter: r.chapter ?? null,
		topic: r.topic ?? null,
		hue: Number(r.hue ?? 250),
		cardCount: Number(r.card_count ?? 0),
		mastered: Number(r.mastered ?? 0),
		mastery: Math.round(Number(r.mastery ?? 0)),
		dueCount: Number(r.due_count ?? 0),
		lastStudiedAt: r.last_studied_at === null || r.last_studied_at === void 0 ? null : Number(r.last_studied_at),
		createdAt: Number(r.created_at),
		updatedAt: Number(r.updated_at)
	};
}
var CARD_SELECT = `
  SELECT c.*, p.correct, p.incorrect, p.streak, p.mastery, p.next_due, p.last_seen
  FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id`;
function mapCard(r) {
	return {
		id: r.id,
		deckId: r.deck_id,
		term: r.term,
		definition: r.definition,
		hasImage: Boolean(r.image_key),
		position: Number(r.position ?? 0),
		progress: {
			correct: Number(r.correct ?? 0),
			incorrect: Number(r.incorrect ?? 0),
			streak: Number(r.streak ?? 0),
			mastery: Number(r.mastery ?? 0),
			nextDue: r.next_due === null || r.next_due === void 0 ? null : Number(r.next_due),
			lastSeen: r.last_seen === null || r.last_seen === void 0 ? null : Number(r.last_seen)
		}
	};
}
function mapSession(r) {
	const total = Number(r.total);
	const score = Number(r.score);
	return {
		id: r.id,
		deckId: r.deck_id,
		deckTitle: r.deck_title ?? void 0,
		mode: r.mode,
		score,
		total,
		accuracy: total ? Math.round(score / total * 100) : 0,
		durationMs: Number(r.duration_ms ?? 0),
		createdAt: Number(r.created_at)
	};
}
/** Consecutive days with at least one session, ending today or yesterday. */
function streakFrom(days) {
	const key = (d) => d.toISOString().slice(0, 10);
	const cursor = /* @__PURE__ */ new Date();
	cursor.setUTCHours(0, 0, 0, 0);
	if (!days.has(key(cursor))) cursor.setUTCDate(cursor.getUTCDate() - 1);
	let current = 0;
	while (days.has(key(cursor))) {
		current++;
		cursor.setUTCDate(cursor.getUTCDate() - 1);
	}
	const sorted = [...days].sort();
	let longest = 0;
	let run = 0;
	let previous = null;
	for (const day of sorted) {
		if (previous) {
			const prev = new Date(previous);
			prev.setUTCDate(prev.getUTCDate() + 1);
			run = key(prev) === day ? run + 1 : 1;
		} else run = 1;
		longest = Math.max(longest, run);
		previous = day;
	}
	return {
		current,
		longest: Math.max(longest, current)
	};
}
//#endregion
//#region src/worker/seed.ts
var FILING = {
	"Molecular biology": {
		section: "Section II",
		chapter: "Biochemistry",
		topic: "Molecular biology"
	},
	"Genetics": {
		section: "Section II",
		chapter: "Biochemistry",
		topic: "Genetics"
	},
	"Laboratory techniques": {
		section: "Section II",
		chapter: "Biochemistry",
		topic: "Laboratory techniques"
	},
	"Metabolism & nutrition": {
		section: "Section II",
		chapter: "Biochemistry",
		topic: "Metabolism and nutrition"
	},
	"Microbiology": {
		section: "Section II",
		chapter: "Microbiology",
		topic: "Bacteriology, mycology, parasitology, virology"
	},
	"Immunology": {
		section: "Section II",
		chapter: "Immunology",
		topic: "Immune responses and immune disorders"
	},
	"Pathology": {
		section: "Section II",
		chapter: "Pathology",
		topic: "Cell injury, inflammation and neoplasia"
	},
	"Pharmacology": {
		section: "Section II",
		chapter: "Pharmacology",
		topic: "Kinetics, receptors and toxicities"
	},
	"Public health sciences": {
		section: "Section II",
		chapter: "Public health sciences",
		topic: "Epidemiology, biostatistics, ethics"
	},
	"Lab values — blood and serum": {
		section: "Section I",
		chapter: "Guide to efficient exam preparation",
		topic: "Blood, plasma and serum"
	},
	"Lab values — hematologic": {
		section: "Section I",
		chapter: "Guide to efficient exam preparation",
		topic: "Hematologic"
	},
	"Lab values — CSF, urine and other": {
		section: "Section I",
		chapter: "Guide to efficient exam preparation",
		topic: "CSF, urine and body mass index"
	},
	"Cardiovascular": {
		section: "Section III",
		chapter: "Cardiovascular",
		topic: "Heart and vessels"
	},
	"Endocrine": {
		section: "Section III",
		chapter: "Endocrine",
		topic: "Endocrine glands"
	},
	"Gastrointestinal": {
		section: "Section III",
		chapter: "Gastrointestinal",
		topic: "Gut, liver and pancreas"
	},
	"Hematology & oncology": {
		section: "Section III",
		chapter: "Hematology and oncology",
		topic: "Blood and tumors"
	},
	"MSK, skin & connective tissue": {
		section: "Section III",
		chapter: "Musculoskeletal, skin and connective tissue",
		topic: "Bone, joint, skin and connective tissue"
	},
	"Neurology & special senses": {
		section: "Section III",
		chapter: "Neurology and special senses",
		topic: "Nervous system, eye and ear"
	},
	"Psychiatry": {
		section: "Section III",
		chapter: "Psychiatry",
		topic: "Psychiatric disorders and drugs"
	},
	"Renal": {
		section: "Section III",
		chapter: "Renal",
		topic: "Kidney and urinary tract"
	},
	"Reproductive": {
		section: "Section III",
		chapter: "Reproductive",
		topic: "Reproductive system"
	},
	"Respiratory": {
		section: "Section III",
		chapter: "Respiratory",
		topic: "Lungs and pleura"
	}
};
var decks$1 = [
	{
		title: "Molecular biology",
		description: "Chromatin, DNA, replication and nucleotide synthesis from the Section II biochemistry chapter.",
		cards: [
			["Collagen types I to IV", "Type I: bone, skin and tendon (decreased in osteogenesis imperfecta type I). Type II: cartilage. Type III: arteries and reticulin. Type IV: basement membrane"],
			["Nucleotide structure", "Purines (A, G) have 2 rings and pyrimidines (C, U, T) have 1; deamination converts cytosine to uracil, adenine to hypoxanthine, guanine to xanthine and 5-methylcytosine to thymine, and methylation of uracil makes thymine"],
			["DNA replication direction", "Synthesis proceeds 5′ to 3′ in a semiconservative fashion, continuously on the leading strand and discontinuously as Okazaki fragments on the lagging strand"],
			["Lac operon", "When glucose is absent and lactose is available, E coli switches to lactose metabolism by activating the lac operon"],
			["Heterochromatin", "Highly condensed chromatin that appears darker on electron microscopy and is transcriptionally inactive, with increased methylation and decreased acetylation; Barr bodies are heterochromatin visible at the nuclear periphery"],
			["Euchromatin", "Less condensed chromatin that appears lighter on electron microscopy, is sterically accessible and transcriptionally active"],
			["DNA methylation", "Reversibly changes expression without changing sequence: promoter CpG methylation usually silences transcription, and it underlies imprinting, transposable element repression, X inactivation (lyonization), aging and carcinogenesis, with dysregulation implicated in fragile X syndrome"],
			["Histone methylation", "Usually causes reversible transcriptional suppression, though it can activate depending on the location of the methyl groups; lysine and arginine residues of histones can be methylated"],
			["Histone acetylation", "Removal of the histone’s positive charge relaxes DNA coiling and increases transcription; thyroid hormone receptor acetylation alters thyroid hormone synthesis"],
			["Histone deacetylation", "Removal of acetyl groups tightens DNA coiling and decreases transcription; it may be responsible for altered gene expression in Huntington disease"],
			["Timing of DNA and histone synthesis", "Both occur during S phase; mitochondrial DNA is circular, does not bind histones and is inherited maternally"],
			["C-G versus A-T base pairs", "A C-G pair has 3 hydrogen bonds and an A-T pair has 2, so higher C-G content raises the melting temperature of DNA"],
			["Nucleoside versus nucleotide", "A nucleoside is a base plus a (deoxy)ribose; a nucleotide adds phosphate and is linked by a 3′-5′ phosphodiester bond, and the 5′ end of an incoming nucleotide bears the triphosphate that supplies the bond energy"],
			["Amino acids required for purine synthesis", "Glycine, aspartate and glutamine, with tetrahydrofolate also required"],
			["Rate-limiting enzyme of de novo pyrimidine synthesis", "Carbamoyl phosphate synthetase II (CPS2)"],
			["Orotic aciduria", "Impaired conversion of orotic acid to UMP causes excess orotic acid excretion with megaloblastic anemia and failure to thrive"],
			["Leflunomide", "Inhibits dihydroorotate dehydrogenase in pyrimidine synthesis"],
			["5-fluorouracil and capecitabine", "Capecitabine is a prodrug of 5-FU, which forms 5-F-dUMP and inhibits thymidylate synthase, lowering deoxythymidine monophosphate"],
			["6-mercaptopurine and azathioprine", "Converted to 6-thioguanine nucleotides for immunosuppression; concurrent xanthine oxidase inhibitors such as allopurinol raise their toxicity"],
			["Mycophenolate and ribavirin", "Inhibit inosine monophosphate dehydrogenase in purine synthesis"],
			["Hydroxyurea", "Inhibits ribonucleotide reductase"],
			["Methotrexate, trimethoprim and pyrimethamine", "Inhibit dihydrofolate reductase, reducing the tetrahydrofolate needed for nucleotide synthesis"]
		]
	},
	{
		title: "Genetics",
		description: "Inheritance patterns, mutations and imprinting from the Section II biochemistry chapter.",
		cards: [
			["Enzyme deficient in phenylketonuria", "Phenylalanine hydroxylase, so tyrosine becomes essential and phenyl ketones appear in urine; tetrahydrobiopterin (BH4) is a required cofactor"],
			["Enzyme deficient in classic homocystinuria", "Cystathionine-β-synthase, causing homocysteine buildup: Marfan-like habitus with decreased intellect, thrombosis and downward/nasal lens dislocation"],
			["Mismatch repair deficiency", "Mismatched nucleotides in the newly synthesized strand go unrepaired (normally repaired in S phase), causing Lynch syndrome (hereditary nonpolyposis colorectal cancer)"],
			["Mitochondrial inheritance", "Transmitted only through the mother; all offspring of an affected female may be affected, with variable expression from heteroplasmy (eg, Leber hereditary optic neuropathy)"],
			["Prader-Willi and Angelman syndromes", "Examples of uniparental disomy; most occurrences of UPD produce a normal phenotype, and isodisomy explains a recessive disorder when only one parent is a carrier"],
			["Anticipation", "Increased severity or earlier onset of disease in succeeding generations, as in the trinucleotide repeat diseases such as Huntington disease"],
			["Loss of heterozygosity", "For a tumor suppressor gene, the wild-type allele must also be deleted, mutated or eliminated before cancer develops (the two-hit hypothesis, as in retinoblastoma, Lynch syndrome and Li-Fraumeni syndrome); this is not true of oncogenes"],
			["Epistasis", "The allele of one gene affects the phenotypic expression of alleles in another gene, as in albinism and alopecia"],
			["Mosaicism", "Genetically distinct cell lines in the same individual: somatic mosaicism arises from mitotic errors after fertilization and propagates through tissues, while germline mosaicism is confined to egg or sperm and is suspected when parents and relatives are unaffected, as in McCune-Albright syndrome from a GNAS activating mutation"],
			["Osteogenesis imperfecta", "COL1A1 or COL1A2 defects; the most common form is autosomal dominant with decreased production of otherwise normal type I collagen, giving multiple fractures after minimal trauma, blue sclerae, opalescent teeth and hearing loss, and it may be mistaken for child abuse"],
			["Cystic fibrosis genetics", "Autosomal recessive defect in CFTR on chromosome 7 (ΔF508 deletion); the most common lethal genetic disease in patients of European ancestry"],
			["Linkage disequilibrium", "Alleles occur together more or less often than expected by chance; it is measured in a population rather than a family and varies between populations, as with HLA and CFTR"]
		]
	},
	{
		title: "Laboratory techniques",
		description: "The blots and immunoassays the exam expects you to tell apart, from the Section II biochemistry chapter.",
		cards: [
			["ELISA", "Detects a specific antigen (direct) or antibody (indirect) using an enzyme-linked antibody that produces a detectable signal; used to screen for HIV"],
			["Northern, Western and Southwestern blots", "Northern detects RNA (mRNA levels, splicing errors); Western detects protein with a labeled antibody; Southwestern detects DNA-binding proteins with labeled double-stranded DNA"],
			["Polymerase chain reaction", "Amplifies a DNA fragment: denaturation separates the strands, annealing lets primers bind the target sequence, and elongation extends them with a heat-stable DNA polymerase and deoxynucleotide triphosphates; used diagnostically for neonatal HIV and herpes encephalitis"],
			["Southern blot", "DNA is cleaved, separated by gel electrophoresis and transferred to a membrane, then a labeled DNA probe anneals to its complementary strand; it identifies the size of specific sequences, such as heterozygosity or the number of CGG repeats in FMR1 for fragile X syndrome"],
			["Northern blot", "RNA is electrophoresed and probed to study mRNA levels and size, which reflect gene expression and reveal splicing errors"],
			["Western blot", "Protein is separated by gel electrophoresis, transferred to a membrane and bound by a labeled antibody, identifying the protein and its quantity"],
			["Flow cytometry", "Assesses size, granularity and protein expression (immunophenotype) of individual cells"],
			["CRISPR-Cas9", "A guide RNA directs Cas9 to a sequence; nonhomologous end joining produces frameshift inactivation (knock-out), while a donor DNA template with homology-directed repair produces a knock-in"],
			["Spectral karyotyping", "Chromosomes are painted with fluorescent probes that distinguish each one, identifying aneuploidies and translocations, including unbalanced translocations, duplications and microdeletions"]
		]
	},
	{
		title: "Metabolism & nutrition",
		description: "Storage diseases, fuel use and the regulated enzymes of metabolism, from the Section II biochemistry chapter.",
		cards: [
			["Enzyme deficient in von Gierke disease (type I)", "Glucose-6-phosphatase: severe fasting hypoglycemia, hepatomegaly, and elevated lactate, triglycerides and uric acid; treat with frequent glucose or cornstarch"],
			["Enzyme deficient in Tay-Sachs disease", "Hexosaminidase A, causing GM2 ganglioside accumulation: developmental regression, hyperacusis, a cherry-red macula, and no hepatosplenomegaly"],
			["Enzyme deficient in Gaucher disease", "Glucocerebrosidase (β-glucosidase), causing glucocerebroside accumulation: hepatosplenomegaly, bone crises and Gaucher cells resembling crumpled tissue paper"],
			["Enzyme deficient in Niemann-Pick disease", "Sphingomyelinase, causing sphingomyelin and cholesterol accumulation: hepatosplenomegaly, foam cells and a cherry-red macula"],
			["Hurler versus Hunter syndrome", "Hurler: α-L-iduronidase, autosomal recessive, with corneal clouding. Hunter: iduronate-2-sulfatase, X-linked recessive, no corneal clouding, aggressive behavior"],
			["Thiamine (B1) cofactors and deficiency", "Pyruvate dehydrogenase, α-ketoglutarate dehydrogenase and transketolase; deficiency causes Wernicke encephalopathy, Korsakoff syndrome and beriberi. Give thiamine before dextrose"],
			["Rate-limiting step of the urea cycle", "Carbamoyl phosphate synthetase I, allosterically activated by N-acetylglutamate"],
			["Regulation of cholesterol synthesis", "HMG-CoA reductase is increased by insulin, thyroxine and estrogen, and decreased by glucagon and cholesterol"],
			["Fuel use in prolonged starvation", "After day 3, ketone bodies become the brain’s main energy source; glycogen reserves are depleted after day 1, and RBCs cannot use ketone bodies"],
			["Fatty acid synthesis regulation", "Acetyl-CoA carboxylase is activated by insulin and citrate and inhibited by glucagon and palmitoyl-CoA"],
			["Ketogenesis", "HMG-CoA synthase is the regulated step, induced in the fasting state"]
		]
	},
	{
		title: "Pharmacology",
		description: "Kinetics, receptor pharmacology and the classic toxicities, from the Section II pharmacology chapter.",
		cards: [
			["First-order elimination", "A constant fraction of the drug is eliminated per unit time, so plasma concentration falls exponentially; most drugs follow this"],
			["Zero-order elimination", "A constant amount is eliminated per unit time regardless of concentration, so plasma concentration falls linearly: phenytoin, ethanol, and aspirin at high or toxic doses"],
			["Time to steady state on a constant infusion", "Four to five half-lives; 3.3 half-lives bring the drug to 90% of steady state, independent of dose and dosing frequency"],
			["Loading versus maintenance dose", "Loading dose = Cp × Vd / F; maintenance dose = Cp × CL × τ / F. In renal or liver disease the maintenance dose falls but the loading dose is usually unchanged"],
			["Reversible competitive inhibitor", "Raises Km, leaves Vmax unchanged, and can be overcome by increasing substrate concentration"],
			["Noncompetitive inhibitor", "Lowers Vmax, leaves Km unchanged, and cannot be overcome by increasing substrate concentration"],
			["Efficacy versus potency", "Efficacy is the maximal effect (Emax, the y-value); potency is the dose needed for a given effect (EC50, the x-value); the two are unrelated"],
			["Therapeutic index", "TD50 / ED50; a low index requires monitoring, as with warfarin, theophylline, digoxin, antiepileptic drugs and lithium"],
			["Additive versus synergistic effect", "Additive: the combined effect equals the sum (aspirin with acetaminophen). Synergistic: it exceeds the sum (clopidogrel with aspirin)"],
			["Organophosphate poisoning", "Irreversible AChE inhibition causing DUMBBELSS muscarinic effects, neuromuscular blockade and CNS effects; atropine for muscarinic symptoms, pralidoxime to regenerate AChE if given early"],
			["Atropine adverse effects", "Dry mouth, mydriasis and cycloplegia, tachycardia, flushed skin, constipation and disorientation; can precipitate angle-closure glaucoma and urinary retention with prostatic hyperplasia"],
			["Beta1-selective blockers", "Atenolol, betaxolol, bisoprolol, esmolol and metoprolol; nadolol, propranolol and timolol are nonselective"],
			["PDE-5 inhibitors", "Contraindicated with nitrates because of hypotension; sildenafil also causes cyanopsia by inhibiting PDE-6 in the retina"],
			["Drugs that prolong the QT interval", "Methadone, class IA and III antiarrhythmics, macrolides, fluoroquinolones, antipsychotics, TCAs, ondansetron and azole antifungals; risk of torsades de pointes"],
			["Malignant hyperthermia", "Triggered by inhaled anesthetics and succinylcholine in patients with a ryanodine receptor mutation; antidote is dantrolene"],
			["Bioavailability", "The fraction of an administered dose reaching systemic circulation: 100% for an IV dose, but typically under 100% orally because of incomplete absorption and first-pass metabolism"],
			["Cytochrome P-450 inducers", "St John’s wort, phenytoin, phenobarbital, modafinil, nevirapine, rifampin, griseofulvin, carbamazepine and chronic alcohol overuse induce CYP enzymes and lower levels of substrates such as warfarin, oral contraceptives and anti-epileptics"],
			["Physostigmine", "Raises acetylcholine and crosses the blood-brain barrier because it is uncharged, making it the antidote for anticholinergic toxicity such as atropine overdose"]
		]
	},
	{
		title: "Microbiology",
		description: "Bacteriology, mycology, parasitology and virology, from the Section II microbiology chapter.",
		cards: [
			["Exotoxins versus endotoxins", "Exotoxins are secreted polypeptides, often plasmid- or phage-encoded, highly toxic, heat-labile (except staphylococcal enterotoxin) and make good toxoid vaccines; endotoxin is lipid A of gram-negative LPS, released on lysis, poorly antigenic and causes fever, shock and DIC"],
			["Protein A", "Staphylococcus aureus surface protein that binds the Fc region of IgG, preventing opsonization and phagocytosis"],
			["M protein", "Group A streptococcal surface protein that prevents phagocytosis and shares homology with cardiac myosin, which may underlie acute rheumatic fever"],
			["IgA protease", "Cleaves IgA to allow colonization of mucous membranes; secreted by Streptococcus pneumoniae, Haemophilus influenzae type b and Neisseria (SHiN)"],
			["Encapsulated bacteria and asplenia", "Capsules resist phagocytosis, so asplenic patients need vaccines against Neisseria meningitidis, Streptococcus pneumoniae and Haemophilus influenzae type b"],
			["Special culture media", "Haemophilus influenzae grows on chocolate agar with factors V (NAD+) and X (hematin); Neisseria species grow on Thayer-Martin agar, which inhibits gram-positive organisms"],
			["Superantigens", "Cross-link the T-cell receptor β region to MHC II outside the antigen-binding site, causing overwhelming cytokine release: staphylococcal toxic shock syndrome toxin-1 and streptococcal erythrogenic exotoxin A"],
			["Lysogenic phage-encoded toxins", "Group A streptococcal erythrogenic toxin, botulinum toxin, cholera toxin, diphtheria toxin and Shiga toxin (ABCD’S)"],
			["Stages of syphilis", "Primary: painless chancre with regional lymphadenopathy. Secondary: fever, diffuse lymphadenopathy, generalized rash and condylomata lata. Tertiary: gummas, tabes dorsalis, general paresis, aortitis and Argyll Robertson pupil"],
			["Giardia lamblia", "Cysts in water cause bloating and foul-smelling, nonbloody, fatty diarrhea; diagnosis is by multinucleated trophozoites or cysts in stool"],
			["Plasmodium species", "Anopheles mosquito transmission; P malariae causes a 72-hour quartan fever, P vivax/ovale a 48-hour tertian fever with liver hypnozoites (treat with primaquine), and P falciparum severe irregular fever with cerebral malaria"],
			["Prion disease", "PrPc converts to protease-resistant β-pleated PrPsc, which resists standard sterilizing procedures including autoclaving; causes spongiform encephalopathy with dementia, ataxia and startle myoclonus (Creutzfeldt-Jakob disease)"],
			["Opportunistic infections at CD4+ <200/mm3", "Histoplasma, HIV dementia and nephropathy, JC virus progressive multifocal leukoencephalopathy, HHV-8 Kaposi sarcoma, Pneumocystis jirovecii pneumonia and Bartonella bacillary angiomatosis"],
			["HSV-1 versus HSV-2", "HSV-1 spreads by respiratory secretions and saliva, causes gingivostomatitis, cold sores and temporal lobe encephalitis, and latently infects trigeminal ganglia; HSV-2 spreads sexually or perinatally, causes genital and neonatal herpes, and latently infects sacral ganglia"],
			["Antigenic shift versus drift", "Shift is reassortment of segmented influenza genomes, producing major pandemics; drift is random mutation in hemagglutinin or neuraminidase genes, producing seasonal epidemics"],
			["Cryptococcus neoformans", "Encapsulated yeast that stains with India ink, with mucicarmine staining the thick polysaccharide capsule red; urease positive"],
			["Candida albicans", "Oral thrush is a scrapable white plaque with pseudohyphae on microscopy, appearing at CD4+ counts below 500/mm3"],
			["Sterilization", "Autoclaving kills Bacillus and Clostridium spores; prions resist standard autoclaving and other standard sterilizing procedures"],
			["Antibiotic resistance mechanisms", "Enzymatic inactivation such as penicillinase cleaving penicillins, drug modification as with aminoglycosides and chloramphenicol, and altered ribosomal or other drug targets"]
		]
	},
	{
		title: "Immunology",
		description: "Lymphoid organs, antibodies, complement, hypersensitivity and immunodeficiency, from the Section II immunology chapter.",
		cards: [
			["Splenic dysfunction and encapsulated organisms", "Loss of splenic IgM and C3b opsonization raises susceptibility to encapsulated organisms, most often pneumococci, meningococci and Haemophilus influenzae type b; patients should be vaccinated against them"],
			["MHC I versus MHC II", "MHC I (HLA-A, -B, -C) is on all nucleated cells and presents endogenous antigen to CD8+ T cells; MHC II (HLA-DP, -DQ, -DR) is on APCs and presents exogenous antigen to CD4+ T cells"],
			["Natural killer cells", "Innate lymphoid cells that kill virally infected and tumor cells with perforin and granzymes, especially when MHC I is absent; CD16 mediates antibody-dependent cellular cytotoxicity and they secrete IFN-γ"],
			["Positive versus negative selection", "Positive selection in the thymic cortex keeps T cells that recognize self-peptide–MHC; negative selection in the medulla deletes those that bind self too strongly, driven by AIRE"],
			["IgG versus IgM", "IgG is the main antibody of the secondary response, the most abundant serum isotype, fixes complement, and is the only isotype that crosses the placenta; IgM is the first antibody produced, a pentamer with J chain, and fixes complement"],
			["IgA", "Dimer with J chain in secretions, transported across epithelium by transcytosis with a secretory component; does not fix complement and is the most produced antibody"],
			["IgE", "Binds mast cells and basophils; allergen cross-linking triggers immediate type I hypersensitivity with histamine release, and it contributes to parasite immunity by activating eosinophils"],
			["Complement effector functions", "C3b opsonizes; C3a, C4a and C5a cause anaphylaxis; C5a is chemotactic for neutrophils; C5b-9 forms the membrane attack complex that lyses gram-negative bacteria"],
			["C1 inhibitor deficiency", "Hereditary angioedema from unregulated kallikrein activity and bradykinin excess, with low C4; ACE inhibitors are contraindicated, and ecallantide or icatibant are treatments"],
			["Paroxysmal nocturnal hemoglobinuria", "An acquired PIGA mutation loses GPI anchors, so CD55 and CD59 are absent and complement causes intravascular hemolysis; triad of hemolytic anemia, pancytopenia and atypical venous thrombosis"],
			["Type I hypersensitivity", "IgE cross-links on presensitized mast cells, releasing histamine, tryptase and leukotrienes within minutes; a late phase hours later recruits eosinophils. Examples: anaphylaxis, allergic asthma"],
			["Type II hypersensitivity", "IgG or IgM binds cell-surface antigens or matrix, causing complement- and Fc-mediated destruction, inflammation, or receptor dysfunction (Goodpasture, myasthenia gravis, Graves disease, autoimmune hemolytic anemia)"],
			["Type III hypersensitivity", "Antigen–antibody complexes (mostly IgG) activate complement and attract neutrophils, whose enzymes damage endothelium (SLE, poststreptococcal glomerulonephritis, serum sickness)"],
			["Type IV hypersensitivity", "T-cell mediated and antibody-independent: CD8+ cytotoxicity and CD4+ cytokine-driven inflammation developing over hours to days (contact dermatitis, PPD, graft-versus-host disease)"],
			["X-linked (Bruton) agammaglobulinemia", "BTK mutation blocks B-cell maturation: recurrent bacterial and enteroviral infections after 6 months, absent B cells and all immunoglobulin classes, and no germinal centers; live vaccines are contraindicated"],
			["DiGeorge syndrome", "22q11 deletion with failure of the third and fourth pharyngeal pouches: thymic aplasia with T-cell deficiency, hypocalcemia from parathyroid aplasia, and conotruncal cardiac defects (CATCH-22)"],
			["Severe combined immunodeficiency", "Most commonly an X-linked IL-2 receptor gamma chain defect, with ADA deficiency and RAG mutations as other causes: recurrent viral, bacterial, fungal and protozoal infections, and low TRECs on newborn screening"],
			["Chronic granulomatous disease", "NADPH oxidase defect impairs the respiratory burst, raising susceptibility to catalase-positive organisms (Staphylococcus aureus, Aspergillus); confirmed by an abnormal dihydrorhodamine test"],
			["Transplant rejection", "Hyperacute: pre-existing antibodies, within minutes. Acute: T-cell mediated, weeks to months. Chronic: CD4+ T cells respond to donor peptides over months to years, with arteriosclerosis and fibrosis"],
			["Calcineurin inhibitors", "Cyclosporine binds cyclophilin and tacrolimus binds FKBP, both blocking IL-2 transcription; both are nephrotoxic, with gingival hyperplasia and hirsutism from cyclosporine and more diabetes from tacrolimus"],
			["IL-10", "Attenuates the inflammatory response by decreasing MHC class II and Th1 cytokines and inhibiting activated macrophages and dendritic cells; also secreted by regulatory T cells"],
			["IL-13", "Promotes IgE production by B cells and induces alternative macrophage activation"],
			["TNF-α", "Activates endothelium, recruits white cells, causes vascular leak and cachexia in malignancy, and maintains granulomas in TB; with IL-1 and IL-6 it mediates fever and sepsis"],
			["IL-8", "Major chemotactic factor for neutrophils"],
			["NK cell killing", "NK cells kill via inhibitory signals lost from MHC I on the target cell and by antibody-dependent cell-mediated cytotoxicity, where CD16 binds the Fc of bound IgG"],
			["Testing for type I hypersensitivity", "Skin testing or blood ELISA for allergen-specific IgE, as in anaphylaxis to food, drugs or bee stings and in allergic asthma"]
		]
	},
	{
		title: "Pathology",
		description: "Cell injury, inflammation, neoplasia and aging, from the Section II pathology chapter.",
		cards: [
			["Reversible versus irreversible cell injury", "Reversible injury begins with ATP depletion and cellular swelling, the earliest morphologic change; irreversible injury adds plasma membrane breakdown with enzyme leak and Ca2+ influx, mitochondrial damage and lysosomal rupture"],
			["Types of necrosis", "Coagulative: ischemia, with preserved cell outlines. Liquefactive: bacterial abscess and CNS infarct. Caseous: TB and fungi. Fat: pancreatitis. Fibrinoid: vasculitis. Gangrenous: ischemic extremity"],
			["Apoptosis pathways", "Intrinsic: Bax/Bak release cytochrome c, restrained by Bcl-2. Extrinsic: Fas–FasL or TNF. Perforin/granzyme B from cytotoxic cells. Caspases execute, and DNA laddering appears in 180-bp multiples"],
			["Metaplasia", "Reprogramming of stem cells to a cell type that tolerates a new stress: Barrett esophagus (squamous to intestinal columnar with acid reflux) and squamous metaplasia of airway epithelium with smoking"],
			["Dysplasia versus carcinoma in situ", "Dysplasia is disordered growth with pleomorphism and loss of orientation, and is often reversible; carcinoma in situ is severe dysplasia involving the full epithelial thickness without crossing the basement membrane"],
			["Tumor suppressor genes", "Both alleles must be lost: APC (colorectal cancer, FAP), BRCA1/2 (breast, ovarian), CDKN2A (melanoma), RB1 (retinoblastoma), TP53 (most cancers, Li-Fraumeni), VHL (renal cell carcinoma) and WT1 (Wilms tumor)"],
			["Oncogenes", "One allele is enough: KRAS (pancreatic, colorectal, lung), HER2 (breast, gastric), BCR-ABL (CML, ALL), MYC (Burkitt lymphoma) and BCL-2 (follicular lymphoma)"],
			["Tumor grade versus stage", "Grade is differentiation and mitotic activity; stage is invasion and spread, scored by TNM (importance M > N > T), and carries more prognostic weight"],
			["Selected carcinogens", "Aflatoxin: hepatocellular carcinoma. Asbestos: bronchogenic carcinoma and mesothelioma. Vinyl chloride: hepatic angiosarcoma. Aromatic amines: bladder transitional cell carcinoma. Radon: lung cancer"],
			["Serum tumor markers", "AFP: hepatocellular and yolk sac tumors. hCG: gestational trophoblastic disease. CA-125: ovarian. CA 19-9: pancreatic. CEA: colorectal. Calcitonin: medullary thyroid. PSA: prostate"],
			["Paraneoplastic syndromes", "SIADH and ACTH with small cell lung cancer; PTHrP hypercalcemia with squamous cell lung, head and neck cancers; Trousseau thrombophlebitis with pancreatic adenocarcinoma; Lambert-Eaton with small cell lung cancer"],
			["Amyloidosis", "β-pleated fibrils stain with Congo red and show apple-green birefringence under polarized light; AL comes from light chains in plasma cell dyscrasias, AA from serum amyloid A in chronic inflammation"],
			["Cardinal signs of inflammation", "Rubor and calor from vasodilation (histamine, prostaglandins, bradykinin, NO); tumor from increased permeability (leukotrienes, histamine, serotonin); dolor from nerve sensitization (bradykinin, PGE2); functio laesa"],
			["Leukocyte extravasation", "Margination and rolling (selectins, Sialyl LewisX), adhesion (ICAM-1 with CD11/18 integrins), diapedesis (PECAM-1), then chemotactic migration (C5a, IL-8, LTB4)"],
			["Granulomatous inflammation", "Epithelioid macrophages with giant cells and lymphocytes; caseating in TB and fungi, noncaseating in sarcoidosis and Crohn disease. Anti-TNF therapy can break down granulomas, so test for latent TB first"],
			["Wound healing", "Inflammatory phase to day 3, proliferative phase with granulation tissue and type III collagen, remodeling with type I collagen; vitamin C, copper and zinc deficiencies delay healing"],
			["Acute-phase reactants", "IL-6 drives hepatic production of CRP, ferritin, fibrinogen, haptoglobin, hepcidin and serum amyloid A, while albumin and transferrin fall; fibrinogen raises the ESR"],
			["Lipofuscin and aging", "Lipofuscin is a yellow-brown wear-and-tear pigment of lipid peroxidation; normal aging also brings thymic involution with fewer naive T cells, lower GFR and presbycusis"],
			["Psammoma bodies", "Concentrically laminated calcified spherules in papillary thyroid carcinoma, papillary renal carcinoma, meningioma, somatostatinoma, mesothelioma and ovarian serous papillary cystadenocarcinoma"],
			["Free radical injury", "Free radicals damage membranes by lipid peroxidation, modify proteins and break DNA; sources include radiation, phase I drug metabolism, redox reactions, nitric oxide, transition metals via the Fenton reaction and the white cell oxidative burst, and defenses include catalase, superoxide dismutase, glutathione peroxidase and vitamins A, C and E"],
			["Red versus pale infarct", "Red infarcts occur with venous occlusion, in tissues with multiple blood supplies (liver, lung, intestine, testes) and after reperfusion; pale infarcts occur in solid organs with a single end-arterial supply such as heart and kidney"]
		]
	},
	{
		title: "Public health sciences",
		description: "Epidemiology, biostatistics, ethics and patient safety, from the Section II public health chapter.",
		cards: [
			["Case-control study", "Compares prior exposure in people with disease to people without it, retrospectively; the measure is the odds ratio"],
			["Cohort study", "Compares disease incidence in an exposed group with an unexposed group, prospectively or retrospectively; the measure is relative risk"],
			["Sensitivity", "TP / (TP + FN): the proportion of people with disease who test positive; a highly sensitive test that is negative rules out disease"],
			["Specificity", "TN / (TN + FP): the proportion of people without disease who test negative; a highly specific test that is positive rules in disease"],
			["PPV and prevalence", "PPV = TP / (TP + FP). It rises directly with prevalence while NPV falls; sensitivity and specificity are fixed properties of the test"],
			["Number needed to treat", "1 / absolute risk reduction; a lower NNT means a better treatment"],
			["Type I versus type II error", "Type I (alpha): concluding an effect exists when none does, a false positive. Type II (beta): failing to detect a real effect, a false negative; power = 1 - beta"],
			["Confounding versus effect modification", "Confounding: a third factor related to exposure and outcome distorts the association, which disappears after stratification. Effect modification: the association genuinely differs between subgroups and persists after stratification"],
			["Lead-time bias", "Earlier detection looks like longer survival although the disease course is unchanged; reduce it by measuring back-end survival"],
			["Length-time bias", "Screening preferentially detects slowly progressive disease; a randomized trial of screening versus no screening reduces it"],
			["Core ethical principles", "Autonomy, beneficence, nonmaleficence and justice"],
			["Capacity versus competency", "Capacity is determined by a physician for a specific decision; competency is a legal determination made by a judge"],
			["Informed consent", "Requires disclosure, understanding, capacity and voluntariness. Exceptions: waiver, legal incompetence, therapeutic privilege and emergency"],
			["Surrogate decision-makers", "Priority is spouse, then adult children, then parents, then adult siblings, then other relatives"],
			["SPIKES for breaking bad news", "Setting, Perception, Invitation, Knowledge, Emotions, Strategy"],
			["Never event versus sentinel event", "A never event is identifiable, serious and usually preventable; a sentinel event is a never event that causes death, permanent harm or severe temporary harm"],
			["Root cause analysis versus failure mode and effects analysis", "Root cause analysis is retrospective, after an event; failure mode and effects analysis is prospective, before a process is implemented"],
			["Positive and negative predictive value", "PPV = TP/(TP + FP) and NPV = TN/(TN + FN); test efficiency = (TP + TN)/(TP + FN + FP + TN)"]
		]
	},
	{
		title: "Lab values — blood and serum",
		description: "Serum chemistries and arterial blood gases from the study guide’s lab-values table, one card per test, in conventional and SI units.",
		cards: [
			["Normal serum ALT (GPT at 30 °C)", "10–40 U/L"],
			["Normal serum alkaline phosphatase", "25–100 U/L"],
			["Normal serum amylase", "25–125 U/L"],
			["Normal serum AST (GOT at 30 °C)", "12–38 U/L"],
			["Normal serum bilirubin, total // direct", "0.1–1.0 mg/dL total // 0.0–0.3 mg/dL direct (2–17 // 0–5 μmol/L)"],
			["Normal total serum calcium", "8.4–10.2 mg/dL (2.1–2.6 mmol/L)"],
			["Normal total serum cholesterol", "Recommended < 200 mg/dL (< 5.2 mmol/L)"],
			["Normal serum creatinine", "0.6–1.2 mg/dL (53–106 μmol/L)"],
			["Normal serum sodium (Na+)", "136–146 mEq/L (136–146 mmol/L)"],
			["Normal serum chloride (Cl-)", "95–105 mEq/L (95–105 mmol/L)"],
			["Normal serum potassium (K+)", "3.5–5.0 mEq/L (3.5–5.0 mmol/L)"],
			["Normal serum bicarbonate (HCO3-)", "22–28 mEq/L (22–28 mmol/L)"],
			["Normal serum magnesium (Mg2+)", "1.5–2 mEq/L (0.75–1.0 mmol/L)"],
			["Normal arterial PO2 on room air", "75–105 mm Hg (10.0–14.0 kPa)"],
			["Normal arterial PCO2 on room air", "33–45 mm Hg (4.4–5.9 kPa)"],
			["Normal arterial pH", "7.35–7.45 ([H+] 36–44 nmol/L)"],
			["Normal fasting serum glucose", "70–100 mg/dL (3.8–6.1 mmol/L)"],
			["Normal growth hormone on arginine stimulation", "Fasting < 5 ng/mL; provocative > 7 ng/mL (< 5 and > 7 μg/L)"],
			["Normal serum osmolality", "275–295 mOsmol/kg H2O"],
			["Normal serum inorganic phosphorus", "3.0–4.5 mg/dL (1.0–1.5 mmol/L)"],
			["Normal serum prolactin (hPRL)", "Male < 17 ng/mL; female < 25 ng/mL (< 17 and < 25 μg/L)"],
			["Normal total serum protein (recumbent)", "6.0–7.8 g/dL (60–78 g/L)"],
			["Normal serum albumin", "3.5–5.5 g/dL (35–55 g/L)"],
			["Normal serum globulins", "2.3–3.5 g/dL (23–35 g/L)"],
			["Normal TSH, serum or plasma", "0.4–4.0 μU/mL (0.4–4.0 mIU/L)"],
			["Normal serum BUN", "7–22 mg/dL (2.5–8.0 mmol/L)"],
			["Normal serum uric acid", "3.0–8.2 mg/dL (0.18–0.48 mmol/L)"]
		]
	},
	{
		title: "Lab values — hematologic",
		description: "Cell counts, red cell indices, coagulation times and the ESR from the study guide’s hematologic table, in conventional and SI units.",
		cards: [
			["Normal erythrocyte count", "Male 4.3–5.9 million/mm3; female 3.5–5.5 million/mm3 (x 10^12/L)"],
			["Normal erythrocyte sedimentation rate (Westergren)", "Male 0–15 mm/hr; female 0–20 mm/hr"],
			["Normal hematocrit", "Male 41–53%; female 36–46% (0.41–0.53; 0.36–0.46)"],
			["Normal blood hemoglobin", "Male 13.5–17.5 g/dL; female 12.0–16.0 g/dL (135–175; 120–160 g/L)"],
			["Normal plasma hemoglobin", "< 4 mg/dL (< 0.62 μmol/L)"],
			["Normal leukocyte count", "4,500–11,000/mm3 (4.5–11.0 x 10^9/L)"],
			["Normal segmented neutrophils", "54–62% (0.54–0.62)"],
			["Normal band forms", "3–5% (0.03–0.05)"],
			["Normal eosinophils", "1–3% (0.01–0.03)"],
			["Normal basophils", "0–0.75% (0–0.0075)"],
			["Normal lymphocytes", "25–33% (0.25–0.33)"],
			["Normal monocytes", "3–7% (0.03–0.07)"],
			["Normal mean corpuscular hemoglobin (MCH)", "25–35 pg/cell (0.39–0.54 fmol/cell)"],
			["Normal mean corpuscular hemoglobin concentration (MCHC)", "31–36% Hb/cell (4.8–5.6 mmol Hb/L)"],
			["Normal mean corpuscular volume (MCV)", "80–100 μm3 (80–100 fL)"],
			["Normal activated partial thromboplastin time (aPTT)", "25–40 sec"],
			["Normal platelet count", "150,000–400,000/mm3 (150–400 x 10^9/L)"],
			["Normal prothrombin time (PT)", "11–15 sec"],
			["Normal reticulocyte count", "0.5–1.5% of RBCs (0.005–0.015)"]
		]
	},
	{
		title: "Lab values — CSF, urine and other",
		description: "Cerebrospinal fluid, urine and body mass index reference values from the study guide’s tables, in conventional and SI units.",
		cards: [
			["Normal CSF cell count", "0–5/mm3 (0–5 x 10^6/L)"],
			["Normal CSF glucose", "40–70 mg/dL (2.2–3.9 mmol/L)"],
			["Normal CSF total protein", "< 40 mg/dL (< 0.40 g/L)"],
			["Normal urine creatinine clearance", "Male 97–137 mL/min; female 88–128 mL/min"],
			["Normal urine osmolality", "50–1200 mOsmol/kg H2O"],
			["Normal 24-hour urine total protein", "< 150 mg/24 hr (< 0.15 g/24 hr)"],
			["Normal adult body mass index", "19–25 kg/m2"]
		]
	},
	{
		title: "Cardiovascular",
		description: "Embryology, anatomy, physiology, pathology and pharmacology of the heart and vessels, from the Section III cardiovascular chapter.",
		cards: [
			["Fetal structures and their postnatal remnants", "Ductus arteriosus → ligamentum arteriosum; ductus venosus → ligamentum venosum; foramen ovale → fossa ovalis; umbilical vein → ligamentum teres hepatis; umbilical arteries → medial umbilical ligaments; allantois → urachus (median umbilical ligament)"],
			["Right-to-left congenital shunts (the 5 T’s)", "Truncus arteriosus (1 vessel), transposition of the great arteries (2 switched vessels), tricuspid atresia (3 = Tri), tetralogy of Fallot (4 = Tetra) and total anomalous pulmonary venous return; they cause early cyanosis and usually need urgent surgery and/or prostaglandins to keep the PDA open"],
			["Tetralogy of Fallot", "Pulmonary stenosis, right ventricular hypertrophy, ventricular septal defect and an overriding aorta (PROVe); squatting raises SVR and reduces the right-to-left shunt, and tet spells are triggered by crying, fever and exercise. Associated with 22q11 syndromes"],
			["Most common congenital cardiac anomaly", "Ventricular septal defect, usually in the membranous septum; smaller defects may self-resolve, while larger untreated ones cause Eisenmenger syndrome"],
			["Wide, fixed split S2", "Atrial septal defect, most often ostium secundum; O2 saturation rises in the RA, RV and pulmonary artery, and paradoxical emboli can occur"],
			["Continuous machine-like murmur at the left infraclavicular area", "Patent ductus arteriosus, often from congenital rubella or prematurity; indomethacin, ibuprofen or acetaminophen close it, while prostaglandins E1 and E2 keep it open"],
			["Coarctation of the aorta", "Juxtaductal narrowing associated with bicuspid aortic valve and Turner syndrome: upper-extremity hypertension, brachiofemoral delay, rib notching from collaterals, and risk of cerebral hemorrhage from berry aneurysms"],
			["Aortic stenosis murmur", "Crescendo-decrescendo systolic ejection murmur, loudest at the base and radiating to the carotids, with a soft S2 and pulsus parvus et tardus; symptoms are syncope, angina and dyspnea on exertion (SAD)"],
			["Mitral stenosis", "Opening snap followed by a delayed rumbling mid-to-late diastolic murmur, usually a late sequel of rheumatic fever; a shorter S2–OS interval means more severe stenosis"],
			["Aortic regurgitation", "Early diastolic, decrescendo, high-pitched blowing murmur at the base or left sternal border, with wide pulse pressure, pistol-shot femoral pulse and head bobbing; causes include bicuspid valve, endocarditis, aortic root dilation and rheumatic fever (BEAR)"],
			["Murmurs that change with preload", "Standing and Valsalva reduce LV volume and increase hypertrophic cardiomyopathy and the MVP click (which comes earlier); passive leg raise increases most murmurs but decreases HCM and delays the MVP click"],
			["S3 and S4 heart sounds", "S3 is early diastolic rapid filling, best at the apex in left lateral decubitus, with raised filling pressures (MR, AR, HF, thyrotoxicosis) though normal in children, athletes and pregnancy; S4 is the late diastolic atrial kick into a stiff, noncompliant ventricle such as hypertrophy"],
			["Ejection fraction", "EF = SV/EDV = (EDV − ESV)/EDV, normally 50%–70%; it indexes contractility, falling in systolic HF and usually normal in diastolic HF"],
			["Preload and afterload drugs", "Nitrates dilate veins and reduce preload; hydralazine reduces afterload; ACE inhibitors and ARBs reduce both"],
			["Shock types by skin and hemodynamics", "Hypovolemic: cold and clammy, low CVP and PCWP, low CO. Cardiogenic: high CVP and PCWP, low CO. Obstructive: high CVP, low PCWP, low CO. Distributive (early sepsis, anaphylaxis): warm and dry, low SVR with high CO"],
			["Cardiac tamponade", "Beck triad (hypotension, distended neck veins, distant heart sounds), pulsus paradoxus, low-voltage QRS or electrical alternans, and an absent y descent on JVP; diastolic pressures equalize across all four chambers"],
			["Atherosclerosis", "Cholesterol plaque in the tunica intima of elastic and large/medium muscular arteries; most common in abdominal aorta > coronary > popliteal > carotid > circle of Willis, and statins reduce LDL, plaque progression and rupture risk"],
			["Acute coronary syndrome management", "Unstable angina/NSTEMI: anticoagulation, aspirin plus an ADP receptor inhibitor, β-blocker, ACE inhibitor and statin, with nitroglycerin ± morphine for symptoms. STEMI adds reperfusion, with PCI preferred over fibrinolysis; a right ventricular infarct needs preload, so avoid nitroglycerin"],
			["Hypertrophic cardiomyopathy", "60%–70% are familial and autosomal dominant from sarcomeric mutations (β-myosin heavy chain, myosin-binding protein C), causing exertional syncope and sudden death in young athletes; S4, systolic murmur ± MR, and drugs that lower preload such as diuretics and vasodilators are avoided"],
			["Rheumatic fever", "Nonsuppurative consequence of pharyngeal group A streptococcal infection; rheumatic heart disease affects mitral > aortic >> tricuspid, with early regurgitation and late stenosis, Aschoff bodies, Anitschkow cells and raised ASO and anti-DNase B titers"],
			["Acute versus subacute infective endocarditis", "Acute: Staphylococcus aureus, large destructive vegetations on previously normal valves, rapid onset. Subacute: viridans streptococci, smaller vegetations on abnormal or diseased valves, gradual onset, often after dental procedures"],
			["Nitrates", "Release NO, raising cGMP and relaxing vascular smooth muscle, with veins dilated more than arteries so preload falls; used in angina, ACS and pulmonary edema, with reflex tachycardia, methemoglobinemia, hypotension, flushing and headache as adverse effects"],
			["Amiodarone toxicity", "Pulmonary fibrosis, hepatotoxicity, hypothyroidism or hyperthyroidism (40% iodine by weight), corneal deposits and blue-gray skin discoloration; it prolongs action potential duration, ERP and QT interval"],
			["Atrial fibrillation", "Irregularly irregular rhythm with no discrete P waves, usually from automatic foci near the pulmonary vein ostia; risk factors are hypertension, coronary disease, advanced age and atrial dilation, and stasis predisposes to thromboembolism"],
			["Wolff-Parkinson-White syndrome", "Most common ventricular preexcitation syndrome: an accessory bundle of Kent bypasses the AV node, partially depolarizing the ventricles early to give a delta wave, wide QRS and short PR interval"],
			["Aortic aneurysm", "Localized pathologic dilation of the aorta; thoracic aneurysms involve cystic medial degeneration and risk factors include hypertension, bicuspid aortic valve and Marfan syndrome, while abdominal or back pain suggests leaking, dissection or imminent rupture"],
			["Pericarditis pain", "The pericardium is innervated by the phrenic nerve, so inflammation can refer pain to the neck, arms and one or both shoulders, often the left"],
			["Starling equation", "Net filtration = (capillary pressure - interstitial pressure) - (oncotic pressure - interstitial oncotic pressure)"],
			["Cardiac output and the Fick principle", "CO = heart rate x stroke volume; CO = oxygen consumption / arteriovenous oxygen difference"],
			["Frank-Starling relationship", "Increasing preload (ventricular filling) increases stroke volume up to a point"]
		]
	},
	{
		title: "Endocrine",
		description: "Embryology, anatomy, physiology, pathology and pharmacology of the endocrine glands, from the Section III endocrine chapter.",
		cards: [
			["Thyroglossal duct cyst", "Anterior midline neck mass that moves with swallowing or tongue protrusion, from a persistent thyroglossal duct; the foramen cecum is its normal remnant, and the tongue (lingual thyroid) is the most common ectopic thyroid site"],
			["Anterior versus posterior pituitary", "Anterior (adenohypophysis) comes from oral ectoderm (Rathke pouch) and secretes FSH, LH, ACTH, TSH, prolactin and GH; posterior (neurohypophysis) is neuroectoderm and only stores and releases ADH and oxytocin made in the hypothalamus"],
			["Adrenal cortex zones", "GFR = salt, sugar, sex: glomerulosa makes aldosterone (angiotensin II), fasciculata cortisol (ACTH), reticularis androgens (ACTH); the medulla is neural crest chromaffin cells making epinephrine and norepinephrine"],
			["Hypothyroidism versus hyperthyroidism", "Hypo: cold intolerance, weight gain, dry cool skin, coarse hair, myxedema, constipation and bradycardia. Hyper: heat intolerance, weight loss, warm moist skin, fine hair, onycholysis, hyperdefecation and tachycardia"],
			["Hashimoto thyroiditis", "Most common cause of hypothyroidism in iodine-sufficient regions; moderately enlarged nontender gland, anti-TPO and antithyroglobulin antibodies, Hürthle cells with lymphoid germinal centers, HLA-DR3 association and higher risk of primary thyroid lymphoma"],
			["Graves disease findings", "TSI stimulates follicular cells: hyperthyroidism with exophthalmos and periorbital edema, lid lag and retraction, pretibial myxedema and onycholysis"],
			["Thyroid storm", "Untreated hyperthyroidism worsened by acute stress, with agitation, delirium, fever, diarrhea, coma and tachyarrhythmia; treat with the 4 P’s — propranolol, propylthiouracil, prednisolone and potassium iodide (Wolff-Chaikoff effect)"],
			["Papillary thyroid carcinoma", "Most common thyroid cancer: Orphan Annie nuclei with clearing, nuclear grooves and psammoma bodies; linked to RET/PTC rearrangements, BRAF mutations and childhood irradiation; spreads to lymph nodes but has a good prognosis"],
			["Follicular thyroid carcinoma", "Invades the tumor capsule and vasculature (unlike a follicular adenoma), spreads hematogenously, and is associated with RAS mutation and PAX8-PPAR-γ translocations; FNA cannot reliably distinguish it from adenoma"],
			["Medullary thyroid carcinoma", "From parafollicular C cells, secreting calcitonin with sheets of polygonal cells in an amyloid stroma that stains with Congo red; associated with MEN 2A and 2B (RET mutations)"],
			["Anaplastic thyroid carcinoma", "Older patients with a rapidly enlarging neck mass causing dyspnea, dysphagia and hoarseness; pleomorphic cells with frequent mitoses, often dedifferentiated from papillary or follicular cancer, and very poor prognosis"],
			["Primary hyperparathyroidism", "Usually adenoma or hyperplasia: hypercalcemia with hypophosphatemia, high PTH and high urinary cAMP; stones, bones, groans and psychiatric overtones, with osteitis fibrosa cystica and brown tumors"],
			["Diagnosing Cushing syndrome", "Screen with high 24-hour urine free cortisol, late-night salivary cortisol or failure to suppress on low-dose overnight dexamethasone; suppressed ACTH means an adrenal source, while high-dose dexamethasone suppresses Cushing disease but not ectopic ACTH"],
			["Addison disease", "Chronic primary adrenal insufficiency, usually autoimmune adrenalitis in high-income countries or TB in low-income countries: low cortisol with high ACTH and MSH causes hyperpigmentation, and aldosterone loss adds hyperkalemia; secondary and tertiary forms have neither"],
			["Primary hyperaldosteronism", "Bilateral adrenal hyperplasia or an adenoma (Conn syndrome): high aldosterone with low renin causes treatment-resistant hypertension"],
			["Pheochromocytoma", "Most common adrenal medulla tumor in adults, from chromaffin cells; rule of 10’s, episodic spells of hypertension, and α-blockade (phenoxybenzamine) must precede β-blockade to avoid hypertensive crisis"],
			["MEN syndromes", "MEN1: pituitary, pancreatic and parathyroid tumors (3 P’s). MEN2A: parathyroid hyperplasia, medullary thyroid carcinoma and pheochromocytoma. MEN2B: medullary thyroid carcinoma, pheochromocytoma and mucosal neuromas with marfanoid habitus"],
			["SIADH", "Euvolemic hyponatremia from excess ADH: concentrated urine with low serum osmolality; causes include CNS disease, ectopic ADH from small cell lung cancer, lung disease and drugs, and fluid restriction is first-line treatment"],
			["Diabetes insipidus", "Large volumes of dilute urine (specific gravity <1.006, osmolality usually <300 mOsm/kg): central from low ADH, nephrogenic from ADH resistance, or primary polydipsia from excessive water intake"],
			["Diagnosing diabetes mellitus", "HbA1c ≥6.5%, fasting plasma glucose ≥126 mg/dL after more than 8 hours, 2-hour plasma glucose ≥200 mg/dL on a 75-g oral glucose tolerance test, or random glucose ≥200 mg/dL with hyperglycemic symptoms"],
			["DKA versus hyperosmolar hyperglycemic state", "DKA: insulin deficiency with ketones (β-hydroxybutyrate > acetoacetate), Kussmaul respirations, abdominal pain and delirium, typically type 1. HHS: profound hyperglycemia with insulin present and ketones absent, usually older type 2 patients"],
			["Acromegaly", "Excess GH in adults from a pituitary adenoma: large furrowed tongue, frontal bossing, coarsening features, diaphoresis, hypertension and impaired glucose tolerance; diagnose with high IGF-1 and failure to suppress GH on oral glucose tolerance testing"],
			["21-hydroxylase deficiency", "Most common congenital adrenal hyperplasia: low cortisol and aldosterone with high renin, high 17-hydroxyprogesterone and excess androgens; presents in infancy with salt wasting or childhood with precocious puberty, and XX patients are virilized"],
			["Type 2 diabetes first-line drug", "Metformin improves insulin sensitivity and is first line; it causes GI upset and bloating and is not recommended in renal insufficiency"],
			["Thionamides", "Propylthiouracil and methimazole block thyroid peroxidase; PTU also blocks 5′-deiodinase and is used in the first trimester, methimazole in the second and third; adverse effects include rash, agranulocytosis, aplastic anemia and hepatotoxicity"],
			["Insulin preparations by duration", "Rapid acting with no lag: lispro, aspart, glulisine. Short acting: regular. Intermediate: NPH. Long acting: detemir, glargine. Very long acting: degludec"],
			["Regular insulin indications", "Preferred intravenously for diabetic ketoacidosis, for hyperkalemia alongside glucose to prevent hypoglycemia, and for stress hyperglycemia"],
			["Nerve at risk during thyroidectomy", "Recurrent laryngeal nerve: hoarseness from vocal cord paralysis; the external branch of the superior laryngeal nerve affects pitch"],
			["Embryologic origin of the adrenal medulla", "Neural crest cells (chromaffin cells); the adrenal cortex derives from mesoderm"],
			["Third pharyngeal pouch derivatives", "Inferior parathyroid glands and thymus"],
			["Fourth pharyngeal pouch derivatives", "Superior parathyroid glands and the ultimobranchial body, which gives parafollicular C cells"]
		]
	},
	{
		title: "Gastrointestinal",
		description: "Embryology, anatomy, physiology, pathology and pharmacology of the gut, liver and pancreas, from the Section III gastrointestinal chapter.",
		cards: [
			["Tongue innervation by pharyngeal arch", "Anterior two-thirds from arches 1 and 2: general sensation CN V3, taste CN VII. Posterior third from arches 3 and 4: sensation and taste mainly CN IX, extreme posterior CN X. Motor is CN XII except palatoglossus (CN X)"],
			["Blood supply and rotation of the gut", "Foregut (to the ampulla of Vater) is the celiac trunk, midgut (to the proximal two-thirds of the transverse colon) the SMA, hindgut the IMA; the midgut herniates in week 6 and returns in week 10, rotating 270° counterclockwise around the SMA"],
			["Gastroschisis versus omphalocele", "Gastroschisis: paraumbilical, right-sided, bowel not covered by peritoneum or amnion, no chromosomal association and good prognosis. Omphalocele: midline, covered by peritoneum and amnion, associated with trisomies 13 and 18 and Beckwith-Wiedemann syndrome"],
			["Esophageal atresia with tracheoesophageal fistula", "Most common form (85%): polyhydramnios, drooling, choking and vomiting with the first feed, a prominent gastric bubble on chest x-ray and failure to pass a nasogastric tube; associated with VACTERL, and pure atresia shows a gasless abdomen"],
			["Meckel diverticulum", "Rule of 2’s: twice as likely in males, 2 inches long, 2 feet from the ileocecal valve, 2% of people, usually in the first 2 years; a true diverticulum that may contain heterotopic gastric or pancreatic mucosa"],
			["Hirschsprung disease", "Aganglionosis of the distal colon from failed neural crest migration, with RET loss-of-function mutations: bilious emesis, abdominal distention and failure to pass meconium within 48 hours, a transition zone with dilated proximal colon, and higher risk with Down syndrome"],
			["Intussusception", "Telescoping of proximal bowel into distal bowel, usually at the ileocecal junction in infants; often after a viral infection or rotavirus vaccine (Peyer patch as lead point), with intermittent pain, currant-jelly stools, a sausage-shaped mass and a target sign; in adults a tumor is the lead point"],
			["Achalasia", "Failure of the lower esophageal sphincter to relax from degeneration of inhibitory NO/VIP neurons in the myenteric plexus: progressive dysphagia to solids and liquids, bird’s beak on barium swallow, high LES resting pressure and higher esophageal cancer risk; Chagas disease is a secondary cause"],
			["Barrett esophagus", "Specialized intestinal metaplasia, replacing nonkeratinized stratified squamous epithelium with nonciliated columnar epithelium and goblet cells in the distal esophagus from chronic GERD; raises the risk of esophageal adenocarcinoma"],
			["Esophageal cancer by location", "Squamous cell carcinoma in the upper two-thirds (alcohol, hot liquids, caustic strictures, smoking, achalasia, nitrosamine-rich foods) and adenocarcinoma in the lower third; progressive dysphagia from solids to liquids, and poor prognosis because the wall lacks a serosa"],
			["Gastric versus duodenal ulcer", "Gastric: pain worse with meals and weight loss, about 70% H pylori, from reduced mucosal protection, and carries cancer risk so margins are biopsied. Duodenal: pain better with meals and weight gain, about 90% H pylori, and is not routinely biopsied"],
			["Zollinger-Ellison syndrome", "Gastrinoma: gastrin is markedly raised and drives gastric acid secretion and gastric mucosal growth, causing severe peptic ulcer disease; gastrinomas are pancreatic endocrine tumors of MEN1"],
			["Crohn disease versus ulcerative colitis", "Crohn: any GI segment, usually terminal ileum and colon, skip lesions with rectal sparing, transmural inflammation with fistulas, cobblestone mucosa, creeping fat and noncaseating granulomas. UC: continuous colonic disease always involving the rectum, mucosal and submucosal only, friable mucosa, and loss of haustra giving a lead-pipe appearance"],
			["Celiac disease", "Autoimmune intolerance of gliadin in wheat, barley and rye, with HLA-DQ2/DQ8: distal duodenum and proximal jejunum malabsorption with steatorrhea, positive IgA anti-tissue transglutaminase and anti-endomysial antibodies, dermatitis herpetiformis, iron deficiency and reduced bone density; treat with a gluten-free diet"],
			["Colorectal cancer by side", "Right-sided (cecal, ascending): occult bleeding, iron deficiency anemia, weight loss and an exophytic mass. Left-sided (rectosigmoid): hematochezia, colicky pain and obstruction from a narrower lumen with decreased stool caliber"],
			["Acute pancreatitis", "Autodigestion by pancreatic enzymes, from I GET SMASHED causes; diagnose with 2 of 3: epigastric pain radiating to the back, amylase or lipase (lipase more specific) to 3× the upper limit of normal, or characteristic imaging; complications include pseudocyst"],
			["Cholelithiasis", "Cholesterol stones (80%, radiolucent with 10%–20% opaque) from obesity, estrogen therapy, multiparity and rapid weight loss; pigment stones (black radiopaque with hemolysis, brown radiolucent with infection)"],
			["Cirrhosis and portal hypertension", "Bridging fibrosis and regenerative nodules raise portal pressure, giving varices, ascites, splenomegaly, caput medusae, hepatic encephalopathy with asterixis, thrombocytopenia, gynecomastia and hepatorenal syndrome; ascitic SAAG ≥1.1 indicates portal hypertension"],
			["Hepatocellular carcinoma", "Most common primary malignant liver tumor in adults, arising with HBV (with or without cirrhosis) and any cause of cirrhosis; anorexia, jaundice and tender hepatomegaly, spreads hematogenously, screened with ultrasound and monitored with AFP"],
			["Hemochromatosis", "Autosomal recessive HFE mutation with low hepcidin and increased intestinal iron absorption: cirrhosis, diabetes and skin pigmentation (bronze diabetes) after age 40, with hemosiderin on Prussian blue stain"],
			["Wilson disease", "Copper accumulation with low ceruloplasmin, Kayser-Fleischer rings, hemolytic anemia and renal disease; treat with penicillamine or trientine, oral zinc, or liver transplant in acute liver failure"],
			["Primary sclerosing cholangitis", "Concentric onion-skin fibrosis of bile ducts with alternating strictures and beading on ERCP or MRCP, classically middle-aged men with ulcerative colitis, p-ANCA positive and raised IgM; risk of cholangiocarcinoma"],
			["Gastrin", "From G cells of the antrum and duodenum: raises gastric acid and motility and grows gastric mucosa; stimulated by distention, amino acids and vagal GRP, suppressed by pH below 1.5, and markedly raised in Zollinger-Ellison syndrome"],
			["Proton pump inhibitors", "Irreversibly inhibit parietal cell H+/K+-ATPase for peptic ulcer, GERD, Zollinger-Ellison syndrome and H pylori regimens; adverse effects include C difficile infection, pneumonia, acute interstitial nephritis, B12 malabsorption and low magnesium and calcium"],
			["Ondansetron", "5-HT3 antagonist acting centrally at the chemoreceptor trigger zone and peripherally on vagal stimulation, for chemotherapy, radiotherapy and postoperative nausea; causes headache, constipation, QT prolongation and serotonin syndrome"],
			["Octreotide", "Somatostatin analog that inhibits gastric acid, pancreatic and intestinal secretion, gallbladder contraction and insulin and glucagon release; used for acromegaly, carcinoid syndrome, VIPoma and variceal bleeding"],
			["Portal hypertension collaterals", "Raised portal pressure opens esophageal, gastric and rectal varices plus anterior abdominal wall collaterals (caput medusae); a transjugular intrahepatic portosystemic shunt relieves the pressure by shunting blood to the systemic circulation, bypassing the liver"],
			["Pancreatic adenocarcinoma", "Very aggressive ductal tumor, often metastatic at presentation with about a 1-year average survival; tumors in the pancreatic head cause obstructive jaundice, and CA 19-9 is the associated marker"],
			["Contents of the porta hepatis", "Portal triad: portal vein posterior, proper hepatic artery anteromedial and common bile duct anterolateral"]
		]
	},
	{
		title: "Hematology & oncology",
		description: "Embryology, anatomy, physiology, pathology and pharmacology of blood and tumors, from the Section III hematology and oncology chapter.",
		cards: [
			["Sites of fetal erythropoiesis", "Yolk sac at 3–8 weeks, liver from 6 weeks to birth, spleen at 10–28 weeks, and bone marrow from 18 weeks onward; fetal hemoglobin (α2γ2) binds 2,3-BPG less avidly than adult hemoglobin (α2β2), so it captures oxygen across the placenta"],
			["ABO versus Rh hemolytic disease of the newborn", "ABO: a type O mother with preexisting anti-A or anti-B IgG, so it can affect the firstborn and is usually mild jaundice within 24 hours. Rh: an Rh-negative mother sensitized during a first delivery, with anti-D IgG attacking later Rh-positive fetuses, causing hydrops fetalis and kernicterus"],
			["Causes of microcytic versus macrocytic anemia", "Microcytic (MCV < 80 fL): iron deficiency, thalassemia, anemia of chronic disease and lead poisoning. Macrocytic (MCV > 100 fL): megaloblastic from folate or vitamin B12 deficiency, plus nonmegaloblastic causes such as liver disease and alcohol overuse"],
			["Iron deficiency anemia", "Low iron with high TIBC, low ferritin, high free erythrocyte protoporphyrin and high RDW; microcytic and hypochromic, with fatigue, restless legs, pica, koilonychia, glossitis and Plummer-Vinson syndrome"],
			["Iron studies by condition", "Iron deficiency: low iron, high TIBC, low ferritin. Anemia of chronic disease: low iron, low TIBC, high ferritin. Hemochromatosis: high iron, low TIBC, high ferritin. Pregnancy or OCP use raises transferrin with normal ferritin"],
			["α-thalassemia", "α-globin gene deletions on chromosome 16 with target cells and often a high RBC count; one deletion is silent, two cause minor anemia, three cause HbH disease and four cause Hb Barts"],
			["Sickle cell disease", "HbS replaces glutamic acid with valine, so sickling occurs with low oxygen, acidosis or dehydration; Howell-Jolly bodies reflect functional hyposplenia, and electrophoresis shows AS in trait versus SS in disease"],
			["G6PD deficiency smear", "Bite cells (degmacytes), from splenic macrophages removing Heinz bodies from red cells"],
			["Megaloblastic anemia", "Macro-ovalocytes with hypersegmented neutrophils and a low reticulocyte index, from defective DNA synthesis in vitamin B12 or folate deficiency"],
			["Intravascular versus extravascular hemolysis", "Intravascular: low haptoglobin, schistocytes, hemoglobinuria, hemosiderinuria and urobilinogen, as with prosthetic valves, PNH or microangiopathic hemolysis. Extravascular: splenomegaly and spherocytes, as in hereditary spherocytosis or autoimmune hemolysis"],
			["Hodgkin lymphoma", "Reed-Sternberg cells with bilobed owl-eye nuclei, CD15+ and CD30+, on a background of B symptoms and contiguous nodal spread; nodular sclerosis is the most common subtype and lymphocyte-depleted the worst prognosis"],
			["Burkitt lymphoma", "t(8;14) translocating c-myc to the immunoglobulin heavy-chain locus, with a starry-sky pattern of tingible-body macrophages; associated with EBV, causing a jaw lesion in endemic African disease and pelvic or abdominal disease in sporadic form"],
			["Chronic lymphocytic leukemia", "Most common adult leukemia, in patients over 60: a CD20+, CD23+, CD5+ B-cell neoplasm with smudge cells, often asymptomatic, and Richter transformation to diffuse large B-cell lymphoma"],
			["Acute myeloid leukemia and APL", "Auer rods with myeloperoxidase-positive blasts, median onset 65 years, and leukostasis risk; APL carries t(15;17) PML-RARα, responds to all-trans retinoic acid and arsenic trioxide, and commonly presents with DIC"],
			["Chronic myeloid leukemia", "Philadelphia chromosome t(9;22) with BCR-ABL driving myeloid stem cell proliferation: mature and maturing granulocytes with basophilia and splenomegaly, which may transform to AML or ALL in blast crisis; treated with imatinib"],
			["Multiple myeloma", "Clonal plasma cells over 10% of marrow with CRAB: hyperCalcemia, Renal insufficiency, Anemia and lytic Bone lesions; rouleaux on smear, Bence Jones proteinuria that is negative on urine dipstick, and AL amyloidosis as a complication"],
			["von Willebrand disease", "Most common inherited bleeding disorder, usually autosomal dominant, with defective platelet-to-vWF adhesion causing menorrhagia and epistaxis; ristocetin aggregation fails, and treatment is vWF concentrate or desmopressin"],
			["Hemophilia A versus B", "Both X-linked recessive: hemophilia A is factor VIII deficiency and hemophilia B factor IX deficiency; hemophilia C is autosomal recessive factor XI deficiency"],
			["Immune thrombocytopenia", "Anti-GpIIb/IIIa antibodies cause splenic platelet destruction with a low platelet count and increased megakaryocytes on marrow biopsy; treat with glucocorticoids, IVIG, rituximab, TPO receptor agonists or splenectomy"],
			["Disseminated intravascular coagulation", "Widespread clotting factor activation causes thrombosis with consumption and then bleeding from puncture sites; causes include sepsis, trauma, obstetric complications, malignancy and acute pancreatitis, with schistocytes and raised fibrin degradation products"],
			["Tumor lysis syndrome", "Massive tumor cell lysis after starting treatment, most often in lymphomas and leukemias: hyperkalemia, hyperphosphatemia, hypocalcemia and hyperuricemia, causing arrhythmias, seizures and acute kidney injury"],
			["Vincristine versus vinblastine toxicity", "Vincristine causes neurotoxicity with axonal neuropathy and constipation or ileus; vinblastine causes myelosuppression"],
			["Anthracycline toxicity", "Doxorubicin and daunorubicin cause dilated cardiomyopathy that is often irreversible, prevented with dexrazoxane, plus myelosuppression"],
			["Cisplatin toxicity", "Nephrotoxicity (including Fanconi syndrome, prevented with amifostine), peripheral neuropathy and ototoxicity"],
			["Imatinib", "Inhibits BCR-ABL and other tyrosine kinases for CML, ALL and GISTs; adverse effects are myelosuppression, raised liver enzymes, edema and myalgias"],
			["Cyclophosphamide toxicity", "Hemorrhagic cystitis and bladder cancer, prevented with mesna, along with myelosuppression, SIADH and Fanconi syndrome (ifosfamide)"],
			["Heparin versus warfarin mechanism", "Heparin, LMWH and direct thrombin inhibitors act through antithrombin III, while warfarin inhibits vitamin K epoxide reductase to reduce the vitamin K-dependent factors II, VII, IX, X, protein C and protein S"]
		]
	},
	{
		title: "MSK, skin & connective tissue",
		description: "Anatomy, physiology, pathology, dermatology and pharmacology from both parts of the Section III musculoskeletal, skin and connective tissue chapter.",
		cards: [
			["Axillary nerve injury", "Fracture of the surgical neck of the humerus or anterior shoulder dislocation: flattened deltoid, loss of abduction beyond 15°, and lost sensation over the deltoid and lateral arm"],
			["Radial nerve injury", "Midshaft humeral fracture or axillary compression (crutch use, “Saturday night palsy”): wrist drop from loss of elbow, wrist and finger extension, with reduced grip strength"],
			["Median nerve injury", "Supracondylar fracture causes a proximal lesion, while carpal tunnel syndrome and wrist laceration cause a distal one: ape hand and hand of benediction, with loss of the LOAF muscles and sensation over the lateral 3½ fingers"],
			["Ulnar nerve injury", "Medial epicondyle fracture (proximal) or hook of hamate fracture (distal): ulnar claw on extension, with lost finger abduction and adduction, thumb adduction and sensation over the ulnar 1½ fingers"],
			["Erb versus Klumpke palsy", "Erb-Duchenne: upper trunk C5-C6 traction, arm hangs in the waiter’s tip position. Klumpke: lower trunk C8-T1 traction, claw hand with possible Horner syndrome"],
			["Osteoporosis", "Trabecular and cortical bone loss with normal mineralization and normal calcium and phosphate; diagnosed by DEXA T-score ≤ −2.5 or a fragility fracture, and treated with bisphosphonates, teriparatide, SERMs, denosumab or romosozumab"],
			["Osteopetrosis", "Thickened, dense bones that are prone to fracture, from defective osteoclast function"],
			["Osteoarthritis versus rheumatoid arthritis", "OA: mechanical cartilage loss with age, obesity and joint trauma, pain worse with use. RA: autoimmune pannus eroding cartilage and bone, in women with HLA-DR4, positive rheumatoid factor (80%) and more specific anti-CCP, with symmetric small-joint involvement"],
			["Gout crystals", "Needle-shaped, negatively birefringent monosodium urate crystals, with an asymmetric red swollen joint, classic podagra of the first MTP and tophi; serum uric acid may be normal during an attack"],
			["Gout drugs", "Acute: NSAIDs, glucocorticoids or colchicine, which stabilizes tubulin to impair neutrophil chemotaxis. Preventive: allopurinol or febuxostat inhibiting xanthine oxidase, probenecid blocking uric acid reabsorption, or pegloticase"],
			["Systemic lupus erythematosus", "Remitting autoimmune disease driven mainly by type III hypersensitivity, with early complement deficiency impairing immune complex clearance; malar rash sparing the nasolabial folds, joint pain and fever in a reproductive-age woman, plus Libman-Sacks endocarditis"],
			["Diffuse versus limited scleroderma", "Diffuse: widespread skin involvement with rapid progression and early visceral disease, anti-Scl-70. Limited: fingers and face only, with CREST (calcinosis, anti-centromere, Raynaud, esophageal dysmotility, sclerodactyly, telangiectasia) and a more benign course"],
			["Raynaud phenomenon", "Arteriolar vasospasm with cold or stress gives white (ischemia), then blue (hypoxia), then red (reperfusion) fingers and toes; primary Raynaud disease is idiopathic, secondary Raynaud syndrome occurs with SLE, mixed connective tissue disease or CREST, and calcium channel blockers treat it"],
			["Myasthenia gravis versus Lambert-Eaton", "MG: postsynaptic ACh receptor antibodies, fatigable weakness with ptosis and diplopia that worsens with use, normal reflexes, thymoma association, and pyridostigmine reverses symptoms. LEMS: presynaptic calcium channel antibodies with proximal weakness, autonomic symptoms, hyporeflexia, improvement with use, and small cell lung cancer"],
			["Dermatomyositis versus polymyositis", "Dermatomyositis adds Gottron papules, heliotrope eyelid edema, a shawl-and-face rash and mechanic’s hands, with perimysial CD4+ inflammation and a raised risk of occult malignancy. Polymyositis is symmetric proximal weakness with endomysial CD8+ inflammation"],
			["Ankylosing spondylitis", "Symmetric spine and sacroiliac inflammation progressing to ankylosis and bamboo spine, with uveitis and aortic regurgitation; more common in males aged 20–40, and costovertebral fusion can restrict breathing"],
			["Reactive arthritis", "Triad of conjunctivitis, urethritis and arthritis after infection with Shigella, Campylobacter, Salmonella, Chlamydia or Yersinia"],
			["Psoriasis", "Papules and plaques with silvery scale on knees and elbows: acanthosis with parakeratosis, Munro microabscesses, Auspitz sign, nail pitting and psoriatic arthritis"],
			["Pemphigus vulgaris versus bullous pemphigoid", "Pemphigus: IgG against desmoglein 3 ± 1, flaccid intraepidermal bullae with acantholysis, oral involvement and a positive Nikolsky sign. Bullous pemphigoid: IgG against hemidesmosomes, tense subepidermal blisters sparing oral mucosa with a negative Nikolsky sign"],
			["Atopic dermatitis", "Pruritic eruption with raised serum IgE, associated with ichthyosis vulgaris, asthma, allergic rhinitis and food allergy; facial in infancy and flexural in older children and adults"],
			["Basal cell carcinoma", "Most common skin cancer, on sun-exposed face: waxy pink pearly nodule with telangiectasias and rolled borders, locally invasive but rarely metastasizes"],
			["Squamous cell carcinoma", "Second most common skin cancer, associated with immunosuppression and actinic keratosis: keratin pearls on histology, with risk proportional to epithelial dysplasia"],
			["Melanoma", "ABCDe features (asymmetry, border irregularity, color variation, diameter, evolution), with Breslow depth predicting metastasis risk and S-100 as a marker; acral lentiginous melanoma is most prevalent in darker skin tones"],
			["TNF-α inhibitors", "Etanercept is a decoy receptor, while adalimumab and infliximab are monoclonal antibodies; used in rheumatoid arthritis, inflammatory bowel disease, ankylosing spondylitis and psoriasis, and they predispose to infection including reactivation of latent TB"],
			["Teriparatide", "Recombinant PTH analog that raises osteoblastic activity when given in pulses, growing more bone than antiresorptives; causes dizziness, tachycardia, transient hypercalcemia and muscle spasms"],
			["Psoriasis biologics", "Ustekinumab targets IL-12/IL-23, while ixekizumab and secukinumab target IL-17, brodalumab the IL-17 receptor, and guselkumab, risankizumab and tildrakizumab IL-23"],
			["Imiquimod", "Binds TLR-7 on macrophages, monocytes and dendritic cells to activate a topical antitumor immune response, used for anogenital warts and actinic keratosis; causes itching, burning and rash at the site"],
			["Nerve injured by a fibular neck fracture", "Common fibular (peroneal) nerve: foot drop, loss of dorsiflexion and eversion, sensory loss over the dorsum of the foot"]
		]
	},
	{
		title: "Neurology & special senses",
		description: "Embryology, anatomy, physiology, pathology, ophthalmology, otology and pharmacology from both parts of the Section III neurology and special senses chapter.",
		cards: [
			["Neural tube and neural crest derivatives", "Neural tube neuroepithelium makes CNS neurons and glia (astrocytes, oligodendrocytes, ependymal cells); neural crest makes PNS neurons and glia (dorsal root and autonomic ganglia, Schwann and satellite cells) plus the adrenal medulla; microglia come from mesoderm"],
			["Diagnosing neural tube defects", "Failure of closure by week 4, associated with maternal folate deficiency and teratogens such as valproate and carbamazepine; detected by ultrasound, maternal serum AFP and amniotic fluid acetylcholinesterase, which rises in open defects"],
			["Spina bifida spectrum", "Occulta: posterior arch fails to fuse with no herniation and a hair tuft or dimple. Meningocele: meninges only. Myelomeningocele: meninges plus neural tissue. Myeloschisis: exposed unfused neural tissue"],
			["Chiari I versus Chiari II", "Chiari I: cerebellar tonsils displaced through the foramen magnum, usually silent until adulthood, then headaches and cerebellar signs, with syringomyelia. Chiari II: cerebellum and medulla displaced with noncommunicating hydrocephalus, presenting early with dysphagia, stridor and apnea"],
			["Syringomyelia", "Fluid-filled cavity in the spinal cord damaging the crossing spinothalamic fibers first: cape-like loss of pain and temperature over both upper extremities with light touch preserved, later lower motor neuron weakness and spasticity as it expands"],
			["Middle cerebral artery stroke", "Contralateral paralysis and sensory loss of the lower face and upper limb, with aphasia if the dominant hemisphere is affected and hemineglect if the nondominant side is affected"],
			["Anterior cerebral artery stroke", "Contralateral paralysis and sensory loss of the lower limb, with urinary incontinence"],
			["Posterior cerebral artery stroke", "Contralateral hemianopia with macular sparing; alexia without agraphia when the dominant hemisphere and splenium are involved, and prosopagnosia with nondominant lesions"],
			["Wallenberg syndrome", "Lateral medullary infarct from PICA occlusion: dysphagia, hoarseness, reduced gag, hiccups, vertigo and nystagmus, crossed pain and temperature loss (ipsilateral face, contralateral body), ipsilateral Horner syndrome and ataxia"],
			["Weber syndrome", "Midbrain infarct from paramedian PCA branches: ipsilateral CN III palsy with contralateral hemiplegia"],
			["Brown-Séquard syndrome", "Cord hemisection: ipsilateral loss of all sensation at the level, lower motor neuron signs at the level and upper motor neuron signs below it, ipsilateral loss of proprioception, vibration and fine touch, and contralateral loss of pain, temperature and crude touch below the lesion"],
			["Multiple sclerosis", "Autoimmune CNS demyelination in females aged 20–40, more common farther from the equator: optic neuritis with a relative afferent pupillary defect, brainstem and cerebellar signs, internuclear ophthalmoplegia and pyramidal tract findings"],
			["Internuclear ophthalmoplegia", "Medial longitudinal fasciculus lesion: impaired adduction of the ipsilateral eye with nystagmus of the contralateral abducting eye, classically in multiple sclerosis"],
			["Wernicke-Korsakoff syndrome", "Bilateral mammillary body lesions from thiamine deficiency, with confusion, ophthalmoplegia and ataxia, then amnesia"],
			["Parkinson disease", "TRAP: resting pill-rolling tremor, cogwheel rigidity, bradykinesia with shuffling gait and micrographia, and postural instability; affected neurons contain Lewy bodies of α-synuclein, and dementia is usually late"],
			["Huntington disease", "Autosomal dominant CAG repeat expansion in HTT on chromosome 4 with loss of GABAergic striatal neurons: chorea, athetosis, aggression, depression and dementia at age 30–50, caudate and putamen atrophy, and anticipation"],
			["Amyotrophic lateral sclerosis", "Combined upper and lower motor neuron degeneration: flaccid weakness, fasciculations and atrophy with bulbar palsy alongside spasticity, hyperreflexia and clonus; familial cases may involve SOD1"],
			["Subarachnoid hemorrhage", "Trauma or rupture of a saccular aneurysm or AVM: sudden “worst headache of my life,” bloody or xanthochromic CSF, vasospasm 3–10 days later, and nimodipine to improve neurologic outcome"],
			["Migraine", "Unilateral pulsating headache lasting 4–72 hours with nausea, photophobia or phonophobia and possible aura; treat acutely with NSAIDs, triptans or dihydroergotamine, and prevent with β-blockers, amitriptyline, topiramate or valproate"],
			["Glioblastoma", "Common highly malignant primary brain tumor of astrocytes with about a 1-year median survival, crossing the corpus callosum as a butterfly glioma, with EGFR amplification and pseudopalisading cells around necrosis"],
			["Meningioma", "Common benign extra-axial tumor of arachnoid cells, more common in females, with a dural tail and whorled spindle cells with psammoma bodies; may cause seizures or focal signs"],
			["Glaucoma", "Optic neuropathy with progressive peripheral-to-central vision loss and optic disc cupping, usually from raised intraocular pressure; open-angle is most common in the US, and treatment lowers pressure"],
			["Cataract", "Painless, often bilateral lens opacification with glare, loss of the red reflex and worse night vision; risk factors include age, smoking, glucocorticoids, diabetes, galactosemia, rubella and trisomies 13, 18 and 21"],
			["Papilledema", "Bilateral optic disc swelling from raised intracranial pressure impairing axoplasmic flow, seen on funduscopy as an elevated disc with blurred margins"],
			["Benign paroxysmal positional vertigo", "Semicircular canal debris causing episodes of vertigo lasting under a minute, provoked by head movement; diagnosed with the Dix-Hallpike maneuver and treated with the Epley maneuver"],
			["Ménière disease", "Endolymphatic hydrops of the inner ear causing episodic vertigo"],
			["Levodopa/carbidopa", "Levodopa crosses the blood-brain barrier for conversion to dopamine, while carbidopa blocks peripheral DOPA decarboxylase to raise central levodopa and reduce peripheral nausea and vomiting"],
			["Valproate", "Broad-spectrum anticonvulsant blocking Na+ and Ca2+ channels and GABA transaminase; causes sedation, weight gain, hair loss, hepatotoxicity, pancreatitis and the highest teratogenic risk of the anticonvulsants"],
			["Frontal eye fields", "A lesion drives the eyes toward the side of the brain lesion, away from the hemiplegia, as seen in a middle cerebral artery stroke"],
			["Gerstmann syndrome", "Dominant parietal cortex lesion causing agraphia, acalculia, finger agnosia and left-right disorientation"],
			["Klüver-Bucy syndrome", "Bilateral amygdala lesions with disinhibition, hyperphagia, hypersexuality and hyperorality, seen in HSV-1 encephalitis"],
			["Parinaud syndrome", "Dorsal midbrain lesion, often from a pineal gland tumor, with impaired upward gaze"],
			["Epidural versus subdural hematoma", "Epidural: biconvex (lens-shaped) collection that does not cross suture lines. Subdural: crescent-shaped collection that crosses suture lines and can cause midline shift"],
			["Main determinant of resting membrane potential", "Potassium permeability; the Na+/K+ ATPase maintains the gradients that set it"],
			["Structure passing through the foramen ovale", "Mandibular division of the trigeminal nerve (V3), plus the lesser petrosal nerve and accessory meningeal artery"]
		]
	},
	{
		title: "Psychiatry",
		description: "Psychology, psychopathology and psychopharmacology from the Section III psychiatry chapter, focused on DSM criteria and drug toxidromes.",
		cards: [
			["Classical versus operant conditioning", "Classical: a natural response is elicited by a learned stimulus paired with an unconditioned one, as in Pavlov’s dogs, and usually involves involuntary responses. Operant: a voluntary action is followed by reward or punishment, as in Skinner’s quadrants of reinforcement and punishment"],
			["Major depressive disorder", "Recurrent episodes of at least 2 weeks with 5 or more of 9 symptoms including depressed mood or anhedonia (irritability in children): SIG E CAPS — sleep, interest, guilt, energy, concentration, appetite, psychomotor change, suicidal ideation. Screen for prior mania or hypomania"],
			["Bipolar I versus bipolar II", "Bipolar I requires at least one manic episode, with psychosis possible during mania or depression. Bipolar II requires hypomania plus a major depressive episode, with psychosis possible only during depression"],
			["Schizophrenia symptoms", "A chronic illness with profound functional impairment: positive symptoms (hallucinations, delusions, disorganized speech, bizarre behavior), negative symptoms (blunted affect, apathy, anhedonia, alogia, asociality) and cognitive symptoms"],
			["Schizoaffective disorder", "Psychosis overlaps with mood episodes but must also occur on its own for more than 2 weeks, unlike bipolar disorder or major depression with psychotic features"],
			["Generalized anxiety disorder", "Excessive worry about daily life on most days for 6 months or more with 3 or more CRIMES (concentration, restlessness, irritability, muscle tension, energy, sleep); treat with CBT, SSRIs or SNRIs first line"],
			["Obsessive-compulsive disorder", "Obsessions and/or compulsions that are egodystonic, unlike obsessive-compulsive personality disorder; associated with tic disorders, and treated with CBT plus SSRIs, with clomipramine or venlafaxine second line"],
			["Post-traumatic stress disorder", "Exposure to a life-threatening event followed by persistent Hyperarousal, Avoidance, intrusive Re-experiencing and changes in cognition or mood (HARD), lasting more than 1 month with impairment; CBT is first line"],
			["Anorexia nervosa", "Intense fear of weight gain with body image distortion and restriction to a BMI below 18.5: bradycardia, hypotension, hypothermia, hypothyroidism, osteoporosis, lanugo and amenorrhea from low leptin driving down GnRH, LH, FSH and estrogen; treat with nutritional rehabilitation, psychotherapy and olanzapine"],
			["Bulimia nervosa", "Weekly binge eating with compensatory purging for at least 3 months at a normal or slightly high BMI, with parotid hypertrophy, enamel erosion, Mallory-Weiss tears, hypokalemia and hypochloremia with metabolic alkalosis, and dorsal hand calluses"],
			["Typical versus atypical antipsychotics", "Typicals treat mainly positive symptoms; atypicals treat positive and negative symptoms. Both cause anti-HAM effects (antihistaminic sedation, anti-α1 orthostatic hypotension, antimuscarinic dry mouth and constipation), metabolic effects and hyperprolactinemia; clozapine is for treatment-resistant illness or persistent suicidality"],
			["Neuroleptic malignant syndrome", "Antipsychotic reaction with malignant FEVER: myoglobinuria, Fever, Encephalopathy, unstable Vitals, raised Enzymes such as CK and lead-pipe Rigidity; stop the drug and treat with dantrolene, dopaminergic agents or benzodiazepines"],
			["Lithium toxicity", "Narrow therapeutic window, precipitated by raised dose, reduced renal clearance and ACE inhibitors, thiazides or NSAIDs: nausea, vomiting, slurred speech, hyperreflexia, seizures, ataxia and nephrogenic diabetes insipidus; stop lithium, hydrate with isotonic saline and consider hemodialysis"],
			["Delirium tremens", "Alcohol withdrawal 2–4 days after the last drink, classically in a hospitalized patient who cannot drink, with autonomic instability and delirium"],
			["Panic disorder", "Recurrent attacks of intense fear peaking within 10 minutes with 4 or more symptoms such as palpitations, paresthesias, depersonalization, nausea, fear of dying or losing control, and lightheadedness; treat with CBT and SSRIs"],
			["Social anxiety disorder", "Exaggerated fear of embarrassment in social situations such as public speaking or using public restrooms; treat with CBT and SSRIs or SNRIs, with β-blockers or benzodiazepines as needed for performance-only anxiety"],
			["Agoraphobia", "Irrational fear and avoidance of crowds, transport, open or closed spaces and being outside home alone, driven by the concern that help or escape may be unavailable; associated with panic disorder and treated with CBT and SSRIs"],
			["Conversion disorder", "Unexplained loss of sensory or motor function such as psychogenic seizures, paralysis, blindness or mutism after an acute stressor, sometimes with la belle indifférence; more common in females, adolescents and young adults"],
			["Illness anxiety disorder", "Preoccupation with having or acquiring a serious illness despite medical evaluation and reassurance, with minimal to no somatic symptoms"],
			["Malingering, factitious disorder and somatic symptom disorders", "Malingering: intentional symptoms for external gain. Factitious disorder: intentional symptoms for the sick role. Somatic symptom disorders: physical symptoms that are not intentionally produced, with unconscious motivation"],
			["Cluster A personality disorders", "Paranoid: pervasive distrust and hypervigilance. Schizoid: social withdrawal, limited emotion and indifference to others. Schizotypal: eccentric appearance, odd beliefs or magical thinking and interpersonal awkwardness, on the schizophrenia spectrum"],
			["Cluster B personality disorders", "Borderline: instability, emptiness, suicidality and splitting, treated with dialectical behavior therapy. Histrionic: attention-seeking, dramatic and sexually provocative. Narcissistic: grandiosity, entitlement and fragile self-esteem that reacts to criticism with rage"],
			["ADHD", "Inattention and hyperactivity-impulsivity impairing function; treat with stimulants such as methylphenidate plus behavioral therapy, with atomoxetine or α2-agonists such as clonidine and guanfacine as alternatives"],
			["Autism spectrum disorder", "Onset in early childhood with social and communication deficits plus repetitive, ritualized behavior and restricted interests; more common in males, associated with increased head or brain size, and may coexist with intellectual disability or savant skills"],
			["Tourette syndrome", "Onset before 18 of sudden, recurrent, nonrhythmic motor and vocal tics lasting more than a year, sometimes with coprolalia; associated with OCD and ADHD, and intractable cases may need tetrabenazine, antipsychotics or α2-agonists"],
			["Serotonin syndrome", "Excess serotonergic activity from MAO inhibitors, SSRIs, SNRIs, TCAs, tramadol, ondansetron, triptans, linezolid or MDMA, producing the 3 A’s with neuromuscular hyperactivity such as clonus, hyperreflexia, hypertonia and tremor"],
			["Opioid intoxication and withdrawal", "Intoxication: pinpoint pupils, reduced GI motility, respiratory and CNS depression and euphoria, the most common cause of drug overdose death, reversed with naloxone. Withdrawal: mydriasis, diarrhea, rhinorrhea, yawning and flu-like symptoms"],
			["Alcohol use disorder", "Complications include thiamine deficiency, alcoholic cirrhosis and hepatitis, pancreatitis, peripheral neuropathy and testicular atrophy; treat with naltrexone (avoid in liver failure), acamprosate (contraindicated in renal failure) or disulfiram"],
			["Delirium", "Acute waxing and waning consciousness with reduced attention and arousal, disorganized thinking, often visual hallucinations, illusions and sleep-wake disturbance; reversible and usually secondary to another illness"],
			["Dementia versus delirium", "Dementia is a chronic, progressive cognitive decline with normal level of consciousness, whereas delirium is acute, fluctuating and reversible with impaired attention and arousal"]
		]
	},
	{
		title: "Renal",
		description: "Embryology, anatomy, physiology, pathology and pharmacology of the kidney from the Section III renal chapter.",
		cards: [
			["Kidney embryology", "Pronephros degenerates, mesonephros is the interim kidney in the first trimester (its duct persists as the Wolffian duct in males), and the metanephros is permanent from week 5 with nephrogenesis complete by week 36; the ureteric bud forms ureters, pelves, calyces and collecting ducts, while metanephric mesenchyme forms glomerulus to distal tubule"],
			["Most common cause of prenatal hydronephrosis", "Ureteropelvic junction obstruction, because the last part of the ureter fails to canalize fully; it can be unilateral or bilateral"],
			["Proximal tubule reabsorption", "Reabsorbs all glucose and amino acids plus most bicarbonate, sodium, chloride, phosphate, potassium, water and uric acid isotonically; angiotensin II stimulates Na+/H+ exchange and PTH inhibits phosphate reabsorption"],
			["Loop diuretic site and effect", "The thick ascending limb reabsorbs Na+, K+ and Cl− and drives paracellular Mg2+ and Ca2+ reabsorption, so loop diuretics cause hypomagnesemia and hypocalcemia as well as hypokalemia"],
			["Thiazide site and effect", "The distal convoluted tubule reabsorbs NaCl and Ca2+ under PTH, so thiazides cause hypocalciuria and are used for calcium stones"],
			["Anion gap metabolic acidosis", "Anion gap = Na+ − (Cl− + HCO3−), with causes remembered as GOLDMARK: glycols, oxoproline, L-lactate, D-lactate, methanol, aspirin, renal failure and ketones"],
			["Nephritic versus nephrotic syndrome", "Nephritic: glomerular inflammation with dysmorphic RBCs, RBC casts, oliguria, azotemia and hypertension, with proteinuria usually under 3.5 g/day. Nephrotic: podocyte damage with proteinuria over 3.5 g/day, edema, hypoalbuminemia, hyperlipidemia and fatty casts"],
			["Complications of nephrotic syndrome", "Hypercoagulability with renal vein thrombosis from urinary antithrombin loss, and infection from urinary IgG loss"],
			["Urine casts", "RBC casts in glomerulonephritis, granular muddy-brown casts in acute tubular necrosis, fatty casts with a Maltese cross in nephrotic syndrome, waxy casts in end-stage kidney disease and hyaline casts as a nonspecific finding"],
			["Indications for dialysis in AKI", "AEIOU: Acidosis, Electrolyte abnormalities such as hyperkalemia, Intoxication such as lithium, fluid Overload and Uremia"],
			["Autosomal dominant polycystic kidney disease", "Bilateral enlarged cystic kidneys causing flank pain, hematuria, hypertension and urinary infection, with progressive renal failure in about 50%; PKD1 on chromosome 16 causes 85% of cases and PKD2 on chromosome 4 the rest"],
			["Renal cell carcinoma", "Clear cells of proximal tubule origin: the classic triad of flank pain, palpable mass and hematuria, plus anemia or secondary polycythemia; it invades the renal vein (left-sided disease can cause a varicocele) and metastasizes to lung, bone and liver"],
			["Calcium oxalate stones", "Most common stones (about 80% of all stones are calcium): radiopaque and envelope or dumbbell shaped, associated with ethylene glycol, vitamin C overuse, hypocitraturia and malabsorption; treat with thiazides, citrate and a low-sodium diet"],
			["Radiolucent stones", "Cystine and uric acid stones are radiolucent on x-ray but hyperdense on CT; encourage fluid intake"],
			["Renal artery stenosis", "Reduced renal perfusion drives RAAS-mediated hypertension that can be severe or refractory, with flash pulmonary edema and an epigastric or flank bruit; ACE inhibitors and ARBs risk worsening renal function"],
			["Renal osteodystrophy", "Failing kidneys retain phosphate, which binds calcium and lowers serum calcium, while low 1,25-(OH)2 vitamin D reduces intestinal calcium absorption, causing subperiosteal bone thinning"],
			["Fanconi syndrome", "Generalized proximal tubule reabsorption defect with urinary loss of amino acids, glucose, bicarbonate and phosphate: proximal renal tubular acidosis, hypophosphatemia and hypokalemia"],
			["Loop diuretic adverse effects", "Ototoxicity, hypokalemia, hypomagnesemia, hypocalcemia, dehydration, sulfa allergy, metabolic alkalosis, interstitial nephritis and gout"],
			["Potassium-sparing diuretics", "Spironolactone and eplerenone block aldosterone, while amiloride and triamterene block the collecting duct sodium channel; they cause hyperkalemia and metabolic acidosis, and spironolactone adds gynecomastia and antiandrogen effects"],
			["Acetazolamide", "Carbonic anhydrase inhibitor acting in the proximal tubule, where bicarbonate reabsorption is blocked"],
			["Wilms tumor", "Also called nephroblastoma: the most common renal malignancy of early childhood, at ages 2–4, with a large palpable unilateral flank mass, hematuria and possible hypertension, linked to WT1 or WT2 loss of function"],
			["Determinants of GFR", "GFR = filtration coefficient (Kf) x net filtration pressure; angiotensin II constricts the efferent arteriole to preserve GFR"],
			["Hormone that drives sodium reabsorption in the collecting duct", "Aldosterone: increases ENaC and basolateral Na+/K+ ATPase activity"],
			["Site and receptor of ADH action", "Collecting duct V2 receptors: cAMP rises and aquaporin-2 inserts into the apical membrane"],
			["Renal threshold for glucose", "About 200 mg/dL, with transport maximum around 375 mg/dL; glucose appears in urine above the threshold"],
			["Main extracellular buffer", "Bicarbonate: pH = 6.1 + log([HCO3-] / (0.03 x PaCO2))"],
			["Substance whose clearance measures GFR", "Inulin: freely filtered and neither secreted nor reabsorbed"],
			["Substance whose clearance measures effective renal plasma flow", "PAH (para-aminohippurate): filtered and avidly secreted"]
		]
	},
	{
		title: "Reproductive",
		description: "Embryology, anatomy, physiology, pathology and pharmacology of the reproductive system from the Section III reproductive chapter.",
		cards: [
			["Gonadal venous drainage", "The right ovary and testis drain through the right gonadal vein into the IVC, while the left drains through the left gonadal vein into the left renal vein"],
			["Spermatogenesis", "Begins at puberty from spermatogonia in the seminiferous tubules and takes 2 months, producing spermatids that undergo spermiogenesis to become spermatozoa; tail mobility is impaired in ciliary dyskinesia and Kartagener syndrome"],
			["Estrogen effects", "Growth of the follicle and endometrial proliferation, upregulation of estrogen, LH and progesterone receptors, feedback inhibition of FSH and LH then the LH surge, raised SHBG, higher HDL and lower LDL; in pregnancy estriol rises 1000-fold and indicates fetal well-being"],
			["Menopause", "Amenorrhea for 12 months from age-linked loss of ovarian follicles, average onset 51 years and earlier in smokers; FSH rises markedly and estrone comes from peripheral conversion of androgens, so androgens rise and can cause hirsutism"],
			["Polycystic ovary syndrome", "Raised LH:FSH with excess theca-cell androgens and arrested follicular maturation causing unruptured cysts and anovulation; diagnosed by 2 of cystic ovaries, oligo-ovulation or anovulation, and hyperandrogenism"],
			["Endometriosis", "Endometrial tissue outside the uterus, from retrograde menses, lymphatics, blood vessels or metaplasia: dysmenorrhea, dyspareunia, infertility and abnormal uterine bleeding, with a usually normal exam"],
			["Gynecologic cancer incidence and prognosis", "US incidence is endometrial > ovarian > cervical, but cervical cancer is more common worldwide without screening or HPV vaccination; prognosis is best for cervical, then endometrial, worst for ovarian"],
			["Ectopic pregnancy", "Implantation outside the uterus, most often in the ampulla of the fallopian tube, with risk from tubal scarring after PID or surgery, previous ectopic, IUD or IVF; presents with first-trimester bleeding and lower abdominal pain and is often mistaken for appendicitis"],
			["Preeclampsia", "New-onset hypertension with proteinuria or end-organ dysfunction after 20 weeks (before 20 weeks suggests molar pregnancy), from abnormal placental spiral arteries causing endothelial dysfunction and ischemia; risk factors include prior preeclampsia, multifetal gestation, nulliparity, chronic hypertension and diabetes"],
			["Causes of delayed puberty", "Hypergonadotropic hypogonadism from Klinefelter syndrome, Turner syndrome or gonadal injury, versus hypogonadotropic hypogonadism from constitutional delay, Kallmann syndrome or CNS lesions; absent secondary sex characteristics by 13 years in females and 14 in males"],
			["Breastfeeding benefits", "Lowers the mother’s risk of breast and ovarian cancer and supports bonding; exclusively breastfed infants need vitamin D and possibly iron supplementation"],
			["Ethinyl estradiol", "Binds estrogen receptors for hypogonadism or ovarian failure, contraception combined with a progestin, and postmenopausal hormone therapy for under 5 years to limit adverse effects; without progesterone it raises endometrial cancer risk"],
			["Degarelix", "GnRH antagonist used in prostate cancer that, unlike agonists, causes no start-up flare; adverse effects are hot flashes and liver toxicity"],
			["Tanner staging", "Thelarche (breast bud) in females and testicular enlargement in males are the first signs; pubarche follows, then coarsening of pubic hair and growth of breasts, penis and testes through stages III to V"],
			["Gubernaculum remnants", "The gubernaculum anchors the testes in the scrotum and becomes the ovarian ligament and round ligament of the uterus in females; the processus vaginalis forms the tunica vaginalis, and a patent processus vaginalis causes a hydrocele"],
			["Causes of anovulation", "PCOS is the most common cause, followed by primary ovarian insufficiency, hypogonadotropic hypogonadism and hyperprolactinemia; anovulation is normal in pregnancy, breastfeeding and near menarche or menopause"],
			["Placenta accreta spectrum", "Abnormal trophoblast invasion into the uterine wall, from prior cesarean delivery or uterine surgery, placenta previa, older maternal age and multiparity; accreta, increta and percreta differ by depth of invasion"],
			["Hydatidiform mole", "Cystic swelling of chorionic villi with trophoblast proliferation, presenting with vaginal bleeding, emesis, uterine enlargement beyond dates and pelvic pressure, with hCG-mediated hyperthyroidism, theca lutein cysts and hyperemesis gravidarum"],
			["Progestins", "Bind progesterone receptors to limit endometrial growth and vascularization and thicken cervical mucus; used for contraception (pill, IUD, implant, depot), endometrial cancer and abnormal uterine bleeding"],
			["Bartholin cyst", "Blockage of the Bartholin gland duct causes fluid accumulation and a cyst in the vulva, which may become an abscess"],
			["Relationship of the ureter to the uterine artery", "The ureter passes under the uterine artery about 2 cm lateral to the cervix, so it is at risk during hysterectomy"]
		]
	},
	{
		title: "Respiratory",
		description: "Embryology, anatomy, physiology, pathology and pharmacology of the lungs from the Section III respiratory chapter.",
		cards: [
			["Lung compliance", "Change in lung volume for a change in pressure, inversely proportional to wall stiffness and increased by surfactant; compliance rises in emphysema and aging and falls in pulmonary fibrosis, pneumonia, ARDS and pulmonary edema"],
			["Causes of hypoxemia by mechanism", "Hypoventilation (opioid overdose, obesity hypoventilation, neuromuscular weakness), diffusion limitation (fibrosis), V/Q mismatch (pulmonary edema, pulmonary embolism) and right-to-left shunt, the extreme of mismatch, where deoxygenated blood bypasses ventilated alveoli"],
			["Obstructive versus restrictive lung disease", "Obstructive: reduced FEV1/FVC with air trapping and raised RV, FRC and TLC, including COPD, asthma and bronchiectasis. Restrictive: reduced lung volumes from interstitial disease"],
			["Chronic bronchitis", "Productive cough for at least 3 months in 2 consecutive years, part of COPD alongside emphysema; exacerbations are often triggered by viral or bacterial upper respiratory infection"],
			["Emphysema and α1-antitrypsin", "Elastase activity outweighs antiprotease defenses, destroying elastic fibers and alveoli; deficiency or absence of α1-antitrypsin, the antiprotease that inhibits neutrophil elastase, leaves elastase unopposed"],
			["Asthma", "Intermittent dyspnea, cough, wheezing and tachypnea triggered by allergens, viral infection, exercise or stress, associated with atopy; aspirin-exacerbated respiratory disease is asthma with nasal polyps and COX-inhibitor sensitivity (Samter triad)"],
			["Lobar versus bronchopneumonia", "Lobar: intra-alveolar exudate consolidating a lobe, most often Streptococcus pneumoniae, Legionella or Klebsiella. Bronchopneumonia: patchy acute inflammation spreading from bronchioles into adjacent alveoli"],
			["Small cell lung carcinoma", "Central, undifferentiated and very aggressive tumor of neuroendocrine Kulchitsky cells with chromogranin A, neuron-specific enolase and synaptophysin positivity, myc amplification and paraneoplastic syndromes such as Lambert-Eaton, Cushing syndrome and SIADH"],
			["Lung adenocarcinoma", "Peripheral and the most common primary lung cancer, most common in people who do not smoke and more common in females; KRAS, EGFR and ALK mutations, with hypertrophic osteoarthropathy and clubbing"],
			["Squamous cell lung carcinoma", "Central hilar mass arising from a bronchus with cavitation, linked to cigarettes and hypercalcemia from PTHrP; keratin pearls and intercellular bridges on histology"],
			["Large cell lung carcinoma", "Peripheral, highly anaplastic tumor strongly associated with tobacco smoking that may produce hCG and cause gynecomastia, with less response to chemotherapy"],
			["Mesothelioma", "Malignancy of the pleura associated with asbestosis, causing hemorrhagic exudative pleural effusion and pleural thickening; calretinin and cytokeratin 5/6 positive, and tobacco smoking is not a risk factor"],
			["Sarcoidosis", "Bilateral hilar lymphadenopathy with noncaseating granulomas, raised ACE and calcium, and a restrictive pattern with reduced DLCO and a raised A-a gradient"],
			["Bronchiectasis", "Most commonly associated with cystic fibrosis: chronic cough with daily purulent sputum and recurrent infections, with airway dilation and bronchial thickening on imaging and an obstructive pattern"],
			["Obstructive sleep apnea", "Respiratory effort against an obstructed airway, with daytime PaO2 usually normal, obesity, loud snoring and daytime sleepiness; caused by excess pharyngeal tissue in adults and adenotonsillar hypertrophy in children, and treated with weight loss, CPAP or surgery"],
			["Pleural effusion versus tension pneumothorax on exam", "Effusion: decreased breath sounds and dullness to percussion, with tracheal deviation away from the side if large. Tension pneumothorax: decreased breath sounds, hyperresonance and tracheal deviation away from the affected side"],
			["Primary spontaneous pneumothorax", "Rupture of apical subpleural blebs or cysts, most often in tall, thin young males, with dyspnea, chest pain, decreased tactile fremitus, hyperresonance and diminished breath sounds on the affected side"],
			["Silicosis", "Silica exposure in sandblasting, foundries and mines: macrophages releasing fibrogenic factors cause upper-lobe nodular fibrosis, with increased risk of TB, lung cancer, cor pulmonale and Caplan syndrome"],
			["Coal workers’ pneumoconiosis and anthracosis", "Pneumoconioses cause upper-lobe nodular opacities on imaging, with anthracosis being an asymptomatic soot deposition common in urban dwellers"],
			["Rightward shift of the oxygen-hemoglobin dissociation curve", "Increased CO2, H+, temperature or 2,3-BPG, which lowers hemoglobin affinity for oxygen"]
		]
	}
];
async function seedUser(db, owner) {
	const t = Date.now();
	const statements = [];
	decks$1.forEach((deck, di) => {
		const deckId = id();
		const createdAt = t - (decks$1.length - di) * 6e4;
		statements.push(db.prepare(`INSERT INTO decks (id, owner_sub, title, description, section, chapter, topic, hue, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(deckId, owner, deck.title, deck.description, FILING[deck.title]?.section ?? null, FILING[deck.title]?.chapter ?? null, FILING[deck.title]?.topic ?? null, hueFor(deck.title), createdAt, createdAt));
		deck.cards.forEach(([term, definition], ci) => {
			statements.push(db.prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(id(), owner, deckId, term, definition, ci, createdAt + ci));
		});
	});
	statements.push(db.prepare(`UPDATE users SET seeded_at = ? WHERE owner_sub = ?`).bind(t, owner));
	for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40));
}
async function clearUser(db, owner) {
	await db.batch([
		"sessions",
		"card_progress",
		"cards",
		"decks"
	].map((table) => db.prepare(`DELETE FROM ${table} WHERE owner_sub = ?`).bind(owner)));
	await db.prepare(`UPDATE users SET seeded_at = NULL WHERE owner_sub = ?`).bind(owner).run();
}
//#endregion
//#region src/worker/routes/account.ts
var account = new Hono();
async function sessionDays(db, owner) {
	const rows = await db.prepare(`SELECT DISTINCT date(created_at / 1000, 'unixepoch') AS day FROM sessions WHERE owner_sub = ?`).bind(owner).all();
	return new Set(rows.results.map((r) => r.day));
}
account.get("/me", async (c) => {
	const user = c.get("user");
	const db = c.get("db");
	let row = await db.prepare(`SELECT seeded_at FROM users WHERE owner_sub = ?`).bind(user.sub).first();
	if (!row) {
		await db.prepare(`INSERT INTO users (owner_sub, created_at) VALUES (?, ?)`).bind(user.sub, now()).run();
		await seedUser(db, user.sub);
		row = { seeded_at: now() };
	}
	const mode = authMode(c.env, c.req.raw);
	return privateJson(c, {
		user: {
			sub: user.sub,
			name: user.name,
			email: user.email,
			picture: user.picture
		},
		streak: streakFrom(await sessionDays(db, user.sub)).current,
		seeded: Boolean(row.seeded_at),
		capabilities: {
			database: true,
			files: Boolean(c.env.FILES),
			auth: mode === "freebuff" || mode === "session" ? mode : "development",
			tutor: Boolean(c.env.TUTOR_API_KEY || c.env.FIREWORKS_API_KEY || c.env.OPENAI_API_KEY)
		}
	});
});
account.get("/stats", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const since = now() - 72576e5;
	const [totals, mastered, cards, days, recent, decks] = await db.batch([
		db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(duration_ms), 0) AS ms FROM sessions WHERE owner_sub = ?`).bind(owner),
		db.prepare(`SELECT COUNT(*) AS n FROM card_progress WHERE owner_sub = ? AND mastery >= 80`).bind(owner),
		db.prepare(`SELECT COUNT(*) AS n FROM cards WHERE owner_sub = ?`).bind(owner),
		db.prepare(`SELECT date(created_at / 1000, 'unixepoch') AS day, COUNT(*) AS n, SUM(score) AS s, SUM(total) AS t FROM sessions WHERE owner_sub = ? AND created_at >= ? GROUP BY day ORDER BY day`).bind(owner, since),
		db.prepare(`SELECT s.*, d.title AS deck_title FROM sessions s LEFT JOIN decks d ON d.id = s.deck_id WHERE s.owner_sub = ? ORDER BY s.created_at DESC LIMIT 12`).bind(owner),
		db.prepare(`SELECT d.id, d.title, d.hue,
          (SELECT COUNT(*) FROM cards c WHERE c.deck_id = d.id) AS card_count,
          (SELECT COALESCE(AVG(COALESCE(p.mastery, 0)), 0) FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id WHERE c.deck_id = d.id) AS mastery
         FROM decks d WHERE d.owner_sub = ? ORDER BY mastery DESC`).bind(owner)
	]);
	const byDay = new Map(days.results.map((r) => [r.day, r]));
	const series = [];
	const cursor = /* @__PURE__ */ new Date();
	cursor.setUTCHours(0, 0, 0, 0);
	cursor.setUTCDate(cursor.getUTCDate() - 83);
	for (let i = 0; i < 84; i++) {
		const key = cursor.toISOString().slice(0, 10);
		const row = byDay.get(key);
		series.push({
			date: key,
			sessions: Number(row?.n ?? 0),
			accuracy: row && Number(row.t) ? Math.round(Number(row.s) / Number(row.t) * 100) : null
		});
		cursor.setUTCDate(cursor.getUTCDate() + 1);
	}
	const streak = streakFrom(new Set(days.results.map((r) => r.day).concat([...await sessionDays(db, owner)])));
	return privateJson(c, {
		streak: streak.current,
		longestStreak: streak.longest,
		sessions: Number(totals.results[0].n),
		cardsMastered: Number(mastered.results[0].n),
		cardsTotal: Number(cards.results[0].n),
		minutes: Math.round(Number(totals.results[0].ms) / 6e4),
		days: series,
		recent: recent.results.map(mapSession),
		decks: decks.results.map((d) => ({
			id: d.id,
			title: d.title,
			hue: Number(d.hue),
			cardCount: Number(d.card_count),
			mastery: Math.round(Number(d.mastery))
		}))
	});
});
account.post("/account/reset", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	await clearUser(db, owner);
	await seedUser(db, owner);
	return privateJson(c, { ok: true });
});
account.delete("/account/data", async (c) => {
	await clearUser(c.get("db"), c.get("user").sub);
	return privateJson(c, { ok: true });
});
//#endregion
//#region src/worker/routes/decks.ts
var decks = new Hono();
var MODES$1 = /* @__PURE__ */ new Set([
	"flashcards",
	"learn",
	"match"
]);
var DAY = 864e5;
decks.get("/", async (c) => {
	return privateJson(c, { items: (await c.get("db").prepare(`${DECK_SELECT} WHERE d.owner_sub = ? ORDER BY COALESCE(d.last_studied_at, d.updated_at) DESC`).bind(now(), c.get("user").sub).all()).results.map(mapDeck) });
});
decks.post("/", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const input = await c.req.json();
	const title = input.title?.trim().slice(0, 80);
	if (!title) return c.json({ error: "Give the deck a title." }, 400);
	const deckId = id();
	const t = now();
	const filed = (value) => value?.trim().slice(0, 80) || null;
	const statements = [db.prepare(`INSERT INTO decks (id, owner_sub, title, description, section, chapter, topic, hue, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(deckId, owner, title, input.description?.trim().slice(0, 300) || null, filed(input.section), filed(input.chapter), filed(input.topic), hueFor(title), t, t)];
	const cardIds = cleanCards(input.cards).map((card, i) => {
		const cardId = id();
		statements.push(db.prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(cardId, owner, deckId, card.term, card.definition, i, t + i));
		return cardId;
	});
	for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40));
	return privateJson(c, {
		deck: mapDeck(await db.prepare(`${DECK_SELECT} WHERE d.owner_sub = ? AND d.id = ?`).bind(t, owner, deckId).first()),
		cards: cardIds
	}, 201);
});
decks.get("/:id", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const deckId = c.req.param("id");
	const [deck, cards, sessions] = await db.batch([
		db.prepare(`${DECK_SELECT} WHERE d.owner_sub = ? AND d.id = ?`).bind(now(), owner, deckId),
		db.prepare(`${CARD_SELECT} WHERE c.owner_sub = ? AND c.deck_id = ? ORDER BY c.position ASC, c.created_at ASC`).bind(owner, deckId),
		db.prepare(`SELECT * FROM sessions WHERE owner_sub = ? AND deck_id = ? ORDER BY created_at DESC LIMIT 10`).bind(owner, deckId)
	]);
	if (!deck.results[0]) return c.json({ error: "Not found." }, 404);
	return privateJson(c, {
		deck: mapDeck(deck.results[0]),
		cards: cards.results.map(mapCard),
		sessions: sessions.results.map(mapSession)
	});
});
decks.patch("/:id", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const deckId = c.req.param("id");
	const input = await c.req.json();
	const existing = await db.prepare(`SELECT * FROM decks WHERE owner_sub = ? AND id = ?`).bind(owner, deckId).first();
	if (!existing) return c.json({ error: "Not found." }, 404);
	const title = (input.title ?? existing.title).trim().slice(0, 80);
	if (!title) return c.json({ error: "Give the deck a title." }, 400);
	const description = input.description === void 0 ? existing.description : input.description?.trim().slice(0, 300) || null;
	await db.prepare(`UPDATE decks SET title = ?, description = ?, updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(title, description, now(), owner, deckId).run();
	return privateJson(c, { ok: true });
});
decks.delete("/:id", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const deckId = c.req.param("id");
	const keys = await db.prepare(`SELECT image_key FROM cards WHERE owner_sub = ? AND deck_id = ? AND image_key IS NOT NULL`).bind(owner, deckId).all();
	await db.batch([
		db.prepare(`DELETE FROM sessions WHERE owner_sub = ? AND deck_id = ?`).bind(owner, deckId),
		db.prepare(`DELETE FROM card_progress WHERE owner_sub = ? AND deck_id = ?`).bind(owner, deckId),
		db.prepare(`DELETE FROM cards WHERE owner_sub = ? AND deck_id = ?`).bind(owner, deckId),
		db.prepare(`DELETE FROM decks WHERE owner_sub = ? AND id = ?`).bind(owner, deckId)
	]);
	if (c.env.FILES && keys.results.length) await c.env.FILES.delete(keys.results.map((r) => r.image_key));
	return privateJson(c, { ok: true });
});
function cleanCards(input) {
	return (input ?? []).map((card) => ({
		term: card.term?.trim().slice(0, 300) ?? "",
		definition: card.definition?.trim().slice(0, 600) ?? ""
	})).filter((card) => card.term && card.definition).slice(0, 500);
}
decks.post("/:id/cards", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const deckId = c.req.param("id");
	if (!await db.prepare(`SELECT id FROM decks WHERE owner_sub = ? AND id = ?`).bind(owner, deckId).first()) return c.json({ error: "Not found." }, 404);
	const cards = cleanCards((await c.req.json()).cards);
	if (cards.length === 0) return c.json({ error: "Each card needs a term and a definition." }, 400);
	const top = await db.prepare(`SELECT COALESCE(MAX(position), -1) AS p FROM cards WHERE owner_sub = ? AND deck_id = ?`).bind(owner, deckId).first();
	const t = now();
	const cardIdsDefs = cards.map((card, i) => ({
		cardId: id(),
		card,
		i
	}));
	const statements = cardIdsDefs.map(({ cardId, card, i }) => db.prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(cardId, owner, deckId, card.term, card.definition, (top?.p ?? -1) + 1 + i, t + i));
	statements.push(db.prepare(`UPDATE decks SET updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, owner, deckId));
	for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40));
	return privateJson(c, {
		added: cards.length,
		cards: cardIdsDefs.map((entry) => entry.cardId)
	}, 201);
});
decks.patch("/:id/cards/:cardId", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const input = await c.req.json();
	const [card] = cleanCards([{
		term: input.term,
		definition: input.definition
	}]);
	if (!card) return c.json({ error: "Each card needs a term and a definition." }, 400);
	if (!(await db.prepare(`UPDATE cards SET term = ?, definition = ? WHERE owner_sub = ? AND id = ? AND deck_id = ?`).bind(card.term, card.definition, owner, c.req.param("cardId"), c.req.param("id")).run()).meta.changes) return c.json({ error: "Not found." }, 404);
	return privateJson(c, { ok: true });
});
decks.delete("/:id/cards/:cardId", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const cardId = c.req.param("cardId");
	const existing = await db.prepare(`SELECT image_key FROM cards WHERE owner_sub = ? AND id = ?`).bind(owner, cardId).first();
	if (!existing) return c.json({ error: "Not found." }, 404);
	await db.batch([db.prepare(`DELETE FROM card_progress WHERE owner_sub = ? AND card_id = ?`).bind(owner, cardId), db.prepare(`DELETE FROM cards WHERE owner_sub = ? AND id = ?`).bind(owner, cardId)]);
	if (existing.image_key && c.env.FILES) await c.env.FILES.delete(existing.image_key);
	return privateJson(c, { ok: true });
});
var IMAGE_TYPES = /* @__PURE__ */ new Set([
	"image/png",
	"image/jpeg",
	"image/webp",
	"image/gif"
]);
decks.put("/:id/cards/:cardId/image", async (c) => {
	const bucket = c.env.FILES;
	if (!bucket) return c.json({
		error: "storage_missing",
		message: "No file storage is attached yet. Add R2 storage named FILES and redeploy."
	}, 503);
	const db = c.get("db");
	const owner = c.get("user").sub;
	const cardId = c.req.param("cardId");
	const existing = await db.prepare(`SELECT image_key FROM cards WHERE owner_sub = ? AND id = ?`).bind(owner, cardId).first();
	if (!existing) return c.json({ error: "Not found." }, 404);
	const file = (await c.req.formData()).get("file");
	if (!(file instanceof File) || !IMAGE_TYPES.has(file.type)) return c.json({ error: "Choose a PNG, JPEG, WebP or GIF image." }, 400);
	if (file.size > 4194304) return c.json({ error: "Images are limited to 4 MB." }, 400);
	const key = `${owner}/cards/${cardId}/${crypto.randomUUID()}`;
	await bucket.put(key, file.stream(), { httpMetadata: { contentType: file.type } });
	await db.prepare(`UPDATE cards SET image_key = ? WHERE owner_sub = ? AND id = ?`).bind(key, owner, cardId).run();
	if (existing.image_key) await bucket.delete(existing.image_key);
	return privateJson(c, { ok: true });
});
decks.delete("/:id/cards/:cardId/image", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const cardId = c.req.param("cardId");
	const existing = await db.prepare(`SELECT image_key FROM cards WHERE owner_sub = ? AND id = ?`).bind(owner, cardId).first();
	if (!existing) return c.json({ error: "Not found." }, 404);
	await db.prepare(`UPDATE cards SET image_key = NULL WHERE owner_sub = ? AND id = ?`).bind(owner, cardId).run();
	if (existing.image_key && c.env.FILES) await c.env.FILES.delete(existing.image_key);
	return privateJson(c, { ok: true });
});
decks.get("/:id/cards/:cardId/image", async (c) => {
	const bucket = c.env.FILES;
	if (!bucket) return c.json({ error: "Not found." }, 404);
	const owner = c.get("user").sub;
	const card = await c.get("db").prepare(`SELECT image_key FROM cards WHERE owner_sub = ? AND id = ?`).bind(owner, c.req.param("cardId")).first();
	if (!card?.image_key) return c.json({ error: "Not found." }, 404);
	const object = await bucket.get(card.image_key);
	if (!object) return c.json({ error: "Not found." }, 404);
	return new Response(object.body, { headers: {
		"Content-Type": object.httpMetadata?.contentType ?? "image/jpeg",
		"Cache-Control": "private, max-age=300",
		"X-Content-Type-Options": "nosniff"
	} });
});
decks.post("/:id/sessions", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const deckId = c.req.param("id");
	const input = await c.req.json();
	if (!input.mode || !MODES$1.has(input.mode)) return c.json({ error: "Unknown study mode." }, 400);
	const results = (input.results ?? []).filter((r) => typeof r.cardId === "string" && typeof r.correct === "boolean").slice(0, 500);
	if (results.length === 0) return c.json({ error: "Nothing to record." }, 400);
	if (!await db.prepare(`SELECT id FROM decks WHERE owner_sub = ? AND id = ?`).bind(owner, deckId).first()) return c.json({ error: "Not found." }, 404);
	const ids = [...new Set(results.map((r) => r.cardId))];
	const owned = await db.prepare(`SELECT c.id, p.correct, p.incorrect, p.streak, p.mastery FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id WHERE c.owner_sub = ? AND c.deck_id = ? AND c.id IN (${ids.map(() => "?").join(",")})`).bind(owner, deckId, ...ids).all();
	const byId = new Map(owned.results.map((r) => [r.id, r]));
	const t = now();
	const statements = [];
	let score = 0;
	const seen = /* @__PURE__ */ new Set();
	for (const r of results) {
		const row = byId.get(r.cardId);
		if (!row) continue;
		seen.add(r.cardId);
		if (r.correct) score++;
		const correct = Number(row.correct ?? 0) + (r.correct ? 1 : 0);
		const incorrect = Number(row.incorrect ?? 0) + (r.correct ? 0 : 1);
		const streak = r.correct ? Number(row.streak ?? 0) + 1 : 0;
		const previous = Number(row.mastery ?? 0);
		const mastery = r.correct ? Math.min(100, previous + Math.max(10, Math.round((100 - previous) * .35))) : Math.max(0, Math.round(previous * .5));
		const interval = r.correct ? Math.min(30, Math.pow(2, streak)) * DAY : 0;
		statements.push(db.prepare(`INSERT INTO card_progress (card_id, owner_sub, deck_id, correct, incorrect, streak, mastery, next_due, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(card_id) DO UPDATE SET correct = excluded.correct, incorrect = excluded.incorrect, streak = excluded.streak, mastery = excluded.mastery, next_due = excluded.next_due, last_seen = excluded.last_seen`).bind(r.cardId, owner, deckId, correct, incorrect, streak, mastery, t + interval, t));
		byId.set(r.cardId, {
			id: r.cardId,
			correct,
			incorrect,
			streak,
			mastery
		});
	}
	const total = results.filter((r) => byId.has(r.cardId)).length;
	const sessionId = id();
	statements.push(db.prepare(`INSERT INTO sessions (id, owner_sub, deck_id, mode, score, total, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(sessionId, owner, deckId, input.mode, score, total, Math.max(0, Math.round(Number(input.durationMs) || 0)), t));
	statements.push(db.prepare(`UPDATE decks SET last_studied_at = ?, updated_at = ? WHERE owner_sub = ? AND id = ?`).bind(t, t, owner, deckId));
	for (let i = 0; i < statements.length; i += 40) await db.batch(statements.slice(i, i + 40));
	return privateJson(c, { session: {
		id: sessionId,
		score,
		total,
		accuracy: total ? Math.round(score / total * 100) : 0
	} }, 201);
});
//#endregion
//#region src/worker/routes/transfer.ts
var transfer = new Hono();
var VERSION = 1;
var MAX_DECKS = 5e3;
var MAX_CARDS = 6e4;
var MAX_IMAGE_CHARS = 25165824;
var CHUNK = 40;
var MODES = /* @__PURE__ */ new Set([
	"flashcards",
	"learn",
	"match"
]);
var text = (value, limit = 300) => typeof value === "string" ? value.slice(0, limit).trim() : "";
var optionalText = (value, limit = 300) => text(value, limit) || null;
var count = (value) => Number.isFinite(Number(value)) ? Math.max(0, Math.round(Number(value))) : 0;
var optionalCount = (value) => value === null || value === void 0 ? null : count(value);
function image(value) {
	if (!value || typeof value !== "object") return void 0;
	const raw = value;
	if (typeof raw.data !== "string" || raw.data.length === 0 || raw.data.length > MAX_IMAGE_CHARS) return void 0;
	return {
		type: typeof raw.type === "string" ? raw.type.slice(0, 64) : "image/jpeg",
		data: raw.data
	};
}
/** Validates an uploaded backup and keeps only the fields the schema knows. */
function parseBackup(input) {
	if (!input || typeof input !== "object") throw new Error("That file is not a Stepwise backup.");
	const raw = input;
	if (raw.version !== VERSION) throw new Error("That backup was made by a different version of Stepwise.");
	const decks = Array.isArray(raw.decks) ? raw.decks : [];
	const cards = Array.isArray(raw.cards) ? raw.cards : [];
	if (decks.length === 0) throw new Error("That backup has no decks in it.");
	if (decks.length > MAX_DECKS) throw new Error(`That backup has more than ${MAX_DECKS} decks.`);
	if (cards.length > MAX_CARDS) throw new Error(`That backup has more than ${MAX_CARDS} cards.`);
	return {
		version: VERSION,
		exportedAt: count(raw.exportedAt),
		decks: decks.map((deck, index) => ({
			id: text(deck.id, 64) || `deck-${index}`,
			title: text(deck.title, 80) || "Untitled deck",
			description: optionalText(deck.description),
			section: optionalText(deck.section, 80),
			chapter: optionalText(deck.chapter, 80),
			topic: optionalText(deck.topic, 80),
			hue: count(deck.hue) || 250,
			createdAt: count(deck.createdAt),
			updatedAt: count(deck.updatedAt),
			lastStudiedAt: optionalCount(deck.lastStudiedAt)
		})),
		cards: cards.map((card, index) => ({
			id: text(card.id, 64) || `card-${index}`,
			deckId: text(card.deckId, 64),
			term: text(card.term, 300),
			definition: text(card.definition, 600),
			position: count(card.position),
			createdAt: count(card.createdAt),
			...image(card.image) ? { image: image(card.image) } : {}
		})),
		progress: (Array.isArray(raw.progress) ? raw.progress : []).map((entry) => ({
			cardId: text(entry.cardId, 64),
			deckId: text(entry.deckId, 64),
			correct: count(entry.correct),
			incorrect: count(entry.incorrect),
			streak: count(entry.streak),
			mastery: Math.min(100, count(entry.mastery)),
			nextDue: optionalCount(entry.nextDue),
			lastSeen: optionalCount(entry.lastSeen)
		})),
		sessions: (Array.isArray(raw.sessions) ? raw.sessions : []).filter((session) => MODES.has(session.mode)).map((session) => ({
			id: text(session.id, 64),
			deckId: text(session.deckId, 64),
			mode: session.mode,
			score: count(session.score),
			total: count(session.total),
			durationMs: count(session.durationMs),
			createdAt: count(session.createdAt)
		}))
	};
}
function toBase64(bytes) {
	let binary = "";
	for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
	return btoa(binary);
}
function fromBase64(data) {
	const binary = atob(data);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes;
}
transfer.get("/export", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const [deckRows, cardRows, progressRows, sessionRows] = await db.batch([
		db.prepare(`SELECT * FROM decks WHERE owner_sub = ?`).bind(owner),
		db.prepare(`SELECT * FROM cards WHERE owner_sub = ?`).bind(owner),
		db.prepare(`SELECT * FROM card_progress WHERE owner_sub = ?`).bind(owner),
		db.prepare(`SELECT * FROM sessions WHERE owner_sub = ?`).bind(owner)
	]);
	const bucket = c.env.FILES;
	let budget = MAX_IMAGE_CHARS;
	let imagesSkipped = 0;
	const cards = [];
	for (const row of cardRows.results) {
		const card = {
			id: String(row.id),
			deckId: String(row.deck_id),
			term: String(row.term ?? ""),
			definition: String(row.definition ?? ""),
			position: count(row.position),
			createdAt: count(row.created_at)
		};
		if (typeof row.image_key === "string" && bucket) {
			const object = await bucket.get(row.image_key);
			if (object) {
				const encoded = toBase64(new Uint8Array(await new Response(object.body).arrayBuffer()));
				if (encoded.length <= budget) {
					budget -= encoded.length;
					card.image = {
						type: object.httpMetadata?.contentType ?? "image/jpeg",
						data: encoded
					};
				} else imagesSkipped++;
			} else imagesSkipped++;
		}
		cards.push(card);
	}
	const backup = {
		version: VERSION,
		exportedAt: now(),
		decks: deckRows.results.map((row) => ({
			id: String(row.id),
			title: String(row.title ?? ""),
			description: row.description ?? null,
			section: row.section ?? null,
			chapter: row.chapter ?? null,
			topic: row.topic ?? null,
			hue: count(row.hue),
			createdAt: count(row.created_at),
			updatedAt: count(row.updated_at),
			lastStudiedAt: optionalCount(row.last_studied_at)
		})),
		cards,
		progress: progressRows.results.map((row) => ({
			cardId: String(row.card_id),
			deckId: String(row.deck_id),
			correct: count(row.correct),
			incorrect: count(row.incorrect),
			streak: count(row.streak),
			mastery: count(row.mastery),
			nextDue: optionalCount(row.next_due),
			lastSeen: optionalCount(row.last_seen)
		})),
		sessions: sessionRows.results.map((row) => ({
			id: String(row.id),
			deckId: String(row.deck_id),
			mode: row.mode,
			score: count(row.score),
			total: count(row.total),
			durationMs: count(row.duration_ms),
			createdAt: count(row.created_at)
		}))
	};
	if (imagesSkipped) backup.imagesSkipped = imagesSkipped;
	return privateJson(c, backup);
});
transfer.post("/import", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const bucket = c.env.FILES;
	let backup;
	try {
		backup = parseBackup(await c.req.json());
	} catch (error) {
		return c.json({ error: error instanceof Error ? error.message : "That file is not a Stepwise backup." }, 400);
	}
	const t = now();
	const deckIds = /* @__PURE__ */ new Map();
	const cardIds = /* @__PURE__ */ new Map();
	const statements = [];
	backup.decks.forEach((deck, index) => {
		const deckId = id();
		deckIds.set(deck.id, deckId);
		statements.push(db.prepare(`INSERT INTO decks (id, owner_sub, title, description, section, chapter, topic, hue, last_studied_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(deckId, owner, deck.title, deck.description, deck.section, deck.chapter, deck.topic, deck.hue, deck.lastStudiedAt, deck.createdAt || t + index, deck.updatedAt || deck.createdAt || t + index));
	});
	let images = 0;
	let skippedCards = 0;
	for (const card of backup.cards) {
		const deckId = deckIds.get(card.deckId);
		if (!deckId || !card.term || !card.definition) {
			skippedCards++;
			continue;
		}
		const cardId = id();
		cardIds.set(card.id, cardId);
		let imageKey = null;
		if (card.image && bucket) try {
			const key = `${owner}/cards/${cardId}/${crypto.randomUUID()}`;
			await bucket.put(key, fromBase64(card.image.data), { httpMetadata: { contentType: card.image.type } });
			imageKey = key;
			images++;
		} catch (error) {
			console.error("[transfer] could not store an imported image", error);
		}
		statements.push(db.prepare(`INSERT INTO cards (id, owner_sub, deck_id, term, definition, image_key, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(cardId, owner, deckId, card.term, card.definition, imageKey, card.position, card.createdAt || t));
	}
	let progress = 0;
	for (const entry of backup.progress) {
		const cardId = cardIds.get(entry.cardId);
		const deckId = deckIds.get(entry.deckId);
		if (!cardId || !deckId) continue;
		statements.push(db.prepare(`INSERT INTO card_progress (card_id, owner_sub, deck_id, correct, incorrect, streak, mastery, next_due, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(cardId, owner, deckId, entry.correct, entry.incorrect, entry.streak, entry.mastery, entry.nextDue, entry.lastSeen));
		progress++;
	}
	let sessions = 0;
	for (const session of backup.sessions) {
		const deckId = deckIds.get(session.deckId);
		if (!deckId) continue;
		statements.push(db.prepare(`INSERT INTO sessions (id, owner_sub, deck_id, mode, score, total, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(id(), owner, deckId, session.mode, session.score, session.total, session.durationMs, session.createdAt || t));
		sessions++;
	}
	for (let i = 0; i < statements.length; i += CHUNK) await db.batch(statements.slice(i, i + CHUNK));
	return privateJson(c, {
		decks: deckIds.size,
		cards: cardIds.size,
		progress,
		sessions,
		images,
		skippedCards
	}, 201);
});
//#endregion
//#region src/app/content/guide.ts
var GUIDE = [
	{
		slug: "how-to-use-stepwise",
		number: 1,
		title: "How to use Stepwise",
		summary: "Start early, keep one annotation hub, test yourself on every topic, and prime what you already own before exam day.",
		minutes: 4,
		sections: [
			{
				title: "Start early",
				blocks: [
					{
						kind: "p",
						text: "Use this material as early as possible while you learn the basic sciences: the first semester of your first year is not too early."
					},
					{
						kind: "p",
						text: "Stepwise is neither a textbook nor a comprehensive review, and it is not a panacea for inadequate preparation."
					},
					{
						kind: "callout",
						title: "Decide the plan and the resources early",
						text: "Make a study plan first, then decide early which resources you will use."
					}
				]
			},
			{
				title: "Make it your annotation hub",
				blocks: [{
					kind: "p",
					text: "Annotate in one place. Add material from other resources, such as class notes or comprehensive textbooks, to the same hub, so all the high-yield information you need stays in one place instead of scattered across margins and files."
				}, {
					kind: "list",
					items: [
						"Use ink colours to record where a fact came from; the book’s example is blue for Boards & Beyond and green for UWorld Step 1 Qbank.",
						"Choose highlighters that are bright and dry quickly, so they smudge and bleed through the page less.",
						"Many students de-spine the book and hole-punch it so material from other sources, including coursework, can be inserted."
					]
				}]
			},
			{
				title: "Integrate cases, flashcards and questions",
				blocks: [
					{
						kind: "p",
						text: "Reading on its own does not test comprehension. After you cover a topic, test it with cases, flash cards and questions that cover the same material."
					},
					{
						kind: "steps",
						items: [
							{
								title: "Learn",
								text: "Work the topic as one-best-answer multiple choice, the format the exam uses."
							},
							{
								title: "Flashcards",
								text: "Say the answer before you flip. If you needed a hint, mark it wrong; the review schedule is only useful if the signal is honest."
							},
							{
								title: "Match",
								text: "Finish a round of unaided recall at speed."
							}
						]
					},
					{
						kind: "p",
						text: "Keep access to more comprehensive resources for deeper review when a topic needs it."
					}
				]
			},
			{
				title: "Prime your memory",
				blocks: [{
					kind: "p",
					text: "Return to your annotated material several days before the exam. Seeing it again is a useful way to retain key associations and keep high-yield facts fresh going into the test."
				}]
			},
			{
				title: "Close the loop",
				blocks: [{
					kind: "p",
					text: "After the exam, review what was genuinely high and low yield, and use that judgement to prune the deck."
				}, {
					kind: "p",
					text: "Do not pass on exam content: examinees agree with the NBME not to disclose the specific details of copyrighted test material."
				}]
			}
		],
		takeaways: [
			"Start in your first semester; adding material as you learn is not too early.",
			"Keep one hub for high-yield facts from every source.",
			"After reading a topic, test it with cases, flashcards and questions.",
			"Several days before the exam, return to what you have annotated."
		],
		provenance: "Adapted from “How to Use This Book,” the introduction to First Aid for the USMLE Step 1 2026. The deck-and-app framing is Stepwise’s, not the book’s."
	},
	{
		slug: "lab-values",
		number: 2,
		title: "Selected USMLE laboratory values",
		summary: "Serum chemistries, CSF, hematology, urine and BMI, with conventional and SI intervals.",
		minutes: 3,
		sections: [
			{
				title: "Blood, plasma and serum",
				blocks: [{
					kind: "table",
					columns: [
						"Test",
						"Reference range",
						"SI intervals"
					],
					rows: [
						[
							"Alanine aminotransferase (ALT, GPT at 30 °C)*",
							"10–40 U/L",
							"10–40 U/L"
						],
						[
							"Alkaline phosphatase*",
							"25–100 U/L",
							"25–100 U/L"
						],
						[
							"Amylase, serum",
							"25–125 U/L",
							"25–125 U/L"
						],
						[
							"Aspartate aminotransferase (AST, GOT at 30 °C)*",
							"12–38 U/L",
							"12–38 U/L"
						],
						[
							"Bilirubin, serum (adult), total // direct",
							"0.1–1.0 mg/dL // 0.0–0.3 mg/dL",
							"2–17 μmol/L // 0–5 μmol/L"
						],
						[
							"Calcium, serum (total)*",
							"8.4–10.2 mg/dL",
							"2.1–2.6 mmol/L"
						],
						[
							"Cholesterol, serum (total)*",
							"Recommended: < 200 mg/dL",
							"< 5.2 mmol/L"
						],
						[
							"Creatinine, serum*",
							"0.6–1.2 mg/dL",
							"53–106 μmol/L"
						],
						[
							"Sodium (Na⁺)",
							"136–146 mEq/L",
							"136–146 mmol/L"
						],
						[
							"Chloride (Cl⁻)",
							"95–105 mEq/L",
							"95–105 mmol/L"
						],
						[
							"Potassium (K⁺)*",
							"3.5–5.0 mEq/L",
							"3.5–5.0 mmol/L"
						],
						[
							"Bicarbonate (HCO₃⁻)",
							"22–28 mEq/L",
							"22–28 mmol/L"
						],
						[
							"Magnesium (Mg²⁺)",
							"1.5–2 mEq/L",
							"0.75–1.0 mmol/L"
						],
						[
							"PO₂, arterial (room air)",
							"75–105 mm Hg",
							"10.0–14.0 kPa"
						],
						[
							"PCO₂, arterial (room air)",
							"33–45 mm Hg",
							"4.4–5.9 kPa"
						],
						[
							"pH, arterial",
							"7.35–7.45",
							"[H⁺] 36–44 nmol/L"
						],
						[
							"Glucose, serum, fasting*",
							"70–100 mg/dL",
							"3.8–6.1 mmol/L"
						],
						[
							"Growth hormone, arginine stimulation",
							"Fasting: < 5 ng/mL; provocative: > 7 ng/mL",
							"< 5 μg/L; > 7 μg/L"
						],
						[
							"Osmolality, serum",
							"275–295 mOsmol/kg H₂O",
							"275–295 mOsmol/kg H₂O"
						],
						[
							"Phosphorus (inorganic), serum*",
							"3.0–4.5 mg/dL",
							"1.0–1.5 mmol/L"
						],
						[
							"Prolactin, serum (hPRL)",
							"Male: < 17 ng/mL; female: < 25 ng/mL",
							"< 17 μg/L; < 25 μg/L"
						],
						[
							"Proteins, serum, total (recumbent)*",
							"6.0–7.8 g/dL",
							"60–78 g/L"
						],
						[
							"Albumin",
							"3.5–5.5 g/dL",
							"35–55 g/L"
						],
						[
							"Globulins",
							"2.3–3.5 g/dL",
							"23–35 g/L"
						],
						[
							"Thyroid-stimulating hormone, serum or plasma",
							"0.4–4.0 μU/mL",
							"0.4–4.0 mIU/L"
						],
						[
							"Urea nitrogen, serum (BUN)*",
							"7–22 mg/dL",
							"2.5–8.0 mmol/L"
						],
						[
							"Uric acid, serum*",
							"3.0–8.2 mg/dL",
							"0.18–0.48 mmol/L"
						]
					],
					note: "* Included in the biochemical profile (SMA-12)."
				}]
			},
			{
				title: "Cerebrospinal fluid",
				blocks: [{
					kind: "table",
					columns: [
						"Test",
						"Reference range",
						"SI intervals"
					],
					rows: [
						[
							"Cell count",
							"0–5/mm³",
							"0–5 × 10⁶/L"
						],
						[
							"Glucose",
							"40–70 mg/dL",
							"2.2–3.9 mmol/L"
						],
						[
							"Proteins, total",
							"< 40 mg/dL",
							"< 0.40 g/L"
						]
					]
				}]
			},
			{
				title: "Hematologic",
				blocks: [{
					kind: "table",
					columns: [
						"Test",
						"Reference range",
						"SI intervals"
					],
					rows: [
						[
							"Erythrocyte count",
							"Male: 4.3–5.9 million/mm³; female: 3.5–5.5 million/mm³",
							"4.3–5.9 × 10¹²/L; 3.5–5.5 × 10¹²/L"
						],
						[
							"Erythrocyte sedimentation rate (Westergren)",
							"Male: 0–15 mm/hr; female: 0–20 mm/hr",
							"0–15 mm/hr; 0–20 mm/hr"
						],
						[
							"Hematocrit",
							"Male: 41–53%; female: 36–46%",
							"0.41–0.53; 0.36–0.46"
						],
						[
							"Hemoglobin, blood",
							"Male: 13.5–17.5 g/dL; female: 12.0–16.0 g/dL",
							"135–175 g/L; 120–160 g/L"
						],
						[
							"Hemoglobin, plasma",
							"< 4 mg/dL",
							"< 0.62 μmol/L"
						],
						[
							"Leukocyte count",
							"4,500–11,000/mm³",
							"4.5–11.0 × 10⁹/L"
						],
						[
							"Segmented neutrophils",
							"54–62%",
							"0.54–0.62"
						],
						[
							"Band forms",
							"3–5%",
							"0.03–0.05"
						],
						[
							"Eosinophils",
							"1–3%",
							"0.01–0.03"
						],
						[
							"Basophils",
							"0–0.75%",
							"0–0.0075"
						],
						[
							"Lymphocytes",
							"25–33%",
							"0.25–0.33"
						],
						[
							"Monocytes",
							"3–7%",
							"0.03–0.07"
						],
						[
							"Mean corpuscular hemoglobin (MCH)",
							"25–35 pg/cell",
							"0.39–0.54 fmol/cell"
						],
						[
							"Mean corpuscular hemoglobin concentration (MCHC)",
							"31–36% Hb/cell",
							"4.8–5.6 mmol Hb/L"
						],
						[
							"Mean corpuscular volume (MCV)",
							"80–100 μm³",
							"80–100 fL"
						],
						[
							"Partial thromboplastin time (activated)",
							"25–40 sec",
							"25–40 sec"
						],
						[
							"Platelet count",
							"150,000–400,000/mm³",
							"150–400 × 10⁹/L"
						],
						[
							"Prothrombin time",
							"11–15 sec",
							"11–15 sec"
						],
						[
							"Reticulocyte count",
							"0.5–1.5% of RBCs",
							"0.005–0.015"
						]
					]
				}]
			},
			{
				title: "Urine",
				blocks: [{
					kind: "table",
					columns: [
						"Test",
						"Reference range",
						"SI intervals"
					],
					rows: [
						[
							"Creatinine clearance",
							"Male: 97–137 mL/min; female: 88–128 mL/min",
							"97–137 mL/min; 88–128 mL/min"
						],
						[
							"Osmolality",
							"50–1200 mOsmol/kg H₂O",
							"50–1200 mOsmol/kg H₂O"
						],
						[
							"Proteins, total",
							"< 150 mg/24 hr",
							"< 0.15 g/24 hr"
						]
					]
				}]
			},
			{
				title: "Other",
				blocks: [{
					kind: "table",
					columns: [
						"Measure",
						"Reference range",
						"SI intervals"
					],
					rows: [[
						"Body mass index (adult)",
						"19–25 kg/m²",
						"19–25 kg/m²"
					]]
				}]
			}
		],
		provenance: "Adapted from the “Selected USMLE Laboratory Values” reference tables in First Aid for the USMLE Step 1 2026."
	},
	{
		slug: "usmle-step-1-basics",
		number: 3,
		title: "USMLE Step 1: the basics",
		summary: "What the exam is, how it is built, how to register and what the score means.",
		minutes: 7,
		sections: [
			{
				title: "The test at a glance",
				blocks: [
					{
						kind: "list",
						items: [
							"8-hour exam with up to 280 multiple-choice items",
							"7 question blocks timed at 60 minutes each, up to 40 items per block",
							"45 minutes of break time, plus 15 more if you skip the tutorial",
							"Every item is one-best-answer with four or more options: no “except”, “not” or matching questions",
							"Nearly three quarters of items begin with a patient description"
						]
					},
					{
						kind: "p",
						text: "Step 1 is pass/fail. The USMLE does not publish the number of correct answers needed, but the book estimates it at roughly 60%. A number of items are experimental and unscored, so some questions will feel unreasonably hard for reasons that have nothing to do with you."
					},
					{
						kind: "callout",
						title: "One best answer, always",
						text: "Several options may be partially right. Your job is to pick the option that best answers the question or completes the statement, not the only true one."
					}
				]
			},
			{
				title: "What gets tested",
				blocks: [
					{
						kind: "p",
						text: "Items are grouped by competency, discipline and organ system. The ranges below show how often each area is tested; pathology and physiology carry the largest share by discipline, and reproductive/endocrine and respiratory/renal by system."
					},
					{
						kind: "table",
						title: "Competency",
						columns: ["Area", "Range"],
						rows: [
							["Medical knowledge: applying foundational science concepts", "60–70%"],
							["Patient care: diagnosis", "20–25%"],
							["Communication and interpersonal skills", "6–9%"],
							["Practice-based learning & improvement", "4–6%"]
						]
					},
					{
						kind: "table",
						title: "Discipline",
						columns: ["Discipline", "Range"],
						rows: [
							["Pathology", "45–55%"],
							["Physiology", "30–40%"],
							["Pharmacology", "10–20%"],
							["Microbiology", "10–20%"],
							["Gross anatomy & embryology", "10–20%"],
							["Behavioral sciences", "10–15%"],
							["Biochemistry & nutrition", "5–15%"],
							["Immunology", "5–15%"],
							["Histology & cell biology", "5–15%"],
							["Genetics", "5–10%"]
						],
						note: "Percentages can change; the USMLE publishes the current content outline."
					},
					{
						kind: "table",
						title: "Organ system",
						columns: ["System", "Range"],
						rows: [
							["Reproductive & endocrine", "12–16%"],
							["Respiratory & renal/urinary", "11–15%"],
							["Behavioral health & nervous systems/special senses", "10–14%"],
							["Blood & lymphoreticular/immune", "9–13%"],
							["Multisystem processes & disorders", "8–12%"],
							["Musculoskeletal, skin & subcutaneous tissue", "8–12%"],
							["Cardiovascular", "7–11%"],
							["Gastrointestinal", "6–10%"],
							["Social sciences: communication & interpersonal skills", "6–9%"],
							["Biostatistics & epidemiology/population health", "4–6%"],
							["Human development", "1–3%"]
						]
					}
				]
			},
			{
				title: "How the computer-based test works",
				blocks: [
					{
						kind: "list",
						items: [
							"A running question list sits on the left of the screen; a countdown timer sits in the lower left.",
							"You can mark questions for review, highlight or cross out text, and write yourself notes.",
							"The “Lab” icon opens normal values by group: blood, cerebrospinal, hematologic, and sweat and urine. The window can cover the question, so memorising common values saves time.",
							"Text magnification and reverse colour (white on black) are available if you need them.",
							"Keyboard shortcuts: the letter keys pick answer choices, Esc closes the calculator and notes windows.",
							"Heart sounds appear as media items, sometimes with a digital stethoscope you place on a torso. Test the headphones during the tutorial even if you skip the rest."
						]
					},
					{
						kind: "callout",
						title: "The lab window is in the exam",
						text: "Hb, WBC, calcium, sodium and potassium are worth knowing: the three lab-values decks cover those values."
					},
					{
						kind: "p",
						text: "Nothing personal goes into the testing room: no phones, watches, tablets or calculators, and no books, notes or pens. Most centres give you a locker for snacks and belongings outside the secure area, and laminated note boards with a dry-erase pen inside it."
					}
				]
			},
			{
				title: "Time and breaks",
				blocks: [{
					kind: "p",
					text: "The computer shows only how much time is left in the current block, not the day. Pace yourself at about 90 seconds per question, and track your own break time: nothing warns you when it runs out."
				}, {
					kind: "list",
					items: [
						"Unused time at the end of a block is added to your break, but skipping the tutorial is the reliable way to gain 15 minutes.",
						"Once you start a new block you cannot break until it ends; doing so is recorded as an unauthorised break.",
						"Checking out of and back into the secure room costs a few minutes (fingerprints, pocket checks, metal detector), so budget for it.",
						"If you finish a block and do not click through within 30 seconds, the exam puts you into a break automatically."
					]
				}]
			},
			{
				title: "Registration and scheduling",
				blocks: [
					{
						kind: "p",
						text: "Apply through the NBME and choose one of 12 overlapping three-month eligibility periods. Your school certifies the photo ID form, then the NBME sends a scheduling permit with your USMLE ID, your eligibility period, your scheduling number and your candidate identification number (CIN)."
					},
					{
						kind: "list",
						items: [
							"Book Prometric as soon as the permit arrives: dates are first-come, first-served.",
							"Reschedule at least 46 calendar days ahead to avoid a fee, and keep the new date inside your three-month period.",
							"Arrive 30 minutes before your appointment; more than 30 minutes late and you cannot sit the exam.",
							"Bring the permit and an unexpired government photo ID whose name matches it exactly. You will copy your CIN onto the note board.",
							"Results take three to four weeks, and pass rates have fallen across all groups since 2020."
						]
					},
					{
						kind: "p",
						text: "Testing agencies: the NBME (www.nbme.org) runs the USMLE, and the ECFMG (www.ecfmg.org) is the agency for foreign medical graduates. Special situations, including test accommodations, are covered in the book’s online Section I supplement."
					}
				]
			},
			{
				title: "Scoring and practice tests",
				blocks: [
					{
						kind: "p",
						text: "Step 1 moved to pass/fail on 26 January 2022. A failing report shows how far you were from the passing standard plus content-area feedback comparing you with low-pass examinees; a passing report shows only the result and the topic breakdown of your form."
					},
					{
						kind: "table",
						title: "Pass rates, 2023–2024",
						columns: [
							"Group",
							"2023",
							"2024"
						],
						rows: [
							[
								"Allopathic first takers",
								"92%",
								"91%"
							],
							[
								"Allopathic repeaters",
								"70%",
								"70%"
							],
							[
								"Osteopathic first takers",
								"87%",
								"86%"
							],
							[
								"IMG first takers",
								"72%",
								"73%"
							],
							[
								"IMG repeaters",
								"47%",
								"52%"
							],
							[
								"Total US/Canadian",
								"90%",
								"88%"
							],
							[
								"IMG total",
								"68%",
								"70%"
							],
							[
								"All Step 1 examinees",
								"80%",
								"80%"
							]
						]
					},
					{
						kind: "p",
						text: "The CBSE is a shorter practice exam (four blocks of 50) that many schools use to judge readiness; the CBSSA offers six forms of 200 items, either standard-paced at 75 minutes per section or self-paced in five hours. Newer forms resemble the real exam most closely, but no NBME assessment contains live USMLE questions, and the interface is not the real one."
					}
				]
			}
		],
		takeaways: [
			"Seven 60-minute blocks, 280 items, 45 minutes of break: about 90 seconds a question.",
			"Pathology and physiology carry the most weight; so do reproductive/endocrine and respiratory/renal.",
			"Normal lab values are one click away on test day, but knowing them saves minutes.",
			"Step 1 is pass/fail, and the estimated cut is around 60% correct."
		],
		provenance: "Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s."
	},
	{
		slug: "learning-strategies",
		number: 4,
		title: "Learning strategies that work",
		summary: "Practice testing and spaced repetition do most of the work. Rereading and highlighting do very little.",
		minutes: 5,
		sections: [
			{
				title: "The two high-efficacy strategies",
				blocks: [
					{
						kind: "p",
						text: "Practice testing, or retrieval practice, has the highest efficacy in the book’s table. Effortful recall does not just show you what you do not know; it strengthens long-term retention directly, and the harder the retrieval, the bigger the gain. The number of boards-style questions a student completes correlates with Step 1 performance."
					},
					{
						kind: "p",
						text: "Test with interleaving: mix topics within a session instead of finishing all of cardiology before touching dermatology. Massed blocks feel intuitive, but interleaving correlates with longer-term retention and better problem solving. Flashcards shuffled out of order give you the same benefit; reading through a Q&A without answering does not."
					},
					{
						kind: "p",
						text: "Distributed practice, or spaced repetition, is the opposite of cramming: review at intervals that stretch from days to weeks to months. Massed study feels more productive and fades faster. Flash cards combine the two: the app spaces the reviews, and each card is a retrieval test."
					},
					{
						kind: "callout",
						title: "Do not drown in cards",
						text: "Fifty new cards per lecture is not sustainable, and thousands of cards become their own full-time job. Keep your own cards to high-yield gaps, check them against a trusted source, and otherwise use cards someone has curated."
					}
				]
			},
			{
				title: "The middle tier",
				blocks: [
					{
						kind: "p",
						text: "Mnemonics — acronyms, keywords, mental imagery — beat rote memorisation on memorisation-heavy, keyword-friendly topics. They may not produce lasting retention alone, so pair them with spaced retrieval. Make your own when the material is simple; use pre-made ones when accuracy is hard to guarantee."
					},
					{
						kind: "p",
						text: "Elaborative interrogation and self-explanation mean asking why a fact is true and explaining it to yourself. Against rereading, they improve both recall and problem solving, which is why they suit dense lists of facts."
					},
					{
						kind: "p",
						text: "Concept mapping — boxes for concepts, lines for relationships — may beat writing summaries, but the evidence is mixed and the effect is small."
					}
				]
			},
			{
				title: "The low-efficacy habits",
				blocks: [
					{
						kind: "list",
						items: [
							"Rereading is the most common method among students and has not been shown to correlate with GPA.",
							"Highlighting and underlining are passive, and lower-performing students are more likely to rely on them.",
							"Summarisation helps free recall and essays more than the recognition questions this exam asks."
						]
					},
					{
						kind: "table",
						title: "Strategies by efficacy",
						columns: [
							"Strategy",
							"Efficacy",
							"Book examples"
						],
						rows: [
							[
								"Practice testing (retrieval)",
								"High",
								"UWorld, USMLE-Rx QMax, Amboss, NBME self-assessments"
							],
							[
								"Distributed practice (spacing)",
								"High",
								"Anki, Firecracker, Osmosis"
							],
							[
								"Mnemonics",
								"Moderate",
								"Sketchy, Picmonic, AI-generated or self-made"
							],
							[
								"Elaborative interrogation / self-explanation",
								"Moderate",
								"“Why” questions, self-explanation"
							],
							[
								"Concept mapping",
								"Moderate",
								"Coggle, XMind, MindNode"
							],
							[
								"Rereading",
								"Low",
								"—"
							],
							[
								"Highlighting / underlining",
								"Low",
								"—"
							],
							[
								"Summarisation",
								"Low",
								"—"
							]
						]
					},
					{
						kind: "callout",
						title: "The real foundation",
						text: "Whatever mix you choose, the knowledge you build during your basic science years is the most important resource for Step 1. The decks are where that knowledge should accumulate."
					}
				]
			}
		],
		takeaways: [
			"Answer questions; do not read answers. Retrieval is the mechanism.",
			"Mix topics in a session; massed blocks feel better and retain worse.",
			"Space reviews over days and weeks instead of cramming them.",
			"Keep cards scarce and high yield; a curated deck beats a huge one."
		],
		provenance: "Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s."
	},
	{
		slug: "timeline-for-study",
		number: 5,
		title: "Timeline for study",
		summary: "Start in year one, plan backwards from the test date, and spend the last week on review and sleep.",
		minutes: 8,
		sections: [
			{
				title: "Before you start",
				blocks: [{
					kind: "p",
					text: "Preparation begins when you enter medical school, not when dedicated time begins. Organise and study from the first semester so that the foundation is already there. Customise the plan to your own gaps and start with your weakest subject."
				}]
			},
			{
				title: "Make a schedule",
				blocks: [{
					kind: "p",
					text: "Map a schedule that fits your goals, your vacation time, your coursework and your life. Decide whether you prefer study spread across months or concentrated into long days at the end, then factor in how you have handled standardised exams before. Ask students a year ahead of you, especially ones with similar habits, for their schedules."
				}, {
					kind: "list",
					items: [
						"US schools typically allow four to eight weeks of dedicated preparation.",
						"Keep one catch-up day a week, and do not let it become a reason to fall behind.",
						"Revise the plan regularly against your actual progress.",
						"Study at a realistic level of detail: reading a full anatomy text in a few days is not a plan.",
						"Protect sleep, food and exercise, and avoid comparing your schedule with your peers’ schedules."
					]
				}]
			},
			{
				title: "Years prior",
				blocks: [{
					kind: "p",
					text: "Shelf exam scores correlate strongly with later Step 1 performance, as do undergraduate science GPA and MCAT scores. Buy your main review resources early in first year and use them alongside coursework, so the books are familiar and annotated by the time dedicated study starts."
				}]
			},
			{
				title: "Months prior",
				blocks: [{
					kind: "list",
					items: [
						"Check test dates and the application process; request accommodations as early as possible if you need them.",
						"Simulate a full-length exam under real conditions before dedicated study begins.",
						"Plan to finish at least one question bank, and leave time to redo missed and flagged questions — which can be half the bank.",
						"Do blocks under timed conditions; avoid tutor mode until you can finish blocks on pace."
					]
				}]
			},
			{
				title: "Dedicated weeks",
				blocks: [{
					kind: "p",
					text: "Go in with a working plan. Start with a full-length simulation: one NBME CBSSA plus the free NBME questions, or seven randomised blocks from a commercial bank. Reviewing a block properly can take two hours or more, so budget for it, and let the feedback decide what you study next."
				}, {
					kind: "callout",
					title: "The last two weeks",
					text: "Shift from learning new material to review, practice questions and endurance. Keep your confidence: the final stretch is about consolidating what you have, not discovering what you have not."
				}]
			},
			{
				title: "The final week",
				blocks: [{
					kind: "list",
					items: [
						"Sleep on the schedule you will use on test day and start waking at that hour.",
						"Review the CBT tutorial once more and confirm your date and time with Prometric.",
						"Check your CIN, your photo ID and the name match between them.",
						"Confirm the centre location, the route, parking and public transport, and check the closures page.",
						"Plan lunch and pack what you need for the break."
					]
				}]
			},
			{
				title: "Day before and morning of",
				blocks: [{
					kind: "p",
					text: "Rest. Review only short-term material you already know; at this point reviewing familiar material is more effective than trying to learn something new. Do not change your routine or your caffeine, and do not go to bed hours earlier than usual; that is a common cause of a sleepless night."
				}, {
					kind: "p",
					text: "Eat a normal breakfast, wear loose clothing with few pockets, and arrive 30 minutes early — not much earlier, which only builds anxiety. Test the headphones during the tutorial. If you are ill, reschedule: the centre may stop your exam if you are visibly unwell, and an incomplete attempt still counts toward your limit."
				}]
			},
			{
				title: "After the test",
				blocks: [{
					kind: "p",
					text: "Relax regardless of how it felt; most examinees pass, and uncertainty afterwards is normal. Expect a few days of re-entry, and send the book’s authors feedback if you have it. Results arrive in three to four weeks."
				}]
			}
		],
		takeaways: [
			"Begin in first year; dedicated time is for consolidation, not first contact.",
			"Build the plan backwards from the test date, with one catch-up day a week.",
			"Simulate full-length exams early and let the feedback set your priorities.",
			"In the last week: sleep, confirm logistics, review what you know."
		],
		provenance: "Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s."
	},
	{
		slug: "study-materials",
		number: 6,
		title: "Study materials",
		summary: "Fewer, better resources. Use questions to find conceptual gaps, and treat AI as a supplement.",
		minutes: 6,
		sections: [
			{
				title: "Choosing review books",
				blocks: [{
					kind: "p",
					text: "Quality varies widely. Some books are too detailed to finish, some question books have not been updated for years, and some banks test a level of detail the exam does not. Read reviews, look through the book before buying, and weigh opinions against each other."
				}, {
					kind: "list",
					items: [
						"If a book is not working, stop using it, however well rated or expensive it was.",
						"There is no perfect book for most subjects; students differ in what format they can use.",
						"Charts and diagrams suit physiology and biochemistry; tables and outlines suit microbiology.",
						"Series books share a style, which may not suit every subject; check how recent each edition really is.",
						"Supplement with your own notes from question banks and coursework."
					]
				}]
			},
			{
				title: "Question banks and practice tests",
				blocks: [{
					kind: "p",
					text: "Subscribe to at least one high-quality question bank. Practice exams are usually shorter and less clinical than the real thing. Use them for information about your strengths and weaknesses: they show which concepts are weak and how your test-taking holds up under time."
				}, {
					kind: "p",
					text: "After a practice test, go through every question and every answer choice, right or wrong. Knowing why a distractor is wrong matters as much as knowing why the answer is right. Do not panic at a low score; many questions are built to distract. Feed the misses and the guesses into your catch-up days."
				}]
			},
			{
				title: "Apps and AI",
				blocks: [
					{
						kind: "p",
						text: "Apps make short review sessions possible away from a desk, and most major resources have one. AI is now a practical study companion, but it is a supplement to question banks and spaced repetition, not a replacement."
					},
					{
						kind: "list",
						items: [
							"Tailored mnemonics: “Create a food-related mnemonic for remembering adverse effects 1, 2 and 3 of drug A.”",
							"Compression: “Summarise this lecture into bullet points and cut the length by 80%.”",
							"Simplification: “Explain the complement pathway step by step, as if to a first-year student.”",
							"Exam-style items: “Write three multiple-choice questions, one vignette-style, on how renal tubular acidosis is tested.”",
							"Case practice: “Give me an exercise analysing acid–base disorders with Winter’s formula, with worked steps.”",
							"Planning: “Prepare a schedule to review this book over four weeks.”"
						]
					},
					{
						kind: "callout",
						title: "Check everything",
						text: "AI output can be inaccurate, outdated or biased. Cross-check facts against a trusted resource, and keep the actual retrieval work — questions and cards — in your own hands."
					}
				]
			},
			{
				title: "What to limit",
				blocks: [{
					kind: "p",
					text: "Textbooks and course syllabi are poor Step 1 review: textbooks carry detail the exam does not test (dosages, complex structures), and syllabi reflect individual faculty emphases and vary between schools. Use them to fill a specific gap, not as your main pass through the material."
				}]
			}
		],
		takeaways: [
			"Pick few resources and finish them; drop anything that is not working.",
			"Review every answer choice, not just the ones you missed.",
			"Use AI for mnemonics, summaries and practice items — then verify.",
			"Keep textbooks and syllabi for targeted gaps only."
		],
		provenance: "Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s."
	},
	{
		slug: "test-taking-strategies",
		number: 7,
		title: "Test-taking strategies",
		summary: "Pace at a minute a question, never leave a blank, and know whether you are a good second-guesser.",
		minutes: 4,
		sections: [
			{
				title: "Pacing",
				blocks: [{
					kind: "p",
					text: "Seven hours for up to 280 questions works out to about 90 seconds each, and 40 questions in a 60-minute block. Follow the one-minute rule: if you are still unsure after a minute, mark the question, make an educated guess and move on. That leaves roughly 20 minutes at the end to revisit everything you marked."
				}, {
					kind: "p",
					text: "Pacing errors have hurt well-prepared examinees. Keep an eye on the clock throughout, and remember that some items are experimental and unscored, which can make them feel unreasonably difficult."
				}]
			},
			{
				title: "Approaching a question",
				blocks: [{
					kind: "p",
					text: "One useful technique is triage: label each question easy, workable or impossible, answer every easy one, resolve the workable ones in reasonable time, and guess quickly on the impossible ones."
				}, {
					kind: "p",
					text: "Another is to skim the answer choices for context, read the lead-in sentence at the end of the stem, then read the passage for only the information that bears on the question. That helps most on long vignettes. Try both on practice exams; if you freeze, take 30 seconds to reset rather than pushing through in a fog."
				}]
			},
			{
				title: "Guessing and changing answers",
				blocks: [{
					kind: "list",
					items: [
						"There is no penalty for a wrong answer, so never leave a question blank: eliminate, then guess.",
						"Studies show answer changes go from wrong to right more often than from right to wrong.",
						"Question banks report how many changes you made in each direction; use that to judge your own second-guessing.",
						"Go with your first hunch unless you know from that data that you are a good second-guesser.",
						"With spare time, reread the stem to check you did not misread the question rather than second-guessing the medicine."
					]
				}]
			}
		],
		takeaways: [
			"One minute per question; mark, guess and move.",
			"Triage: easy, workable, impossible — and never leave a blank.",
			"Go with your first hunch unless you know you are a good second-guesser.",
			"Keep 20 minutes for marked questions."
		],
		provenance: "Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s."
	},
	{
		slug: "clinical-vignettes",
		number: 8,
		title: "Clinical vignette strategies",
		summary: "Vignettes describe classic presentations. Read the lead-in first and assume every detail matters.",
		minutes: 3,
		sections: [{
			title: "What a vignette is",
			blocks: [{
				kind: "p",
				text: "A clinical vignette is a short description of a patient: demographics, presenting symptoms, signs and often a list of examination or laboratory findings. Step 1 has become increasingly clinical, and nearly three quarters of items open with a patient description, so be prepared to read quickly and think on your feet."
			}, {
				kind: "p",
				text: "A pseudovignette ends in a declarative recall question that does not need the case at all. Question writers try to avoid them, so treat every detail as necessary until proven otherwise."
			}]
		}, {
			title: "How to read one",
			blocks: [{
				kind: "list",
				items: [
					"Expect the classic presentation of a disease, not a zebra: malar rash for lupus, nuchal rigidity for meningitis.",
					"Look for cardinal signs and symptoms rather than buzzwords.",
					"Use the labs and examination findings to rule diagnoses in or out; sometimes they give the answer away.",
					"The diagnosis is often stated near the end, with the question asking about a related aspect — do not stop reading once you have named the disease.",
					"Skim the choices and lead-in first if the stem is long, but not so fast that you misread what is being asked."
				]
			}]
		}],
		takeaways: [
			"Assume every line of the vignette is there for a reason.",
			"Classic presentations, cardinal findings, no buzzwords.",
			"Read the lead-in before the long stem when time is tight.",
			"The question often asks about the disease after you have diagnosed it."
		],
		provenance: "Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s."
	},
	{
		slug: "if-you-think-you-failed",
		number: 9,
		title: "If you think you failed",
		summary: "Most examinees who feel unsure passed. Know the retake rules and keep your materials.",
		minutes: 2,
		sections: [{
			title: "First, the odds",
			blocks: [{
				kind: "p",
				text: "Feeling unsure after the exam is normal, and the majority of examinees pass. Results arrive in three to four weeks."
			}]
		}, {
			title: "If you need to retake",
			blocks: [{
				kind: "list",
				items: [
					"Save and organise your materials: review books, practice tests, notes and your decks.",
					"Learn the reapplication procedure, including deadlines and available dates.",
					"You may take Step 1 no more than three times in 12 months, with four attempts allowed in total.",
					"A fourth attempt must be at least 12 months after your first and at least 6 months after your most recent.",
					"If you passed, you cannot retake; check both your school’s and the NBME’s policies.",
					"Use the performance profile in a failing report to target weak areas without abandoning high-yield subjects.",
					"If anxiety becomes a problem, get counselling rather than pushing through alone."
				]
			}, {
				kind: "callout",
				title: "An incomplete exam still counts",
				text: "Once you enter your CIN the exam has started. Leaving early or skipping a block means no score is reported, and the attempt still counts toward your limit."
			}]
		}],
		takeaways: [
			"Uncertainty after the exam is normal; most people pass.",
			"Four attempts total, at most three in 12 months.",
			"A failing report tells you which content areas to target.",
			"Keep your materials and your decks either way."
		],
		provenance: "Adapted from “Guide to Efficient Exam Preparation,” Section I of First Aid for the USMLE Step 1 2026. App-specific framing is Stepwise’s, not the book’s."
	},
	{
		slug: "approaching-the-organ-systems",
		number: 10,
		title: "Approaching the organ systems",
		summary: "The second half of the book is organised by organ system, each with the same five subsections. Here is how to work through them.",
		minutes: 4,
		sections: [
			{
				title: "One framework, repeated per system",
				blocks: [
					{
						kind: "p",
						text: "The high-yield facts are divided into the major organ systems. Within each organ system are several subsections, including embryology, anatomy, physiology, pathology and pharmacology."
					},
					{
						kind: "p",
						text: "As you progress through an organ system, refer back to information in the previous subsections. That is how the basic science subsections become a vertically integrated framework for learning rather than five separate subjects."
					},
					{
						kind: "table",
						title: "The organ systems, in book order",
						columns: ["System"],
						rows: [
							["Cardiovascular"],
							["Endocrine"],
							["Gastrointestinal"],
							["Hematology and Oncology"],
							["Musculoskeletal, Skin, and Connective Tissue"],
							["Neurology and Special Senses"],
							["Psychiatry"],
							["Renal"],
							["Reproductive"],
							["Respiratory"]
						]
					},
					{
						kind: "p",
						text: "Each system becomes its own deck in Stepwise. The cards are grouped by subsection, so a system can be studied as one integrated module or subsection by subsection."
					}
				]
			},
			{
				title: "Embryology",
				blocks: [{
					kind: "p",
					text: "Relevant embryology is included in each organ system subsection. It tends to correspond well with the relevant anatomy, especially with regard to congenital malformations."
				}]
			},
			{
				title: "Anatomy",
				blocks: [
					{
						kind: "p",
						text: "Several topics fall under this heading, including gross anatomy, histology and neuroanatomy. Do not memorise all the small details, but do not ignore anatomy altogether: review what you have already learned and what you wish you had learned."
					},
					{
						kind: "p",
						text: "Many questions require two or more steps. The first is to identify a structure on an anatomic cross section, electron micrograph or photomicrograph; the second may require its clinical significance. While studying, emphasise clinically relevant material."
					},
					{
						kind: "list",
						items: [
							"Gross and radiologic anatomy related to specific diseases, such as Pancoast tumor and Horner syndrome.",
							"Traumatic injuries, such as fractures and sensory or motor nerve deficits.",
							"Procedures, such as lumbar puncture, and common surgeries, such as cholecystectomy.",
							"Basic anatomy at key levels, such as a sagittal brain MRI or an axial CT of the midthorax, abdomen and pelvis.",
							"Basic neuroanatomy, especially pathways, blood supply and functional anatomy, along with its neuropathology and neurophysiology, which have good yield."
						]
					},
					{
						kind: "callout",
						title: "Images in the book are not a blueprint",
						text: "Many of the photographic images are for illustrative purposes and are not necessarily reflective of Step 1 emphasis."
					}
				]
			},
			{
				title: "Physiology",
				blocks: [
					{
						kind: "p",
						text: "Physiology is broad and concept oriented, so it does not lend itself as well to fact-based review. Graphs and diagrams are often the best study aids, especially given the number of questions that require interpreting them."
					},
					{
						kind: "p",
						text: "Learn to apply basic physiologic relationships in a variety of ways, such as the Fick equation and clearance equations. Complex calculations are seldom required, but simple calculations and key relationships are important to grasp."
					},
					{
						kind: "p",
						text: "Hormones are the focus of many questions: learn where, why and how they are synthesised and released, their regulatory mechanisms and their sites of action."
					},
					{
						kind: "p",
						text: "Much of the tested physiology is clinically relevant and involves physiologic changes associated with pathologic processes, such as changes in pulmonary function with COPD. Review the physiologic changes found with common pathologies of the major organ systems, including the heart, lungs, kidneys, GI tract and endocrine glands."
					}
				]
			},
			{
				title: "Pathology",
				blocks: [
					{
						kind: "p",
						text: "Pathology questions are difficult to prepare for because of the volume of material. Review the underlying physiology, the basic principles and the hallmark characteristics of the key diseases."
					},
					{
						kind: "p",
						text: "Knowing only buzzword associations is no longer sufficient. Recognise the clinical descriptions of high-yield physical exam findings, the classic presenting signs and symptoms, and the associated laboratory findings."
					},
					{
						kind: "list",
						items: [
							"Delve into the signs, symptoms and pathophysiology of diseases with high prevalence in the United States, such as alcohol use disorder, diabetes, hypertension, heart failure, ischemic heart disease and infectious disease.",
							"Be prepared to think one step beyond the simple diagnosis, to treatment or complications.",
							"When a question includes a photomicrograph or gross specimen, read the question and choices carefully before looking at the illustration; the history helps identify the process.",
							"Pay attention to clues such as age, sex, ethnicity, occupation, recent activities and exposures, and specialised lab tests."
						]
					}
				]
			},
			{
				title: "Pharmacology",
				blocks: [
					{
						kind: "p",
						text: "Learn the key drugs and their characteristics, including mechanisms, clinical use and important adverse effects. Focus on the prototype drugs in each class, avoid memorising obscure derivatives, and learn the classic and distinguishing toxicities of the major drugs."
					},
					{
						kind: "callout",
						title: "Skip dosages and brand names",
						text: "Drug dosages and brand names are not worth memorising for this exam."
					},
					{
						kind: "p",
						text: "Reviewing associated biochemistry, physiology and microbiology is useful while studying pharmacology. There is a strong emphasis on autonomic, CNS, antimicrobial and cardiovascular agents as well as NSAIDs, and newer drugs on the market are fair game."
					}
				]
			}
		],
		takeaways: [
			"Every organ system repeats the same five subsections; read them against each other.",
			"Anatomy questions usually take two steps: name the structure, then explain its clinical significance.",
			"Physiology is concept- and graph-based; hormones and pathologic changes are high yield.",
			"Pathology rewards classic presentations and labs, not buzzwords alone."
		],
		provenance: "Adapted from “Approaching the Organ Systems,” the introduction to Section III of First Aid for the USMLE Step 1 2026. The deck mapping described in the first section is Stepwise’s framing, not the book’s."
	}
];
//#endregion
//#region src/worker/routes/tutor.ts
var tutor = new Hono();
var DAY_LIMIT = 60;
var MAX_CHARS = 2e3;
var MAX_TOKENS = 700;
var TIMEOUT_MS = 45e3;
var DEFAULT_BASE_URL = "https://api.fireworks.ai/inference/v1";
var STOP = /* @__PURE__ */ new Set([
	"about",
	"after",
	"again",
	"against",
	"also",
	"answer",
	"another",
	"because",
	"before",
	"being",
	"between",
	"could",
	"does",
	"doing",
	"during",
	"every",
	"explain",
	"from",
	"have",
	"having",
	"into",
	"just",
	"know",
	"like",
	"more",
	"most",
	"much",
	"need",
	"only",
	"other",
	"please",
	"question",
	"really",
	"should",
	"since",
	"some",
	"such",
	"than",
	"that",
	"their",
	"them",
	"then",
	"there",
	"these",
	"they",
	"thing",
	"think",
	"this",
	"those",
	"through",
	"under",
	"until",
	"very",
	"want",
	"well",
	"were",
	"what",
	"when",
	"where",
	"which",
	"while",
	"will",
	"with",
	"would",
	"your",
	"quiz",
	"cards",
	"card",
	"deck",
	"decks"
]);
var today = () => (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
/** The key, model and endpoint, from the server environment only. */
function config(env) {
	const key = (env.TUTOR_API_KEY ?? env.FIREWORKS_API_KEY ?? env.OPENAI_API_KEY ?? "").trim() || void 0;
	const baseUrl = (env.TUTOR_BASE_URL ?? DEFAULT_BASE_URL).trim().replace(/\/+$/, "");
	return {
		key,
		model: (env.TUTOR_MODEL ?? "").trim(),
		baseUrl
	};
}
function keywords(text) {
	const words = /* @__PURE__ */ new Set();
	for (const word of text.toLowerCase().match(/[a-z][a-z-]{3,}/g) ?? []) {
		if (!STOP.has(word)) words.add(word);
		if (words.size === 6) break;
	}
	return [...words];
}
/** Only real turns from the client, capped so one request cannot be expensive. */
function clean(messages) {
	if (!Array.isArray(messages)) return [];
	const out = [];
	for (const item of messages.slice(-12)) {
		const role = item?.role;
		const content = item?.content;
		if (role !== "user" && role !== "assistant" || typeof content !== "string") continue;
		const text = content.trim().slice(0, MAX_CHARS);
		if (text) out.push({
			role,
			content: text
		});
	}
	return out;
}
async function messagesToday(db, owner) {
	const row = await db.prepare(`SELECT messages FROM tutor_usage WHERE owner_sub = ? AND day = ?`).bind(owner, today()).first();
	return {
		count: row ? Number(row.messages) : 0,
		exists: Boolean(row)
	};
}
/** One statement either way, so the same SQL runs on D1 and on MySQL. */
async function countMessage(db, owner, usage) {
	const day = today();
	if (usage.exists) await db.prepare(`UPDATE tutor_usage SET messages = messages + 1 WHERE owner_sub = ? AND day = ?`).bind(owner, day).run();
	else await db.prepare(`INSERT INTO tutor_usage (owner_sub, day, messages) VALUES (?, ?, 1)`).bind(owner, day).run();
}
async function ground(db, owner, question) {
	const decks = await db.prepare(`SELECT d.title, d.section, d.chapter,
        (SELECT COUNT(*) FROM cards c WHERE c.deck_id = d.id AND c.owner_sub = d.owner_sub) AS n,
        (SELECT COUNT(*) FROM cards c LEFT JOIN card_progress p ON p.card_id = c.id
          WHERE c.deck_id = d.id AND c.owner_sub = d.owner_sub AND (p.next_due IS NULL OR p.next_due <= ?)) AS due
       FROM decks d WHERE d.owner_sub = ? ORDER BY d.updated_at DESC LIMIT 40`).bind(now(), owner).all();
	const words = keywords(question);
	let cards = [];
	if (words.length > 0) {
		const like = words.map(() => "LOWER(c.term) LIKE ? OR LOWER(c.definition) LIKE ?").join(" OR ");
		cards = (await db.prepare(`SELECT c.term, c.definition, d.title AS deck FROM cards c LEFT JOIN decks d ON d.id = c.deck_id WHERE c.owner_sub = ? AND (${like}) LIMIT 24`).bind(owner, ...words.flatMap((word) => [`%${word}%`, `%${word}%`])).all()).results;
	}
	const lines = [];
	if (decks.results.length > 0) {
		lines.push("THE STUDENT'S DECKS (title — cards, due now · book filing):");
		for (const deck of decks.results) {
			const filed = [deck.section, deck.chapter].filter(Boolean).join(" · ");
			lines.push(`- ${deck.title} — ${Number(deck.n)} cards, ${Number(deck.due)} due${filed ? ` · ${filed}` : ""}`);
		}
	}
	if (cards.length > 0) {
		lines.push("", "CARDS THAT MATCH THE QUESTION (from the student's own library):");
		for (const card of cards) lines.push(`[${card.deck ?? "deck"}] Q: ${card.term}`, `A: ${card.definition}`);
	}
	lines.push("", "GUIDE CHAPTERS IN THE APP:");
	for (const chapter of GUIDE) lines.push(`- ${chapter.title} (/guide/${chapter.slug}): ${chapter.summary}`);
	return {
		decks: decks.results.length,
		cards: cards.length,
		text: lines.join("\n")
	};
}
function systemPrompt(grounding) {
	return [
		"You are the study tutor inside Stepwise, a USMLE Step 1 flashcard app.",
		"",
		"How to answer:",
		"- Start from the material below: the student's own cards, their deck inventory, and the app's guide chapters.",
		"- Be a coach, not an encyclopedia. A few short paragraphs, or a short list with dashes. No Markdown syntax, no tables, no headings.",
		"- Retrieval first: after a short explanation, ask one check question and wait for the answer before moving on.",
		"- Never invent numbers, ranges, percentages, thresholds, doses or timelines. If you are not sure of a figure, say so and explain the concept instead.",
		"- Keep qualifiers (\"usually\", \"may\", \"approximately\"). Say plainly when something is not in the student's cards or the guide.",
		"- Suggest what to study next only from the deck inventory above, preferring decks with cards due.",
		"- This is exam preparation only, not advice about a real patient.",
		"",
		grounding.text
	].join("\n");
}
async function complete(env, system, messages) {
	const { key, model, baseUrl } = config(env);
	if (!key) return {
		ok: false,
		status: 503,
		message: "The AI tutor is not configured.",
		hint: "Set TUTOR_API_KEY (FIREWORKS_API_KEY or OPENAI_API_KEY also work) in the application environment and restart the app. Optionally set TUTOR_MODEL and TUTOR_BASE_URL."
	};
	if (!model) return {
		ok: false,
		status: 503,
		message: "The AI tutor has no model set.",
		hint: "Set TUTOR_MODEL to a chat model id from your provider's catalog (Fireworks ids look like accounts/fireworks/models/<model>), then restart the app."
	};
	let response;
	try {
		response = await fetch(`${baseUrl}/chat/completions`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				authorization: `Bearer ${key}`
			},
			body: JSON.stringify({
				model,
				messages: [{
					role: "system",
					content: system
				}, ...messages],
				temperature: .4,
				max_tokens: MAX_TOKENS
			}),
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
	} catch (error) {
		console.error("[stepwise] tutor request failed", error);
		return {
			ok: false,
			status: 502,
			message: "The tutor could not reach the model provider.",
			hint: `Check TUTOR_BASE_URL (currently ${baseUrl}) and the server's outbound network access.`
		};
	}
	if (!response.ok) {
		const detail = (await response.text().catch(() => "")).slice(0, 240);
		console.error(`[stepwise] tutor provider ${response.status}: ${detail}`);
		const hint = response.status === 401 || response.status === 403 ? "The provider rejected the API key. Check TUTOR_API_KEY." : response.status === 404 ? `The provider has no model "${model}". Check TUTOR_MODEL and TUTOR_BASE_URL.` : detail || void 0;
		return {
			ok: false,
			status: 502,
			message: `The model provider returned ${response.status}.`,
			hint
		};
	}
	const content = (await response.json().catch(() => null))?.choices?.[0]?.message?.content;
	const reply = typeof content === "string" ? content.trim() : "";
	if (!reply) return {
		ok: false,
		status: 502,
		message: "The model returned an empty answer.",
		hint: "Try a different TUTOR_MODEL."
	};
	return {
		ok: true,
		reply
	};
}
tutor.get("/status", async (c) => {
	const { key, model } = config(c.env);
	const usage = await messagesToday(c.get("db"), c.get("user").sub);
	return privateJson(c, {
		configured: Boolean(key),
		model: model || null,
		used: usage.count,
		limit: DAY_LIMIT
	});
});
tutor.post("/chat", async (c) => {
	const db = c.get("db");
	const owner = c.get("user").sub;
	const messages = clean((await c.req.json().catch(() => null))?.messages);
	if (messages.length === 0 || messages[messages.length - 1].role !== "user") return c.json({ error: "Ask a question first." }, 400);
	const usage = await messagesToday(db, owner);
	if (usage.count >= DAY_LIMIT) return c.json({
		error: "tutor_limit",
		message: `You have used all ${DAY_LIMIT} tutor messages for today.`,
		hint: "The counter resets at midnight UTC. Flashcards and the guide are always unlimited."
	}, 429);
	const grounding = await ground(db, owner, messages.filter((m) => m.role === "user").at(-1)?.content ?? "");
	const answer = await complete(c.env, systemPrompt(grounding), messages);
	if (!answer.ok) return c.json({
		error: "tutor_failed",
		message: answer.message,
		hint: answer.hint
	}, answer.status);
	await countMessage(db, owner, usage);
	return privateJson(c, {
		reply: answer.reply,
		model: config(c.env).model,
		used: {
			day: today(),
			count: usage.count + 1,
			limit: DAY_LIMIT
		},
		grounding: {
			decks: grounding.decks,
			cards: grounding.cards
		}
	});
});
//#endregion
//#region src/worker/index.ts
var app = new Hono();
app.get("/api/auth/status", (c) => {
	c.header("Cache-Control", "private, no-store");
	return c.json({
		mode: authMode(c.env, c.req.raw),
		database: Boolean(c.env.DB),
		files: Boolean(c.env.FILES)
	});
});
app.get("/api/health", (c) => c.json({ ok: true }));
var api = new Hono();
api.use("*", requireUser, requireDb);
api.route("/", account);
api.route("/decks", decks);
api.route("/transfer", transfer);
api.route("/tutor", tutor);
app.route("/api", api);
app.onError((error, c) => {
	console.error(error);
	return c.json({ error: "Something went wrong." }, 500);
});
app.notFound((c) => c.req.path.startsWith("/api/") ? c.json({ error: "Not found." }, 404) : c.env.ASSETS.fetch(c.req.raw));
//#endregion
//#region \0virtual:cloudflare/worker-entry
var worker_entry_default = { fetch(request, env, ctx) {
	const auth = getAuth(env);
	const handler = (req) => Promise.resolve(app.fetch(req, env, ctx));
	return auth ? auth.wrap(handler)(request) : handler(request);
} };
//#endregion
export { worker_entry_default as default };

//# sourceMappingURL=index.js.map