import { connect, IClientOptions, MqttClient } from 'mqtt';

/** Connect a real E2E MQTT client to the host-mapped test broker. */
export async function connectMqttClient(options: IClientOptions): Promise<MqttClient> {
  const port = Number(process.env.MQTT_TCP_PORT || 1883);
  const client = connect(`mqtt://127.0.0.1:${port}`, options);

  await new Promise<void>((resolve, reject) => {
    client.once('connect', () => resolve());
    client.once('error', reject);
  });

  return client;
}
