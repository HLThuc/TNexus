# MQTT Guide

This guide describes the MQTT broker connection and device topic flows implemented by TNexus. The broker authenticates MQTT clients and checks publish/subscribe permissions through the backend; the backend then consumes telemetry, attribute, RPC-response, and device-status messages.

## Broker connection

The Compose broker exposes MQTT TCP on port `1883` and MQTT over WebSocket on port `9001` by default. Production Mosquitto configuration also listens on TLS port `8883`. Ports may be changed through the root Compose environment configuration.

MQTT clients must authenticate with a username and password. The broker delegates client authentication and topic ACL checks to backend endpoints. The backend service connects internally to `mqtt://mosquitto:1883` using `MQTT_BACKEND_USERNAME` and `MQTT_BACKEND_PASSWORD`; do not use those backend credentials in device clients.

## Topic structure

Device data topics use this prefix:

```text
v1/devices/:deviceToken/:scope
```

`:deviceToken` is the device UUID token. Supported scopes are:

- `telemetry` — publish a telemetry JSON object for ingestion.
- `attributes` — publish a client-attribute JSON object for ingestion.
- `rpc` — carry RPC requests and responses.

The effective topics a client may publish or subscribe to depend on its backend-authorized MQTT ACL. The topic prefix alone does not grant access.

## Subscribe-able topics

Device clients can subscribe to these topics when their token matches the MQTT username and client ID, and the broker ACL authorizes the requested operation:

| Topic                                           | Purpose                                |
| ----------------------------------------------- | -------------------------------------- |
| `v1/devices/:deviceToken/attributes/downstream` | Receive downstream attribute messages. |
| `v1/devices/:deviceToken/rpc/oneway/request/+`  | Receive one-way RPC requests.          |
| `v1/devices/:deviceToken/rpc/twoway/request/+`  | Receive two-way RPC requests.          |

Attribute response topics are omitted because they are intended for one-time subscriptions matching an individual request ID, rather than standing subscriptions.

The backend service also subscribes internally to telemetry, attribute, two-way RPC response, and device-status response topics. Those subscriptions are for backend processing and are not device-client topics.

## Telemetry ingestion

Publish a JSON object to:

```text
v1/devices/:deviceToken/telemetry
```

Example payload:

```json
{
  "temperature": 27,
  "enabled": true
}
```

The backend parses the payload as JSON and persists it only when it is a plain JSON object and the device rate limit permits the write. Metric values may be JSON-compatible values. The backend subscribes using QoS 1 and a shared consumer group.

## Client attribute ingestion

Publish a JSON object to:

```text
v1/devices/:deviceToken/attributes
```

Example payload:

```json
{
  "status": "ok",
  "metadata": {
    "online": true
  }
}
```

MQTT attribute ingestion writes to the device's `CLIENT` attribute scope. Payloads must parse as plain JSON objects and are subject to the device attribute write rate limit. The backend subscribes using QoS 1 and a shared consumer group.

## Get client or shared attributes

Publish a request to one of these topics:

```text
v1/devices/:deviceToken/attributes/client/request/:requestId
v1/devices/:deviceToken/attributes/shared/request/:requestId
```

`:requestId` is a correlation identifier chosen by the requester. The request payload must be a JSON object containing a `keys` array of attribute names to retrieve. An empty array returns all attributes in the requested scope:

```json
{
  "keys": ["status", "temperature"]
}
```

To retrieve all attributes in the selected scope:

```json
{
  "keys": []
}
```

The worker applies the device attribute-read rate limit and replies on the matching response topic:

```text
v1/devices/:deviceToken/attributes/client/response/:requestId
v1/devices/:deviceToken/attributes/shared/response/:requestId
```

The response payload is a JSON object keyed by the requested attribute names. Each returned attribute contains its value and timestamp, for example:

```json
{
  "status": {
    "value": "ok",
    "timestamp": 1735689600000
  }
}
```

The client must be authorized to publish to the request topic and subscribe to the corresponding response topic. The worker handles `client` and `shared` scopes; it does not serve `server` attributes through this request flow.

## RPC response

Two-way RPC response topics use this structure:

```text
v1/devices/:deviceToken/rpc/twoway/response/:rpcId
```

The backend forwards the response payload as a string to the RPC handler identified by `:rpcId`. RPC request payload and subscription details are governed by the device's authorized topic ACL.

## Authorization and processing notes

- The Mosquitto plugin checks username/password credentials through the backend and checks each publish/subscribe operation through backend ACL authorization.
- Successful authentication and ACL decisions are cached by the broker plugin for 600 seconds in the checked-in Mosquitto configurations.
- Broker ACL permissions are based on the authenticated user, client ID, topic, and requested operation.
- Incoming telemetry and client-attribute messages are rate-limited per device. Messages denied by the device rate limit are ignored by the backend handler.
- Invalid device tokens, unknown devices, unsupported scopes, malformed JSON, or non-object telemetry/attribute payloads are not ingested.
- The backend subscribes to telemetry and attribute topics through shared subscriptions, so multiple backend consumers can share message processing.
