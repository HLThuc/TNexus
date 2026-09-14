import WebSocket from 'ws';

// Khởi tạo kết nối tới WS Gateway NestJS
const WS_URL = 'ws://localhost:3000/ws/telemetry';
const ws = new WebSocket(WS_URL);

const TARGET_DEVICE_ID = '1';

ws.on('open', () => {
  console.log('✅ Connected to WebSocket Gateway!');

  // 1. Gửi request Subscribe telemetry cho deviceId = 1
  const subscribePayload = {
    event: 'subscribe',
    data: {
      scope: 'TELEMETRY',
      deviceId: TARGET_DEVICE_ID,
      jwt: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJlbWFpbCI6ImFkbWluQGV4YW1wbGUuY29tIiwiaWQiOiIxIiwicm9sZSI6IlNVUEVSX0FETUlOIiwic3RhdHVzIjoiRk9SQ0VfQ0hBTkdFIiwiaWF0IjoxNzg5Mzk0MzI1LCJleHAiOjE3ODk5OTkxMjV9._gjJUMNg9FZzLqAdGnKx8bLGpjMpGECsfNeSmv8LQ0E',
    },
  };

  ws.send(JSON.stringify(subscribePayload));
  console.log(`📤 Sent subscribe request for device: ${TARGET_DEVICE_ID}`);
});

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
