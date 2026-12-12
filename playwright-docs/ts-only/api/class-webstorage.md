# class: WebStorage

WebStorage exposes the page's `localStorage` or `sessionStorage` for the current origin via an async,
[browser-consistent](https://developer.mozilla.org/en-US/docs/Web/API/Storage) API.

Instances are accessed through [`property: Page.localStorage`] and [`property: Page.sessionStorage`].

```js
await page.goto('https://example.com');
await page.localStorage.setItem('token', 'abc');
const token = await page.localStorage.getItem('token');
const all = await page.localStorage.items();
await page.localStorage.removeItem('token');
await page.localStorage.clear();
```

## async method: WebStorage.items
- returns: "WebStorageItem" <[Array]<[Object]>>
  - `name` <[string]>
  - `value` <[string]>

Returns all items in the storage as name/value pairs.

## async method: WebStorage.getItem
- returns: <[null]|[string]>

Returns the value for the given [`param: WebStorage.getItem.name`] if present.

### param: WebStorage.getItem.name
- `name` <[string]>

Name of the item to retrieve.

## async method: WebStorage.setItem

Sets the value for the given [`param: WebStorage.setItem.name`]. Overwrites any existing value for that name.

### param: WebStorage.setItem.name
- `name` <[string]>

Name of the item to set.

### param: WebStorage.setItem.value
- `value` <[string]>

New value for the item.

## async method: WebStorage.removeItem

Removes the item with the given [`param: WebStorage.removeItem.name`]. No-op if the item is absent.

### param: WebStorage.removeItem.name
- `name` <[string]>

Name of the item to remove.

## async method: WebStorage.clear

Removes all items from the storage.
