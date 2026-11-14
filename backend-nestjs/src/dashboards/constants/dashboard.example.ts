import { DashboardButtonEnum, DashboardTargetScope, DashboardTargetWithoutRpcScope } from './dashboard.data';

export const toggleButtonExample = {
  type: DashboardButtonEnum.TOGGLE_BUTTON,
  layout: { x: 0, y: 0, width: 2, height: 1 },
  name: 'bedroom light',
  target: {
    deviceId: 'dev_12345',
    scope: DashboardTargetWithoutRpcScope.SHARED_ATTRIBUTE,
    metricName: 'switch_state',
    onValue: 'ok',
    offValue: 'not_ok',
  },
};

export const singlePressButtonExample = {
  type: DashboardButtonEnum.SINGLE_PRESS_BUTTON,
  layout: { x: 2, y: 0, width: 2, height: 1 },
  name: 'reboot device',
  target: {
    deviceId: 'dev_12345',
    scope: DashboardTargetScope.RPC,
    metricName: 'rpc_method', // Placeholder như đã thống nhất
    actionPressValue: 'REBOOT',
  },
};

export const switchButtonExample = {
  type: DashboardButtonEnum.SWITCH_BUTTON,
  layout: { x: 0, y: 1, width: 2, height: 1 },
  name: 'fan switch',
  target: {
    deviceId: 'dev_12345',
    scope: DashboardTargetWithoutRpcScope.SHARED_ATTRIBUTE,
    metricName: 'fan_state',
    onValue: true,
    offValue: false,
  },
};

export const signalLedExample = {
  type: DashboardButtonEnum.SIGNAL_LED,
  layout: { x: 2, y: 1, width: 1, height: 1 },
  name: 'status led',
  target: {
    deviceId: 'dev_12345',
    scope: DashboardTargetWithoutRpcScope.TELEMETRY,
    metricName: 'led_status',
    ledOnValue: 'ON',
  },
};

export const textSwitchExample = {
  type: DashboardButtonEnum.TEXT_SWITCH,
  layout: { x: 0, y: 2, width: 4, height: 1 },
  name: 'mode selector',
  target: {
    deviceId: 'dev_12345',
    scope: DashboardTargetWithoutRpcScope.SHARED_ATTRIBUTE,
    metricName: 'mode',
    leftText: 'Cool',
    rightText: 'Heat',
    leftValue: 'COOL',
    rightValue: 'HEAT',
  },
};

export const valueTableExample = {
  type: DashboardButtonEnum.VALUE_TABLE,
  layout: { x: 0, y: 3, width: 4, height: 3 },
  name: 'sensor readings',
  target: {
    deviceId: 'dev_12345',
    scope: DashboardTargetWithoutRpcScope.TELEMETRY,
    metricName: 'temperature', // Có thể hiểu là widget sẽ query các metric liên quan
  },
};

export const sendValueExample = {
  type: DashboardButtonEnum.SEND_VALUE,
  layout: { x: 4, y: 0, width: 2, height: 2 },
  name: 'set target temp',
  target: {
    deviceId: 'dev_12345',
    scope: DashboardTargetScope.SERVER_ATTRIBUTE,
    metricName: 'target_temp',
    sendValue: 25,
  },
};

export const dashboardPresetExample1 = {
  name: 'my first dashboard',
  userId: '1',
  isCustom: false,
  isDefault: false,
  presetConfig: [toggleButtonExample],
  customHtml: null,
};

export const dashboardPresetExample2 = {
  name: 'full smart home dashboard',
  userId: '1',
  isCustom: false,
  isDefault: false,
  presetConfig: [
    toggleButtonExample,
    singlePressButtonExample,
    switchButtonExample,
    signalLedExample,
    textSwitchExample,
    valueTableExample,
    sendValueExample,
  ],
  customHtml: null,
};

export const dashboardCustomExample = {
  name: 'my custom dashboard',
  userId: '1',
  isCustom: true,
  isDefault: false,
  presetConfig: null,
  customHtml: '<div><h1>Hello</h1><script>console.log("custom")</script></div>',
};

export const emptyDashboard = {
  name: 'my first dashboard',
  userId: '1',
  isCustom: false,
  isDefault: false,
};
