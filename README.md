# Reproduction: `except` inside `prefix` is not path-scoped

Demonstrates that `except` handlers inside a `prefix` are **not** scoped to that prefix's routes,
contrary to what the [Multiple Handlers and Nesting docs](https://docs.rwsdk.com/reference/sdk-router/#multiple-handlers-and-nesting) imply.

## Setup

```bash
pnpm install
pnpm dev
```

## Steps to reproduce

With the dev server running:

```bash
# Expected per docs: [GLOBAL HANDLER] home route error
# Actual:            [ADMIN HANDLER] home route error
curl http://localhost:5173/

# Expected per docs: [ADMIN HANDLER] admin dashboard error
# Actual:            [ADMIN HANDLER] admin dashboard error  (correct)
curl http://localhost:5173/admin/dashboard
```

## What the docs say

The [docs example](https://docs.rwsdk.com/reference/sdk-router/#multiple-handlers-and-nesting) shows:

```js
defineApp([
  except((error) => {
    return <GlobalErrorPage error={error} />;
  }),

  prefix("/admin", [
    except((error) => {
      if (error instanceof PermissionError) {
        return new Response("Admin Access Denied", { status: 403 });
      }
      // Return nothing (void) to let it bubble up to the global handler
    }),

    route("/dashboard", AdminDashboard),
    route("/settings", AdminSettings),
  ]),

  route("/", Home),
]);
```

And states:

> An error in /admin/dashboard is first checked by the admin-specific handler.
> If the admin handler doesn't handle it (returns void), the error bubbles up to the global handler.
> **Errors in other routes (like /) are handled by the global handler.**

The last point is misleading. The admin `except` handler is **not** skipped for `/` errors — it runs for every route compiled after it in the flat array. The docs example only appears to work correctly because the admin handler returns `void` for non-`PermissionError`s, letting those errors continue to the global handler. But the admin handler still executes for `/` errors.

## Why it happens

`except` handlers inside a `prefix` are passed through unchanged — the `prefix` function attaches no path metadata to them:

```js
// rwsdk/dist/runtime/lib/router.js
if ("__rwExcept" in r && r.__rwExcept === true) {
  return r;  // passed through as-is, no path info added
}
```

The compiled route array is flat. When a route throws, `executeExceptHandlers` walks **backwards** from that route's index with no path filtering:

```js
async function executeExceptHandlers(error, startIndex) {
  for (let i = startIndex; i >= 0; i--) {
    const route = compiledRoutes[i];
    if (isExceptHandler(route)) {
      const result = await route.handler.handler(error, getRequestInfo());
      // ...
    }
  }
}
```

So for a compiled array like:

```
[0] except(globalHandler)
[1] except(adminHandler)   ← inside prefix('/admin'), but no path info attached
[2] route('/admin/dashboard')
[3] route('/')
```

When `/` (index 3) throws, the backwards walk finds `adminHandler` at index 1 **before** `globalHandler` at index 0. The admin handler runs first, regardless of the request path.

## Practical impact

The docs pattern creates the false impression that `except` inside a `prefix` is path-scoped. Developers following the docs pattern are implicitly relying on their inner handler returning `void` for all unintended error types to avoid catching errors from unrelated routes. A handler that returns a `Response` for all errors (reasonable for API error formatting, for example) will silently catch errors from routes outside its prefix.

## Suggested docs fix

The docs should clarify that `except` inside a `prefix` is **not** path-scoped, and that the "bubble up" pattern works only because the handler selectively returns `void`. Something like:

> **Note:** `except` handlers are not path-scoped, even when nested inside a `prefix`. The handler runs for any route compiled after it in the array. Returning `void` passes the error to the next handler — this is how the admin handler avoids catching non-admin errors in the example above, not because of any path filtering.
