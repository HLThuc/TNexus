import WebSocket from 'ws';

// Khởi tạo kết nối tới WS Gateway NestJS
const WS_URL = 'ws://localhost:4000/ws';
const ws = new WebSocket(WS_URL);

const TARGET_DEVICE_ID = '1';

ws.on('open', () => {
  console.log('✅ Connected to WebSocket Gateway!');
  test();
});

async function test() {
  // 1. Gửi request Subscribe telemetry cho deviceId = 1
  const subscribePayload = {
    event: 'subscribe',
    data: {
      channel: 'DEVICE-EVENT',
      topic: TARGET_DEVICE_ID,
      jwt: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJlbWFpbCI6ImFkbWluQGV4YW1wbGUuY29tIiwiaWQiOiIxIiwicm9sZSI6IlNVUEVSX0FETUlOIiwic3RhdHVzIjoiQUNUSVZFIiwiaWF0IjoxNzkyMjIwOTA2LCJleHAiOjE3OTI4MjU3MDZ9.a5BiywPXZOjFfTfSGeNhSm82l85bqVRNxX4qw92b_sA',
    },
  };

  const subscribePayload2 = {
    event: 'subscribe',
    data: {
      channel: 'CLIENT-ATTRIBUTE',
      topic: TARGET_DEVICE_ID,
      jwt: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJlbWFpbCI6ImFkbWluQGV4YW1wbGUuY29tIiwiaWQiOiIxIiwicm9sZSI6IlNVUEVSX0FETUlOIiwic3RhdHVzIjoiQUNUSVZFIiwiaWF0IjoxNzkyMjIwOTA2LCJleHAiOjE3OTI4MjU3MDZ9.a5BiywPXZOjFfTfSGeNhSm82l85bqVRNxX4qw92b_sA',
    },
  };

  const unSubscribePayload = {
    event: 'unsubscribe',
    data: {
      channel: 'CLIENT-ATTRIBUTE',
      topic: TARGET_DEVICE_ID,
    },
  };

  const refreshPayload = {
    event: 'refresh',
    data: {
      refreshJwt:
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjEiLCJqdGkiOiJjNzMwZTllMS1jYmUyLTQ2ZmQtYWU0Mi0yYmRhNTFmNWQyM2IiLCJpYXQiOjE3OTExMTk2OTcsImV4cCI6MTc5MzcxMTY5N30.Aw02apm5OerJXF0xUp5r7l4oyJzkmJDBhr5BLHvQNQc',
    },
  };

  ws.send(JSON.stringify(subscribePayload));
  ws.send(JSON.stringify(subscribePayload2));
  await new Promise((resolve, reject) => {
    return new setTimeout(() => resolve('ok'), 5_000);
  });
  // ws.send(JSON.stringify(refreshPayload));
  console.log(`📤 Sent subscribe request for device: ${TARGET_DEVICE_ID}`);
}

ws.on('message', (data: WebSocket.Data) => {
  try {
    const message = JSON.parse(data.toString());
    console.log('📥 Received event from Server:', message);

    // Bắt event realtime telemetry từ server
    if (message.event === 'telemetryUpdate') {
      console.log(`🔥 [REALTIME DATA - Device ${message.deviceId}]:`, message.data);
    }
  } catch (error) {
    console.error('❌ Failed to parse message:', error);
  }
});

ws.on('close', () => {
  console.log('❌ Connection closed');
});

ws.on('error', (error) => {
  console.error('⚠️ WebSocket Error:', error);
});
