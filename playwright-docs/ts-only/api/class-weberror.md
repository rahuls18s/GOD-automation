# class: WebError

[WebError] class represents an unhandled exception thrown in the page. It is dispatched via the [`event: BrowserContext.webError`] event.

```js
// Log all uncaught errors to the terminal
context.on('weberror', webError => {
  console.log(`Uncaught exception: "${webError.error()}"`);
});

// Navigate to a page with an exception.
await page.goto('data:text/html,<script>throw new Error("Test")</script>');
```

## method: WebError.page
- returns: <[null]|[Page]>

The page that produced this unhandled exception, if any.

## method: WebError.error
- returns: <[Error]>

Unhandled error that was thrown.

## method: WebError.location
- returns: "WebErrorLocation" <[Object]>
  - `url` <[string]> URL of the resource.
  - `line` <[int]> 0-based line number in the resource.
  - `column` <[int]> 0-based column number in the resource.
