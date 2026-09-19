import WebSocket from 'ws';

// Khởi tạo kết nối tới WS Gateway NestJS
const WS_URL = 'ws://localhost:3000/ws';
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
      channel: 'SHARED-ATTRIBUTE',
      topic: TARGET_DEVICE_ID,
      jwt: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJlbWFpbCI6ImFkbWluQGV4YW1wbGUuY29tIiwiaWQiOiIxIiwicm9sZSI6IlNVUEVSX0FETUlOIiwic3RhdHVzIjoiRk9SQ0VfQ0hBTkdFIiwiaWF0IjoxNzg5Nzk1MDAzLCJleHAiOjE3OTAzOTk4MDN9.BMkZcPFxjnpJsBo84FXnzpdAJpiDOuLq1t_Bbk6-muw',
    },
  };

  const subscribePayload2 = {
    event: 'subscribe',
    data: {
      channel: 'CLIENT-ATTRIBUTE',
      topic: TARGET_DEVICE_ID,
      jwt: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJlbWFpbCI6ImFkbWluQGV4YW1wbGUuY29tIiwiaWQiOiIxIiwicm9sZSI6IlNVUEVSX0FETUlOIiwic3RhdHVzIjoiRk9SQ0VfQ0hBTkdFIiwiaWF0IjoxNzg5Nzk1MDAzLCJleHAiOjE3OTAzOTk4MDN9.BMkZcPFxjnpJsBo84FXnzpdAJpiDOuLq1t_Bbk6-muw',
    },
  };

  const unSubscribePayload = {
    event: 'unsubscribe',
    data: {
      channel: 'CLIENT-ATTRIBUTE',
      topic: TARGET_DEVICE_ID,
    },
  };

  ws.send(JSON.stringify(subscribePayload));
  ws.send(JSON.stringify(subscribePayload2));
  // await new Promise((resolve, reject) => {
  //   return new setTimeout(() => resolve('ok'), 5_000);
  // });
  // ws.send(JSON.stringify(unSubscribePayload));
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
