<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import mqtt, { type MqttClient } from 'mqtt'
import type { QoS } from 'mqtt-packet'
import WorkspaceLayout from '@/components/WorkspaceLayout.vue'
import BaseSelect, { type SelectOption } from '@/components/base/BaseSelect.vue'

type MessageType = 'telemetry' | 'attributes' | 'custom'
type SubscriptionType = 'attributes/downstream' | 'rpc/oneway/request/+' | 'rpc/twoway/request/+' | 'custom'
type LogEntry = { id: number; time: string; topic: string; payload: string; kind: string }
type PendingRequest = { timer: number; scope: 'client' | 'shared' }

const brokerUrl = ref(import.meta.env.VITE_MQTT_WS_URL || 'wss://mqtt.thuchl.io.vn:9001')
const deviceToken = ref('')
const password = '1'
const keepAlive = ref(60)
const cleanSession = ref(true)
const isConnecting = ref(false)
const client = shallowRef<MqttClient | null>(null)
const connectionLabel = ref('Disconnected')
const connectionError = ref('')

const subscriptionType = ref<SubscriptionType>('attributes/downstream')
const subscriptionTopic = ref('')
const subscriptionQos = ref<QoS>(1)
const messageType = ref<MessageType>('telemetry')
const publishTopic = ref('')
const publishQos = ref<QoS>(1)
const retain = ref(false)
const metric = ref('temperature')
const metricValue = ref('28.5')
const customPayload = ref('')
const attributeScope = ref<'client' | 'shared'>('client')
const attributeKeys = ref('')
const attributeQos = ref<QoS>(1)
const entries = ref<LogEntry[]>([])
const pendingRequests = new Map<string, PendingRequest>()
const subscriptionTypeOptions: SelectOption[] = [
  { value: 'attributes/downstream', label: 'Attributes downstream' },
  { value: 'rpc/oneway/request/+', label: 'RPC one-way request' },
  { value: 'rpc/twoway/request/+', label: 'RPC two-way request' },
  { value: 'custom', label: 'Custom topic' },
]
const messageTypeOptions: SelectOption[] = [
  { value: 'telemetry', label: 'Telemetry' },
  { value: 'attributes', label: 'Client attributes' },
  { value: 'custom', label: 'Custom message' },
]
const qosOptions: SelectOption[] = [
  { value: '0', label: '0 · At most once' },
  { value: '1', label: '1 · At least once' },
  { value: '2', label: '2 · Exactly once' },
]
const qosShortOptions: SelectOption[] = [
  { value: '0', label: '0' },
  { value: '1', label: '1' },
  { value: '2', label: '2' },
]
const sessionOptions: SelectOption[] = [
  { value: 'true', label: 'Clean' },
  { value: 'false', label: 'Persistent' },
]
const retainOptions: SelectOption[] = [
  { value: 'false', label: 'No' },
  { value: 'true', label: 'Yes' },
]
const attributeScopeOptions: SelectOption[] = [
  { value: 'client', label: 'Client attributes' },
  { value: 'shared', label: 'Shared attributes' },
]
let nextEntryId = 0

const isConnected = computed(() => connectionLabel.value === 'Connected')
const baseTopic = computed(() => `v1/devices/${deviceToken.value.trim()}`)
const generatedPayload = computed(() => {
  if (messageType.value === 'custom') return customPayload.value
  let value: unknown = metricValue.value
  try {
    value = JSON.parse(metricValue.value)
  } catch {
    // Keep non-JSON values as strings.
  }
  return JSON.stringify({ [metric.value.trim() || 'metric']: value }, null, 2)
})
const payload = computed({
  get: () => (messageType.value === 'custom' ? customPayload.value : generatedPayload.value),
  set: (value: string) => {
    if (messageType.value === 'custom') customPayload.value = value
    else {
      customPayload.value = value
      messageType.value = 'custom'
    }
  },
})

function syncTopics(): void {
  subscriptionTopic.value =
    subscriptionType.value === 'custom'
      ? ''
      : `${baseTopic.value}/${subscriptionType.value}`
  if (messageType.value !== 'custom') publishTopic.value = `${baseTopic.value}/${messageType.value}`
}

function addEntry(topic: string, value: string, kind: string): void {
  entries.value.unshift({
    id: ++nextEntryId,
    time: new Date().toLocaleTimeString(),
    topic,
    payload: value,
    kind,
  })
  if (entries.value.length > 100) entries.value.length = 100
}

function clearPendingRequests(): void {
  for (const request of pendingRequests.values()) window.clearTimeout(request.timer)
  pendingRequests.clear()
}

function disconnect(): void {
  const current = client.value
  client.value = null
  clearPendingRequests()
  isConnecting.value = false
  connectionLabel.value = 'Disconnected'
  if (current) current.end(true)
}

function connect(): void {
  if (isConnected.value) {
    disconnect()
    return
  }
  if (isConnecting.value) return
  connectionError.value = ''
  const url = brokerUrl.value.trim()
  const token = deviceToken.value.trim()
  if (!url || !token) {
    connectionError.value = 'Enter the WebSocket URL and device token.'
    return
  }

  isConnecting.value = true
  connectionLabel.value = 'Connecting…'
  try {
    const nextClient = mqtt.connect(url, {
      clientId: token,
      username: token,
      password,
      keepalive: Number(keepAlive.value) || 60,
      clean: cleanSession.value,
      reconnectPeriod: 0,
      connectTimeout: 10000,
    })
    client.value = nextClient
    nextClient.on('connect', () => {
      if (client.value !== nextClient) return
      isConnecting.value = false
      connectionLabel.value = 'Connected'
      addEntry(url, 'Connection established', 'SYS')
    })
    nextClient.on('reconnect', () => {
      if (client.value === nextClient) connectionLabel.value = 'Reconnecting…'
    })
    nextClient.on('close', () => {
      if (client.value !== nextClient) return
      isConnecting.value = false
      connectionLabel.value = 'Disconnected'
    })
    nextClient.on('error', (error) => {
      if (client.value !== nextClient) return
      connectionError.value = `MQTT error: ${error.message}`
    })
    nextClient.on('message', (topic, message) => {
      const text = message.toString()
      addEntry(topic, text, 'RECV')
      const pending = pendingRequests.get(topic)
      if (pending) {
        window.clearTimeout(pending.timer)
        pendingRequests.delete(topic)
      }
    })
  } catch (error) {
    client.value = null
    isConnecting.value = false
    connectionLabel.value = 'Disconnected'
    connectionError.value = error instanceof Error ? error.message : 'Unable to connect to broker.'
  }
}

function subscribe(): void {
  const topic = subscriptionTopic.value.trim()
  if (!client.value || !topic) return
  client.value.subscribe(topic, { qos: subscriptionQos.value }, (error, granted) => {
    if (error) {
      connectionError.value = `Subscribe failed: ${error.message}`
      return
    }
    addEntry(topic, `Subscribed (QoS ${granted?.[0]?.qos ?? subscriptionQos.value})`, 'SUB')
  })
}

function unsubscribe(): void {
  const topic = subscriptionTopic.value.trim()
  if (!client.value || !topic) return
  client.value.unsubscribe(topic, (error) => {
    if (error) {
      connectionError.value = `Unsubscribe failed: ${error.message}`
      return
    }
    addEntry(topic, 'Unsubscribed', 'UNSUB')
  })
}

function publish(): void {
  const topic = publishTopic.value.trim()
  if (!client.value || !topic) return
  try {
    JSON.parse(payload.value)
  } catch {
    connectionError.value = 'Payload must be valid JSON.'
    return
  }
  client.value.publish(topic, payload.value, { qos: publishQos.value, retain: retain.value }, (error) => {
    if (error) {
      connectionError.value = `Publish failed: ${error.message}`
      return
    }
    addEntry(topic, payload.value, 'PUB')
  })
}

function requestAttributes(): void {
  const current = client.value
  if (!current) return
  const scope = attributeScope.value
  const requestId = crypto.randomUUID()
  const requestTopic = `${baseTopic.value}/attributes/${scope}/request/${requestId}`
  const responseTopic = `${baseTopic.value}/attributes/${scope}/response/${requestId}`
  const keys = attributeKeys.value.split(',').map((key) => key.trim()).filter(Boolean)
  const requestPayload = JSON.stringify({ keys }, null, 2)

  current.subscribe(responseTopic, { qos: attributeQos.value }, (error) => {
    if (error) {
      connectionError.value = `Could not subscribe to attribute response: ${error.message}`
      return
    }
    const timer = window.setTimeout(() => {
      pendingRequests.delete(responseTopic)
      connectionError.value = `No response received for ${scope} attributes.`
    }, 15000)
    pendingRequests.set(responseTopic, { timer, scope })
    current.publish(requestTopic, requestPayload, { qos: attributeQos.value }, (publishError) => {
      if (publishError) {
        window.clearTimeout(timer)
        pendingRequests.delete(responseTopic)
        connectionError.value = `Attribute request failed: ${publishError.message}`
      } else addEntry(requestTopic, requestPayload, 'PUB')
    })
  })
}

function formatPayload(): void {
  try {
    payload.value = JSON.stringify(JSON.parse(payload.value), null, 2)
  } catch {
    connectionError.value = 'Payload must be valid JSON before formatting.'
  }
}

function clearLog(): void {
  entries.value = []
}

syncTopics()
onBeforeUnmount(disconnect)
</script>

<template>
  <WorkspaceLayout>
    <div class="mqtt-lab">
      <header class="lab-heading">
        <div>
          <p class="eyebrow">Device tools</p>
          <h2>MQTT Lab</h2>
          <p class="heading-description">Connect a device client and inspect MQTT messages in real time.</p>
        </div>
        <span class="connection-badge" :class="{ 'is-connected': isConnected }">
          <i aria-hidden="true"></i>{{ connectionLabel }}
        </span>
      </header>

      <section class="lab-panel connection-panel" aria-labelledby="connection-heading">
        <div class="panel-heading">
          <div><span class="panel-kicker">SESSION</span><h3 id="connection-heading">Broker connection</h3></div>
          <span class="protocol-tag">MQTT over WebSocket</span>
        </div>
        <div class="connection-fields">
          <label class="field field-broker"><span>WebSocket URL</span><input v-model="brokerUrl" type="url" autocomplete="url" placeholder="ws://localhost:9001" /></label>
          <label class="field field-token"><span>Device token</span><input v-model.trim="deviceToken" autocomplete="off" placeholder="Device UUID token" @input="syncTopics" /></label>
          <label class="field field-keepalive"><span>Keep alive</span><span class="input-suffix"><input v-model.number="keepAlive" type="number" min="10" max="1200" /><small>sec</small></span></label>
          <div class="field field-session"><span>Session</span><BaseSelect :model-value="String(cleanSession)" :options="sessionOptions" aria-label="MQTT session" @update:model-value="cleanSession = $event === 'true'" /></div>
          <button class="button button-primary connect-button" type="button" :disabled="isConnecting" @click="connect">{{ isConnecting ? 'Connecting…' : isConnected ? 'Disconnect' : 'Connect' }}</button>
        </div>
        <p class="credential-note">Username and client ID use the device token. Password is set to <strong>1</strong>.</p>
        <p v-if="connectionError" class="inline-error" role="alert">{{ connectionError }}</p>
      </section>

      <div class="lab-columns">
        <section class="lab-panel" aria-labelledby="subscribe-heading">
          <div class="panel-heading"><div><span class="panel-kicker">INCOMING</span><h3 id="subscribe-heading">Subscribe</h3></div><span class="panel-symbol" aria-hidden="true">↙</span></div>
          <div class="panel-fields">
            <div class="field"><span>Subscription type</span><BaseSelect :model-value="subscriptionType" :options="subscriptionTypeOptions" aria-label="Subscription type" @update:model-value="subscriptionType = $event as SubscriptionType; syncTopics()" /></div>
            <label class="field"><span>Topic</span><input v-model="subscriptionTopic" :placeholder="subscriptionType === 'custom' ? 'Enter topic' : ''" /></label>
            <div class="field"><span>QoS</span><BaseSelect :model-value="String(subscriptionQos)" :options="qosOptions" aria-label="Subscription QoS" @update:model-value="subscriptionQos = Number($event) as QoS" /></div>
            <div class="action-row"><button class="button button-primary" type="button" :disabled="!isConnected || !subscriptionTopic.trim()" @click="subscribe">Subscribe</button><button class="button button-secondary" type="button" :disabled="!isConnected || !subscriptionTopic.trim()" @click="unsubscribe">Unsubscribe</button></div>
          </div>
        </section>

        <section class="lab-panel" aria-labelledby="publish-heading">
          <div class="panel-heading"><div><span class="panel-kicker">OUTGOING</span><h3 id="publish-heading">Publish message</h3></div><span class="panel-symbol" aria-hidden="true">↗</span></div>
          <div class="panel-fields">
            <div class="field"><span>Message type</span><BaseSelect :model-value="messageType" :options="messageTypeOptions" aria-label="Message type" @update:model-value="messageType = $event as MessageType; syncTopics()" /></div>
            <label class="field"><span>Topic</span><input v-model="publishTopic" :placeholder="messageType === 'custom' ? 'Enter topic' : ''" /></label>
            <div v-if="messageType !== 'custom'" class="metric-fields">
              <label class="field"><span>Metric / attribute</span><input v-model="metric" placeholder="temperature" /></label>
              <label class="field"><span>Value</span><input v-model="metricValue" placeholder="28.5" /></label>
            </div>
            <label class="field payload-field"><span class="field-heading"><span>Payload</span><button class="format-button" type="button" @click="formatPayload">Format JSON</button></span><textarea v-model="payload" rows="6" spellcheck="false" aria-label="Publish payload"></textarea></label>
            <div class="publish-options">
              <div class="field"><span>QoS</span><BaseSelect :model-value="String(publishQos)" :options="qosShortOptions" aria-label="Publish QoS" @update:model-value="publishQos = Number($event) as QoS" /></div>
              <div class="field"><span>Retain</span><BaseSelect :model-value="String(retain)" :options="retainOptions" aria-label="Retain message" @update:model-value="retain = $event === 'true'" /></div>
              <button class="button button-primary" type="button" :disabled="!isConnected || !publishTopic.trim()" @click="publish">Publish</button>
            </div>
          </div>
        </section>
      </div>

      <section class="lab-panel attribute-panel" aria-labelledby="attributes-heading">
        <div class="panel-heading"><div><span class="panel-kicker">REQUEST / RESPONSE</span><h3 id="attributes-heading">Retrieve attributes</h3></div><span class="panel-symbol" aria-hidden="true">⌕</span></div>
        <div class="attribute-fields">
          <div class="field"><span>Scope</span><BaseSelect :model-value="attributeScope" :options="attributeScopeOptions" aria-label="Attribute scope" @update:model-value="attributeScope = $event as 'client' | 'shared'" /></div>
          <label class="field attribute-keys"><span>Keys <small>(leave blank to retrieve all)</small></span><input v-model="attributeKeys" placeholder="status, firmwareVersion" /></label>
          <div class="field"><span>QoS</span><BaseSelect :model-value="String(attributeQos)" :options="qosShortOptions" aria-label="Attribute request QoS" @update:model-value="attributeQos = Number($event) as QoS" /></div>
          <button class="button button-primary request-button" type="button" :disabled="!isConnected" @click="requestAttributes">Request attributes</button>
        </div>
        <p class="credential-note">A one-time response subscription is created before the request is published.</p>
      </section>

      <section class="lab-panel activity-panel" aria-labelledby="activity-heading">
        <div class="panel-heading activity-heading"><div><span class="panel-kicker">LIVE FEED</span><h3 id="activity-heading">Message activity <span class="entry-count">{{ entries.length }}</span></h3></div><button class="clear-button" type="button" :disabled="entries.length === 0" @click="clearLog">Clear log</button></div>
        <div v-if="entries.length" class="activity-list" aria-live="polite">
          <article v-for="entry in entries" :key="entry.id" class="activity-entry">
            <time>{{ entry.time }}</time><span class="entry-kind" :class="`kind-${entry.kind.toLowerCase()}`">{{ entry.kind }}</span>
            <div class="entry-content"><code class="entry-topic">{{ entry.topic }}</code><pre>{{ entry.payload }}</pre></div>
          </article>
        </div>
        <div v-else class="activity-empty"><span class="empty-mark" aria-hidden="true">⌁</span><strong>Nothing received yet</strong><span>Connect to a broker to see messages here.</span></div>
      </section>
    </div>
  </WorkspaceLayout>
</template>

<style scoped>
.mqtt-lab { display: grid; gap: 18px; color: #202438; }
.lab-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; margin-bottom: 2px; }
.lab-heading h2 { margin: 2px 0 5px; color: #202233; font-size: 25px; font-weight: 700; letter-spacing: -.7px; }
.eyebrow,.panel-kicker { margin: 0; color: #777d91; font-size: 10px; font-weight: 700; letter-spacing: .11em; text-transform: uppercase; }
.heading-description { margin: 0; color: #778198; font-size: 13px; }
.connection-badge { display: inline-flex; min-height: 29px; align-items: center; gap: 8px; padding: 0 11px; border: 1px solid #e1e4ed; border-radius: 16px; background: #fff; color: #737b8d; font-size: 11px; font-weight: 600; white-space: nowrap; }
.connection-badge i { width: 7px; height: 7px; border-radius: 50%; background: #a3a9b5; }
.connection-badge.is-connected { border-color: #ccebd9; background: #f1fbf5; color: #278653; }
.connection-badge.is-connected i { background: #35ac68; box-shadow: 0 0 0 3px #35ac681c; }
.lab-panel { min-width: 0; padding: 18px; border: 1px solid #e0e4ed; border-radius: 12px; background: #fff; box-shadow: 0 2px 8px rgb(32 39 65 / 3%); }
.panel-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 17px; }
.panel-heading h3 { display: flex; align-items: center; gap: 9px; margin: 4px 0 0; color: #272a3d; font-size: 15px; font-weight: 650; letter-spacing: -.15px; }
.protocol-tag { padding: 6px 9px; border: 1px solid #e6e7f0; border-radius: 6px; background: #f8f8fc; color: #727990; font-size: 10px; }
.panel-symbol { display: grid; width: 29px; height: 29px; place-items: center; border-radius: 8px; background: #f1f0ff; color: #625cf2; font-size: 17px; }
.connection-fields { display: grid; grid-template-columns: minmax(210px, 1.15fr) minmax(180px, 1fr) 105px 120px auto; align-items: end; gap: 11px; }
.field { display: flex; min-width: 0; flex-direction: column; gap: 7px; color: #4e566b; font-size: 11px; font-weight: 600; }
.field input,.field select,.field textarea { width: 100%; min-width: 0; min-height: 39px; padding: 0 11px; border: 1px solid #dfe3ec; border-radius: 7px; outline: none; background: #fff; color: #262a3d; font: inherit; font-size: 12px; font-weight: 400; transition: border-color 140ms, box-shadow 140ms; }
.field textarea { min-height: 118px; padding: 10px 11px; resize: vertical; font: 11px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace; }
.field input::placeholder,.field textarea::placeholder { color: #a1a8b7; }
.field input:focus,.field select:focus,.field textarea:focus { border-color: #928df4; box-shadow: 0 0 0 3px rgb(98 92 242 / 10%); }
.input-suffix { position: relative; }
.input-suffix input { padding-right: 34px; }
.input-suffix small { position: absolute; top: 12px; right: 10px; color: #8a91a2; font-size: 10px; font-weight: 400; }
.button { display: inline-flex; min-height: 39px; align-items: center; justify-content: center; gap: 7px; padding: 0 14px; border: 1px solid transparent; border-radius: 7px; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; transition: background 140ms, border-color 140ms, color 140ms; }
.button-primary { border-color: #625cf2; background: #625cf2; color: #fff; }
.button-primary:hover:not(:disabled) { border-color: #514bdc; background: #514bdc; }
.button-secondary { border-color: #dfe3ec; background: #fff; color: #50596e; }
.button-secondary:hover:not(:disabled) { border-color: #c9c6f5; background: #fafaff; color: #514bdc; }
.button:disabled,.clear-button:disabled { cursor: not-allowed; opacity: .52; }
.credential-note { margin: 11px 0 0; color: #848b9d; font-size: 10px; line-height: 1.5; }
.credential-note strong { color: #5c6478; font-weight: 600; }
.inline-error { margin: 12px 0 0; padding: 9px 11px; border: 1px solid #f1d3d3; border-radius: 7px; background: #fff7f6; color: #b43f45; font-size: 11px; }
.lab-columns { display: grid; grid-template-columns: minmax(0, .92fr) minmax(0, 1.08fr); align-items: start; gap: 16px; }
.panel-fields { display: grid; gap: 13px; }
.action-row { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; padding-top: 2px; }
.metric-fields { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.field-heading { display: flex; align-items: center; justify-content: space-between; }
.format-button,.clear-button { padding: 0; border: 0; background: transparent; color: #625cf2; font: inherit; font-size: 10px; font-weight: 600; cursor: pointer; }
.format-button:hover,.clear-button:hover:not(:disabled) { color: #3932bd; text-decoration: underline; }
.publish-options { display: grid; grid-template-columns: 90px 90px minmax(90px, 1fr); align-items: end; gap: 9px; }
.attribute-panel { padding-bottom: 16px; }
.attribute-fields { display: grid; grid-template-columns: minmax(130px, .75fr) minmax(180px, 1.6fr) 90px auto; align-items: end; gap: 11px; }
.attribute-keys small { color: #9097a6; font-size: 10px; font-weight: 400; }
.request-button { min-width: 140px; }
.activity-panel { overflow: hidden; padding: 0; }
.activity-heading { min-height: 70px; margin: 0; padding: 13px 18px; border-bottom: 1px solid #edf0f5; }
.activity-heading h3 { margin-top: 4px; }
.entry-count { display: inline-grid; min-width: 20px; height: 20px; place-items: center; padding: 0 5px; border-radius: 10px; background: #f0efff; color: #625cf2; font-size: 10px; }
.clear-button { padding: 7px 9px; border: 1px solid #e1e4ec; border-radius: 6px; color: #737b8d; }
.clear-button:hover:not(:disabled) { border-color: #cac7f5; background: #f9f8ff; text-decoration: none; }
.activity-list { max-height: 330px; overflow-y: auto; }
.activity-entry { display: grid; grid-template-columns: 70px 47px minmax(0,1fr); gap: 10px; align-items: start; padding: 12px 18px; border-bottom: 1px solid #f0f1f5; }
.activity-entry:last-child { border-bottom: 0; }
.activity-entry time { padding-top: 2px; color: #9299a8; font: 10px ui-monospace, SFMono-Regular, Menlo, monospace; }
.entry-kind { display: inline-flex; min-height: 19px; align-items: center; justify-content: center; padding: 0 5px; border-radius: 4px; background: #f0efff; color: #625cf2; font-size: 9px; font-weight: 700; }
.kind-recv { background: #eaf8f0; color: #268254; }
.kind-sys { background: #f0f2f5; color: #727a8a; }
.kind-unsub { background: #fff3e7; color: #a66522; }
.entry-content { min-width: 0; }
.entry-topic { display: block; overflow-wrap: anywhere; color: #4d50b6; font: 10px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; }
.entry-content pre { max-height: 130px; overflow: auto; margin: 5px 0 0; color: #697185; white-space: pre-wrap; overflow-wrap: anywhere; font: 10px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; }
.activity-empty { display: grid; min-height: 140px; align-content: center; justify-items: center; gap: 5px; color: #9299a8; font-size: 11px; }
.activity-empty strong { color: #555d71; font-size: 12px; }
.empty-mark { display: grid; width: 32px; height: 32px; place-items: center; margin-bottom: 3px; border-radius: 10px; background: #f4f3ff; color: #736df2; font-size: 21px; }
@media (max-width: 1050px) { .connection-fields { grid-template-columns: minmax(0,1fr) minmax(0,1fr) 100px 120px; } .connect-button { grid-column: 4; } .attribute-fields { grid-template-columns: minmax(120px,.8fr) minmax(150px,1.5fr) 80px; } .request-button { grid-column: 1 / -1; } }
@media (max-width: 760px) { .mqtt-lab { gap: 14px; } .lab-heading h2 { font-size: 22px; } .connection-fields { grid-template-columns: 1fr 1fr; } .field-broker,.field-token { grid-column: span 2; } .connect-button { grid-column: auto; } .lab-columns { grid-template-columns: 1fr; gap: 14px; } .attribute-fields { grid-template-columns: 1fr 1fr; } .attribute-keys { grid-column: span 2; } .request-button { grid-column: span 2; } }
@media (max-width: 440px) { .lab-heading { flex-direction: column; gap: 12px; } .connection-fields { grid-template-columns: 1fr 1fr; gap: 9px; } .field-broker,.field-token { grid-column: span 2; } .field-keepalive,.field-session { min-width: 0; } .connect-button { grid-column: span 2; } .lab-panel { padding: 15px; } .activity-panel { padding: 0; } .activity-heading { padding-right: 15px; padding-left: 15px; } .activity-entry { grid-template-columns: 58px 42px minmax(0,1fr); gap: 7px; padding-right: 13px; padding-left: 13px; } .attribute-fields { gap: 9px; } }
</style>
