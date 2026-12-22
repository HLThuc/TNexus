# Transport API

This document describes the device-token HTTP API for sending and reading telemetry and device attributes. The routes are under `/api/v1/transport` and use the device token in the URL instead of JWT authentication.

## Authentication and common behavior

Use the device token assigned to the target device as `:deviceToken` in each route. Requests are subject to IP and per-device rate limits. An unknown token returns `404`; rejected rate-limited requests return `429`.

Send JSON request bodies with `Content-Type: application/json`. Telemetry and attribute values can be JSON-compatible values: strings, numbers, booleans, objects, arrays, or `null`.

## Telemetry

### Set telemetry

`POST /api/v1/transport/:deviceToken/telemetry`

Body:

```json
{
  "data": {
    "temperature": 27,
    "enabled": true
  }
}
```

`data` must be a non-empty JSON object. Metric names are limited to 64 characters.

Successful response:

```json
{
  "success": true
}
```

### Get latest telemetry

`GET /api/v1/transport/:deviceToken/telemetry`

An optional `metricName` query parameter filters the result. It may be repeated or comma-separated; for example, `?metricName=temperature,enabled`.

Successful response:

```json
{
  "success": true,
  "data": {
    "temperature": {
      "timestamp": 1735689600000,
      "value": 27
    }
  }
}
```

Each metric in `data` contains its latest value and timestamp. With no filter, the response includes all available latest metrics.

### Get one latest telemetry value

`GET /api/v1/transport/:deviceToken/telemetry/:metricName/value`

Returns the metric value directly, without the success/data envelope. Returns `404` if the metric is not found.

## Attributes

Attribute operations require a scope path segment. Supported scopes are `CLIENT`, `SERVER`, and `SHARED`.

### Set attributes

`POST /api/v1/transport/:deviceToken/attributes/:scope`

Body:

```json
{
  "data": {
    "status": "ok",
    "metadata": {
      "online": true
    }
  }
}
```

`data` must be a non-empty JSON object.

Successful response:

```json
{
  "success": true
}
```

### Get attributes

`GET /api/v1/transport/:deviceToken/attributes/:scope`

An optional `metricName` query parameter filters the result. It may be repeated or comma-separated; for example, `?metricName=status,metadata`.

Successful response:

```json
{
  "success": true,
  "data": {
    "status": {
      "timestamp": 1735689600000,
      "value": "ok"
    }
  }
}
```

Each returned attribute contains its value and timestamp. With no filter, the response includes all available attributes in the selected scope.

### Get one attribute value

`GET /api/v1/transport/:deviceToken/attributes/:scope/:metricName/value`

Returns the attribute value directly, without the success/data envelope. Returns `404` if the attribute is not found.

## Error responses

The API uses standard HTTP status codes. `400` indicates invalid request parameters or body; `404` indicates an unknown device token or missing requested metric; and `429` indicates a rate limit was exceeded. A successful set request responds with `{ "success": true }`; list/get requests wrap data in `{ "success": true, "data": ... }`, except the single-value routes, which return the value directly.
