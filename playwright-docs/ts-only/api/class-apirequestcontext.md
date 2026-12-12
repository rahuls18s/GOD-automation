# class: APIRequestContext

This API is used for the Web API testing. You can use it to trigger API endpoints, configure micro-services, prepare
environment or the service to your e2e test.

Each Playwright browser context has an associated [APIRequestContext], accessible via
[`property: BrowserContext.request`] or [`property: Page.request`] (these return the
**same instance** — `page.request` is a shortcut for `page.context().request`).
You can also create a standalone, isolated instance with [`method: APIRequest.newContext`].

**Cookie management**

The [APIRequestContext] returned by [`property: BrowserContext.request`] and
[`property: Page.request`] uses the same cookie jar as its [BrowserContext]:

- Every outgoing API request **automatically includes** the context's cookies in the
  `Cookie` header — you do not need to read cookies from the context and attach them manually.
- Any `Set-Cookie` headers in API responses are written back to the [BrowserContext],
  so subsequent page navigations and API calls pick them up.
- Logging in via the API logs in the browser, and vice versa.

If you want API requests that do **not** share cookies with the browser, create an
isolated context via [`method: APIRequest.newContext`]. Such `APIRequestContext`
object will have its own isolated cookie storage.

## async method: APIRequestContext.addCookies

Adds cookies into this request context. They will be sent with matching subsequent requests. For [`property: BrowserContext.request`]
and [`property: Page.request`], this is equivalent to calling [`method: BrowserContext.addCookies`] on the corresponding browser context.

**Usage**

```js
await request.addCookies([cookieObject1, cookieObject2]);
```

### param: APIRequestContext.addCookies.cookies = %%-add-cookies-param-%%

## async method: APIRequestContext.clearCookies

Removes cookies from this request context. Accepts optional filter. For [`property: BrowserContext.request`]
and [`property: Page.request`], this is equivalent to calling [`method: BrowserContext.clearCookies`] on the corresponding browser context.

**Usage**

```js
await request.clearCookies();
await request.clearCookies({ name: 'session-id' });
await request.clearCookies({ domain: 'my-origin.com' });
await request.clearCookies({ domain: /.*my-origin\.com/ });
await request.clearCookies({ path: '/api/v1' });
await request.clearCookies({ name: 'session-id', domain: 'my-origin.com' });
```

### option: APIRequestContext.clearCookies.name = %%-clear-cookies-option-name-%%

### option: APIRequestContext.clearCookies.domain = %%-clear-cookies-option-domain-%%

### option: APIRequestContext.clearCookies.path = %%-clear-cookies-option-path-%%

## async method: APIRequestContext.cookies
- returns: "Cookie" <[Array]<[Object]>>
  * alias-csharp: BrowserContextCookiesResult
  - `name` <[string]>
  - `value` <[string]>
  - `domain` <[string]>
  - `path` <[string]>
  - `expires` <[float]> Unix time in seconds.
  - `httpOnly` <[boolean]>
  - `secure` <[boolean]>
  - `sameSite` "SameSiteAttribute" <"Strict"|"Lax"|"None">
  - `partitionKey` ?<[string]>

If no URLs are specified, this method returns all cookies. If URLs are specified, only cookies that affect those URLs
are returned. For [`property: BrowserContext.request`] and [`property: Page.request`], this is equivalent to calling
[`method: BrowserContext.cookies`] on the corresponding browser context.

### param: APIRequestContext.cookies.urls = %%-cookies-param-urls-%%

## async method: APIRequestContext.delete
- returns: <[APIResponse]>

Sends HTTP(S) [DELETE](https://developer.mozilla.org/en-US/docs/Web/HTTP/Methods/DELETE) request and returns its response.
The method will populate request cookies from the context and update
context cookies from the response. The method will automatically follow redirects.

### param: APIRequestContext.delete.url = %%-fetch-param-url-%%

### option: APIRequestContext.delete.params = %%-js-fetch-option-params-%%

### param: APIRequestContext.delete.params = %%-java-fetch-params-%%

### option: APIRequestContext.delete.params = %%-python-fetch-option-params-%%

### option: APIRequestContext.delete.params = %%-csharp-fetch-option-params-%%

### option: APIRequestContext.delete.paramsString = %%-csharp-fetch-option-paramsString-%%

### option: APIRequestContext.delete.headers = %%-js-python-csharp-fetch-option-headers-%%

### option: APIRequestContext.delete.data = %%-js-python-csharp-fetch-option-data-%%

### option: APIRequestContext.delete.form = %%-js-fetch-option-form-%%

### option: APIRequestContext.delete.form = %%-python-fetch-option-form-%%

### option: APIRequestContext.delete.form = %%-csharp-fetch-option-form-%%

### option: APIRequestContext.delete.multipart = %%-js-fetch-option-multipart-%%

### option: APIRequestContext.delete.multipart = %%-python-fetch-option-multipart-%%

### option: APIRequestContext.delete.multipart = %%-csharp-fetch-option-multipart-%%

### option: APIRequestContext.delete.timeout = %%-js-python-csharp-fetch-option-timeout-%%

### option: APIRequestContext.delete.signal = %%-input-signal-%%

### option: APIRequestContext.delete.failOnStatusCode = %%-js-python-csharp-fetch-option-failonstatuscode-%%

### option: APIRequestContext.delete.ignoreHTTPSErrors = %%-js-python-csharp-fetch-option-ignorehttpserrors-%%

### option: APIRequestContext.delete.maxRedirects = %%-js-python-csharp-fetch-option-maxredirects-%%

### option: APIRequestContext.delete.maxRetries = %%-js-python-csharp-fetch-option-maxretries-%%

## async method: APIRequestContext.dispose

All responses returned by [`method: APIRequestContext.get`] and similar methods are stored in the memory, so that you can later call [`method: APIResponse.body`].This method discards all its resources, calling any method on disposed [APIRequestContext] will throw an exception.

### option: APIRequestContext.dispose.reason
- `reason` <[string]>

The reason to be reported to the operations interrupted by the context disposal.

## async method: APIRequestContext.fetch
- returns: <[APIResponse]>

Sends HTTP(S) request and returns its response. The method will populate request cookies from the context and update
context cookies from the response. The method will automatically follow redirects.

**Usage**

JSON objects can be passed directly to the request:

```js
await request.fetch('https://example.com/api/createBook', {
  method: 'post',
  data: {
    title: 'Book Title',
    author: 'John Doe',
  }
});
```

The common way to send file(s) in the body of a request is to upload them as form fields with `multipart/form-data` encoding, by specifiying the `multipart` parameter:

```js
const form = new FormData();
form.set('name', 'John');
form.append('name', 'Doe');
// Send two file fields with the same name.
form.append('file', new File(['console.log(2024);'], 'f1.js', { type: 'text/javascript' }));
form.append('file', new File(['hello'], 'f2.txt', { type: 'text/plain' }));
await request.fetch('https://example.com/api/uploadForm', {
  multipart: form
});
```

### param: APIRequestContext.fetch.urlOrRequest
- `urlOrRequest` <[string]|[Request]>

Target URL or Request to get all parameters from.

### option: APIRequestContext.fetch.params = %%-js-fetch-option-params-%%

### param: APIRequestContext.fetch.params = %%-java-fetch-params-%%

### option: APIRequestContext.fetch.params = %%-python-fetch-option-params-%%

### option: APIRequestContext.fetch.params = %%-csharp-fetch-option-params-%%

### option: APIRequestContext.fetch.paramsString = %%-csharp-fetch-option-paramsString-%%

### option: APIRequestContext.fetch.method
- `method` <[string]>

If set changes the fetch method (e.g. [PUT](https://developer.mozilla.org/en-US/docs/Web/HTTP/Methods/PUT) or
[POST](https://developer.mozilla.org/en-US/docs/Web/HTTP/Methods/POST)). If not specified, GET method is used.

### option: APIRequestContext.fetch.headers = %%-js-python-csharp-fetch-option-headers-%%

### option: APIRequestContext.fetch.data = %%-js-python-csharp-fetch-option-data-%%

### option: APIRequestContext.fetch.form = %%-js-fetch-option-form-%%

### option: APIRequestContext.fetch.form = %%-python-fetch-option-form-%%

### option: APIRequestContext.fetch.form = %%-csharp-fetch-option-form-%%

### option: APIRequestContext.fetch.multipart = %%-js-fetch-option-multipart-%%

### option: APIRequestContext.fetch.multipart = %%-python-fetch-option-multipart-%%

### option: APIRequestContext.fetch.multipart = %%-csharp-fetch-option-multipart-%%

### option: APIRequestContext.fetch.timeout = %%-js-python-csharp-fetch-option-timeout-%%

### option: APIRequestContext.fetch.signal = %%-input-signal-%%

### option: APIRequestContext.fetch.failOnStatusCode = %%-js-python-csharp-fetch-option-failonstatuscode-%%

### option: APIRequestContext.fetch.ignoreHTTPSErrors = %%-js-python-csharp-fetch-option-ignorehttpserrors-%%

### option: APIRequestContext.fetch.maxRedirects = %%-js-python-csharp-fetch-option-maxredirects-%%

### option: APIRequestContext.fetch.maxRetries = %%-js-python-csharp-fetch-option-maxretries-%%

## async method: APIRequestContext.get
- returns: <[APIResponse]>

Sends HTTP(S) [GET](https://developer.mozilla.org/en-US/docs/Web/HTTP/Methods/GET) request and returns its response.
The method will populate request cookies from the context and update
context cookies from the response. The method will automatically follow redirects.

**Usage**

Request parameters can be configured with `params` option, they will be serialized into the URL search parameters:

```js
// Passing params as object
await request.get('https://example.com/api/getText', {
  params: {
    'isbn': '1234',
    'page': 23,
  }
});

// Passing params as URLSearchParams
const searchParams = new URLSearchParams();
searchParams.set('isbn', '1234');
searchParams.append('page', 23);
searchParams.append('page', 24);
await request.get('https://example.com/api/getText', { params: searchParams });

// Passing params as string
const queryString = 'isbn=1234&page=23&page=24';
await request.get('https://example.com/api/getText', { params: queryString });
```

### param: APIRequestContext.get.url = %%-fetch-param-url-%%

### option: APIRequestContext.get.params = %%-js-fetch-option-params-%%

### param: APIRequestContext.get.params = %%-java-fetch-params-%%

### option: APIRequestContext.get.params = %%-python-fetch-option-params-%%

### option: APIRequestContext.get.params = %%-csharp-fetch-option-params-%%

### option: APIRequestContext.get.paramsString = %%-csharp-fetch-option-paramsString-%%

### option: APIRequestContext.get.headers = %%-js-python-csharp-fetch-option-headers-%%

### option: APIRequestContext.get.data = %%-js-python-csharp-fetch-option-data-%%

### option: APIRequestContext.get.form = %%-js-fetch-option-form-%%

### option: APIRequestContext.get.form = %%-python-fetch-option-form-%%

### option: APIRequestContext.get.form = %%-csharp-fetch-option-form-%%

### option: APIRequestContext.get.multipart = %%-js-fetch-option-multipart-%%

### option: APIRequestContext.get.multipart = %%-python-fetch-option-multipart-%%

### option: APIRequestContext.get.multipart = %%-csharp-fetch-option-multipart-%%

### option: APIRequestContext.get.timeout = %%-js-python-csharp-fetch-option-timeout-%%

### option: APIRequestContext.get.signal = %%-input-signal-%%

### option: APIRequestContext.get.failOnStatusCode = %%-js-python-csharp-fetch-option-failonstatuscode-%%

### option: APIRequestContext.get.ignoreHTTPSErrors = %%-js-python-csharp-fetch-option-ignorehttpserrors-%%

### option: APIRequestContext.get.maxRedirects = %%-js-python-csharp-fetch-option-maxredirects-%%

### option: APIRequestContext.get.maxRetries = %%-js-python-csharp-fetch-option-maxretries-%%

## async method: APIRequestContext.head
- returns: <[APIResponse]>

Sends HTTP(S) [HEAD](https://developer.mozilla.org/en-US/docs/Web/HTTP/Methods/HEAD) request and returns its response.
The method will populate request cookies from the context and update
context cookies from the response. The method will automatically follow redirects.

### param: APIRequestContext.head.url = %%-fetch-param-url-%%

### option: APIRequestContext.head.params = %%-js-fetch-option-params-%%

### param: APIRequestContext.head.params = %%-java-fetch-params-%%

### option: APIRequestContext.head.params = %%-python-fetch-option-params-%%

### option: APIRequestContext.head.params = %%-csharp-fetch-option-params-%%

### option: APIRequestContext.head.paramsString = %%-csharp-fetch-option-paramsString-%%

### option: APIRequestContext.head.headers = %%-js-python-csharp-fetch-option-headers-%%

### option: APIRequestContext.head.data = %%-js-python-csharp-fetch-option-data-%%

### option: APIRequestContext.head.form = %%-python-fetch-option-form-%%

### option: APIRequestContext.head.form = %%-js-fetch-option-form-%%

### option: APIRequestContext.head.form = %%-csharp-fetch-option-form-%%

### option: APIRequestContext.head.multipart = %%-js-fetch-option-multipart-%%

### option: APIRequestContext.head.multipart = %%-python-fetch-option-multipart-%%

### option: APIRequestContext.head.multipart = %%-csharp-fetch-option-multipart-%%

### option: APIRequestContext.head.timeout = %%-js-python-csharp-fetch-option-timeout-%%

### option: APIRequestContext.head.signal = %%-input-signal-%%

### option: APIRequestContext.head.failOnStatusCode = %%-js-python-csharp-fetch-option-failonstatuscode-%%

### option: APIRequestContext.head.ignoreHTTPSErrors = %%-js-python-csharp-fetch-option-ignorehttpserrors-%%

### option: APIRequestContext.head.maxRedirects = %%-js-python-csharp-fetch-option-maxredirects-%%

### option: APIRequestContext.head.maxRetries = %%-js-python-csharp-fetch-option-maxretries-%%

## async method: APIRequestContext.patch
- returns: <[APIResponse]>

Sends HTTP(S) [PATCH](https://developer.mozilla.org/en-US/docs/Web/HTTP/Methods/PATCH) request and returns its response.
The method will populate request cookies from the context and update
context cookies from the response. The method will automatically follow redirects.

### param: APIRequestContext.patch.url = %%-fetch-param-url-%%

### option: APIRequestContext.patch.params = %%-js-fetch-option-params-%%

### param: APIRequestContext.patch.params = %%-java-fetch-params-%%

### option: APIRequestContext.patch.params = %%-python-fetch-option-params-%%

### option: APIRequestContext.patch.params = %%-csharp-fetch-option-params-%%

### option: APIRequestContext.patch.paramsString = %%-csharp-fetch-option-paramsString-%%

### option: APIRequestContext.patch.headers = %%-js-python-csharp-fetch-option-headers-%%

### option: APIRequestContext.patch.data = %%-js-python-csharp-fetch-option-data-%%

### option: APIRequestContext.patch.form = %%-js-fetch-option-form-%%

### option: APIRequestContext.patch.form = %%-python-fetch-option-form-%%

### option: APIRequestContext.patch.form = %%-csharp-fetch-option-form-%%

### option: APIRequestContext.patch.multipart = %%-js-fetch-option-multipart-%%

### option: APIRequestContext.patch.multipart = %%-python-fetch-option-multipart-%%

### option: APIRequestContext.patch.multipart = %%-csharp-fetch-option-multipart-%%

### option: APIRequestContext.patch.timeout = %%-js-python-csharp-fetch-option-timeout-%%

### option: APIRequestContext.patch.signal = %%-input-signal-%%

### option: APIRequestContext.patch.failOnStatusCode = %%-js-python-csharp-fetch-option-failonstatuscode-%%

### option: APIRequestContext.patch.ignoreHTTPSErrors = %%-js-python-csharp-fetch-option-ignorehttpserrors-%%

### option: APIRequestContext.patch.maxRedirects = %%-js-python-csharp-fetch-option-maxredirects-%%

### option: APIRequestContext.patch.maxRetries = %%-js-python-csharp-fetch-option-maxretries-%%

## async method: APIRequestContext.post
- returns: <[APIResponse]>

Sends HTTP(S) [POST](https://developer.mozilla.org/en-US/docs/Web/HTTP/Methods/POST) request and returns its response.
The method will populate request cookies from the context and update
context cookies from the response. The method will automatically follow redirects.

**Usage**

JSON objects can be passed directly to the request:

```js
await request.post('https://example.com/api/createBook', {
  data: {
    title: 'Book Title',
    author: 'John Doe',
  }
});
```

To send form data to the server use `form` option. Its value will be encoded into the request body with `application/x-www-form-urlencoded` encoding (see below how to use `multipart/form-data` form encoding to send files):

```js
await request.post('https://example.com/api/findBook', {
  form: {
    title: 'Book Title',
    author: 'John Doe',
  }
});
```

The common way to send file(s) in the body of a request is to upload them as form fields with `multipart/form-data` encoding. Use [FormData] to construct request body and pass it to the request as `multipart` parameter:

```js
const form = new FormData();
form.set('name', 'John');
form.append('name', 'Doe');
// Send two file fields with the same name.
form.append('file', new File(['console.log(2024);'], 'f1.js', { type: 'text/javascript' }));
form.append('file', new File(['hello'], 'f2.txt', { type: 'text/plain' }));
await request.post('https://example.com/api/uploadForm', {
  multipart: form
});
```

### param: APIRequestContext.post.url = %%-fetch-param-url-%%

### option: APIRequestContext.post.params = %%-js-fetch-option-params-%%

### param: APIRequestContext.post.params = %%-java-fetch-params-%%

### option: APIRequestContext.post.params = %%-python-fetch-option-params-%%

### option: APIRequestContext.post.params = %%-csharp-fetch-option-params-%%

### option: APIRequestContext.post.paramsString = %%-csharp-fetch-option-paramsString-%%

### option: APIRequestContext.post.headers = %%-js-python-csharp-fetch-option-headers-%%

### option: APIRequestContext.post.data = %%-js-python-csharp-fetch-option-data-%%

### option: APIRequestContext.post.form = %%-js-fetch-option-form-%%

### option: APIRequestContext.post.form = %%-python-fetch-option-form-%%

### option: APIRequestContext.post.form = %%-csharp-fetch-option-form-%%

### option: APIRequestContext.post.multipart = %%-js-fetch-option-multipart-%%

### option: APIRequestContext.post.multipart = %%-python-fetch-option-multipart-%%

### option: APIRequestContext.post.multipart = %%-csharp-fetch-option-multipart-%%

### option: APIRequestContext.post.timeout = %%-js-python-csharp-fetch-option-timeout-%%

### option: APIRequestContext.post.signal = %%-input-signal-%%

### option: APIRequestContext.post.failOnStatusCode = %%-js-python-csharp-fetch-option-failonstatuscode-%%

### option: APIRequestContext.post.ignoreHTTPSErrors = %%-js-python-csharp-fetch-option-ignorehttpserrors-%%

### option: APIRequestContext.post.maxRedirects = %%-js-python-csharp-fetch-option-maxredirects-%%

### option: APIRequestContext.post.maxRetries = %%-js-python-csharp-fetch-option-maxretries-%%

## async method: APIRequestContext.put
- returns: <[APIResponse]>

Sends HTTP(S) [PUT](https://developer.mozilla.org/en-US/docs/Web/HTTP/Methods/PUT) request and returns its response.
The method will populate request cookies from the context and update
context cookies from the response. The method will automatically follow redirects.

### param: APIRequestContext.put.url = %%-fetch-param-url-%%

### option: APIRequestContext.put.params = %%-js-fetch-option-params-%%

### param: APIRequestContext.put.params = %%-java-fetch-params-%%

### option: APIRequestContext.put.params = %%-python-fetch-option-params-%%

### option: APIRequestContext.put.params = %%-csharp-fetch-option-params-%%

### option: APIRequestContext.put.paramsString = %%-csharp-fetch-option-paramsString-%%

### option: APIRequestContext.put.headers = %%-js-python-csharp-fetch-option-headers-%%

### option: APIRequestContext.put.data = %%-js-python-csharp-fetch-option-data-%%

### option: APIRequestContext.put.form = %%-python-fetch-option-form-%%

### option: APIRequestContext.put.form = %%-js-fetch-option-form-%%

### option: APIRequestContext.put.form = %%-csharp-fetch-option-form-%%

### option: APIRequestContext.put.multipart = %%-js-fetch-option-multipart-%%

### option: APIRequestContext.put.multipart = %%-python-fetch-option-multipart-%%

### option: APIRequestContext.put.multipart = %%-csharp-fetch-option-multipart-%%

### option: APIRequestContext.put.timeout = %%-js-python-csharp-fetch-option-timeout-%%

### option: APIRequestContext.put.signal = %%-input-signal-%%

### option: APIRequestContext.put.failOnStatusCode = %%-js-python-csharp-fetch-option-failonstatuscode-%%

### option: APIRequestContext.put.ignoreHTTPSErrors = %%-js-python-csharp-fetch-option-ignorehttpserrors-%%

### option: APIRequestContext.put.maxRedirects = %%-js-python-csharp-fetch-option-maxredirects-%%

### option: APIRequestContext.put.maxRetries = %%-js-python-csharp-fetch-option-maxretries-%%

## async method: APIRequestContext.storageState
- returns: "StorageState" <[Object]>
  - `cookies` "StorageStateCookie" <[Array]<[Object]>>
    - `name` <[string]>
    - `value` <[string]>
    - `domain` <[string]>
    - `path` <[string]>
    - `expires` <[float]> Unix time in seconds.
    - `httpOnly` <[boolean]>
    - `secure` <[boolean]>
    - `sameSite` "SameSiteAttribute" <"Strict"|"Lax"|"None">
  - `origins` "OriginState" <[Array]<[Object]>>
    - `origin` <[string]>
    - `localStorage` "LocalStorageEntry" <[Array]<[Object]>>
      - `name` <[string]>
      - `value` <[string]>

Returns storage state for this request context, contains current cookies and local storage snapshot if it was passed to the constructor.

## property: APIRequestContext.tracing
- type: <[Tracing]>

Tracing recorder for requests made through this API request context.
