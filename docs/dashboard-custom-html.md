# TNexus Custom Dashboard Guide

## Open Custom Mode

1. Open **Dashboard**.
2. If the dashboard is already in custom mode, click **Edit**. If it is in preset mode, click **Edit**, then **Custom**.
3. Enter an HTML fragment in the editor. Click **Preview** to run the unsaved HTML in the sandbox, then return to edit and click **Save** to persist it.
4. Click **Preset** to switch to preset editing. The saved preset configuration is retained when custom HTML is saved. To discard an unsaved custom edit, switch to **Preset** and click **Cancel**.

If the dashboard is in custom mode but has no HTML yet, the page displays an empty-state message with an **Edit Custom** button instead of a blank frame.

## Sandbox and Security

Custom content runs in an iframe with `sandbox="allow-scripts"`; it does not receive `allow-same-origin`. The iframe cannot read the parent page, browser storage, or authentication tokens. It communicates with the app using `window.postMessage` through the injected SDK.

The iframe Content Security Policy allows inline scripts and styles, plus `data:` and `blob:` images. It blocks network connections and external scripts/styles. Use inline CSS and JavaScript. Do not use `fetch`, XMLHttpRequest, or direct WebSocket connections; use the SDK instead.

## Subscribe to live device values

```js
on(deviceId, scope, metricName, callback);
```

Supported subscription scopes are `TELEMETRY`, `CLIENT_ATTRIBUTE`, `SERVER_ATTRIBUTE`, and `SHARED_ATTRIBUTE`. Hyphenated attribute scope names are also normalized. `RPC` is not a WebSocket data scope; use an API call for RPC actions.

The callback receives an update shaped like:

```js
{
	deviceId: "1",
	scope: "TELEMETRY",
	metricName: "temperature",
	value: 23.5,
	timestamp: 1793441649177
}
```

`on()` returns an unsubscribe function. Call it when the listener is no longer needed:

```js
const stopTemperature = on("1", "TELEMETRY", "temperature", (update) => {
  document.querySelector("#temperature").textContent = `${update.value} °C`;
});

// Later, when this listener is no longer needed:
stopTemperature();
```

The Vue app manages one WebSocket connection and subscribes only to channels needed by the active dashboard. When the custom preview closes, its subscriptions are removed.

## Call authenticated REST APIs

```js
api(endpoint, options); // Returns a Promise
```

Requests must use an `/api/v1/...` endpoint and one of `GET`, `POST`, `PUT`, `PATCH`, or `DELETE`. The app adds the current user's authorization header; the token is never passed into the iframe. `options.body` may be a JSON object or a JSON string. The Promise resolves to the API response envelope, typically `{ success, data, ... }`.

Example: load the latest temperature value, then continue receiving live updates:

```html
<section class="card">
  <h1>Room temperature</h1>
  <strong id="temperature">Loading…</strong>
  <p id="updated-at"></p>
</section>

<style>
  body {
    margin: 0;
    padding: 24px;
    background: #f7f8ff;
    font-family: sans-serif;
  }
  .card {
    max-width: 420px;
    padding: 24px;
    border-radius: 16px;
    background: white;
  }
  strong {
    color: #4f46c7;
    font-size: 40px;
  }
</style>

<script>
  const deviceId = "1";
  const metricName = "temperature";

  function showReading(value, timestamp) {
    document.querySelector("#temperature").textContent = `${value} °C`;
    document.querySelector("#updated-at").textContent = timestamp
      ? new Date(Number(timestamp)).toLocaleString()
      : "Live update";
  }

  api(`/api/v1/telemetry/devices/${deviceId}/latest?metricName=${metricName}`)
    .then((response) => {
      const reading = response.data?.[metricName];
      if (reading) showReading(reading.value, reading.timestamp);
    })
    .catch((error) => {
      document.querySelector("#temperature").textContent = "Unavailable";
      console.error("Could not load the latest reading:", error);
    });

  on(deviceId, "TELEMETRY", metricName, (update) => {
    showReading(update.value, update.timestamp);
  });
</script>
```

Replace the example device ID and metric with values available to the signed-in user. Start by previewing a simple fragment such as `<h1>My custom dashboard</h1>` before adding API calls or subscriptions.

## Quick data access with `getData()` and `setData()`

The custom dashboard SDK includes convenience wrappers for reading and writing a single device metric without building an API URL yourself. Both functions return a Promise and communicate with the Vue app through the sandbox bridge; authentication remains in the parent app.

```js
getData(deviceId, scope, metricName); // Promise resolving to the metric value
setData(deviceId, scope, metricName, value); // Promise resolving after a successful write
```

Supported scopes are `TELEMETRY`, `CLIENT_ATTRIBUTE`, `SERVER_ATTRIBUTE`, and `SHARED_ATTRIBUTE`. `RPC` is not supported by these data wrappers. Attribute scopes are converted to the API paths `CLIENT`, `SERVER`, and `SHARED` respectively.

### Read a telemetry or attribute value

`getData()` calls the latest telemetry endpoint for `TELEMETRY`, or the attributes endpoint for an attribute scope. It extracts the requested metric and resolves to its `value` (rather than the full API response envelope). If the metric is not present, the Promise resolves to `undefined`.

```js
getData("1", "SHARED_ATTRIBUTE", "status")
  .then((value) => {
    document.querySelector("#status").textContent = String(
      value ?? "Unavailable",
    );
  })
  .catch((error) => {
    console.error("Could not load the status:", error);
  });
```

### Write a telemetry or attribute value

`setData()` posts `{ data: { [metricName]: value } }` to the matching telemetry or attribute endpoint. `CLIENT_ATTRIBUTE` is read-only and writes to it reject with an error; use `SERVER_ATTRIBUTE` or `SHARED_ATTRIBUTE` when the device value should be changed.

```js
setData("1", "SHARED_ATTRIBUTE", "status", "ON")
  .then(() => {
    console.log("Status updated");
  })
  .catch((error) => {
    console.error("Could not update the status:", error);
  });
```

The custom editor's **Quick access** panel can build and insert starter snippets for either operation. Enter a device ID, scope, and metric name; for a write, also enter a value. JSON values such as `25`, `true`, or `{"mode":"auto"}` are inserted as their corresponding JavaScript values. Other input is inserted as plain text. The generated snippet is ordinary editable JavaScript, so it can be customized freely. For reusable dashboards, replace example device IDs and metric names with values available to the signed-in user.

## Troubleshooting

- **The custom view looks blank:** Check whether the custom HTML is empty. The app shows an empty-state prompt when no HTML is saved. Otherwise, click **Edit**, add a visible element, and use **Preview**.
- **A live value does not update:** Confirm the device ID, metric name, and scope match the incoming device data. Register the listener with `on()` while the custom preview is active.
- **An API call fails:** Confirm the path begins with `/api/v1/`, the endpoint is available to the signed-in user, and the request method/body match that endpoint. Inspect the browser console for the rejected Promise error.
- **External images or libraries do not load:** External network access is intentionally blocked in the sandbox. Inline the needed CSS/JavaScript or use data/blob images.
