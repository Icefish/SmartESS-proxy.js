const net = require('net');
const mqtt = require('mqtt');
const { loadConfig } = require('./config');
const { COMMANDS, parseInverterData } = require('./parser');

const config = loadConfig();

let activeNodeSocket = null;
let pollTimer = null;
let realCloudSocket = null;

function log(msg) {
  const timestamp = new Date().toISOString();

  console.log(`${timestamp} - ${msg}`);
}

// ==========================================
// MQTT Client Setup
// ==========================================
const mqttOptions = {
  clean: true,
  reconnectPeriod: 5000,
  connectTimeout: 10000
};

if (config.enableMqttAuth && config.mqttUser) {
  mqttOptions.username = config.mqttUser;
  mqttOptions.password = config.mqttPass;
}

const mqttBrokerUrl = config.mqttServer.includes("://")
  ? config.mqttServer
  : `mqtt://${config.mqttServer}:${config.mqttPort}`;
log(`Connecting to MQTT broker at ${mqttBrokerUrl} ...`);
const mqttClient = mqtt.connect(mqttBrokerUrl, mqttOptions);

mqttClient.on('connect', () => {
  log(`MQTT connected. Subscribing to ${config.mqttTopic}Set/#`);
  mqttClient.subscribe(`${config.mqttTopic}Set/#`, (err) => {
    if (err) {
      log(`MQTT subscribe error: ${err.message}`);
    }
  });
});

mqttClient.on('error', (err) => {
  log(`MQTT error: ${err.message}`);
});

mqttClient.on('message', (topic, message) => {
  const payload = message.toString().trim();

  log(`MQTT message received: [${topic}] -> ${payload}`);

  if (!activeNodeSocket || activeNodeSocket.destroyed) {
    log('Cannot send command: Inverter node is not connected');

    return;
  }

  if (topic.includes('chargeState')) {
    const commandHex = payload === '3' ? COMMANDS.chargeSolarOnly : COMMANDS.chargeSolarUtility;

    activeNodeSocket.write(Buffer.from(commandHex, 'hex'));
    log(`Sent chargeState command to inverter: ${commandHex} (value: ${payload})`);

    return;
  }

  if (topic.includes('loadState')) {
    const commandHex = payload === '2' ? COMMANDS.loadSBU : COMMANDS.loadUtility;

    activeNodeSocket.write(Buffer.from(commandHex, 'hex'));
    log(`Sent loadState command to inverter: ${commandHex} (value: ${payload})`);

    return;
  }
});

function publishMetrics(metrics) {
  if (!mqttClient.connected) {
    log("[MQTT] ⚠️ Cannot publish metrics: MQTT client is currently not connected");

    return;
  }

  log(`[MQTT] 🚀 Publishing metrics to topic prefix: ${config.mqttTopic}`);

  // Publish each sensor metric to individual topics (matching Java version)
  for (const [key, val] of Object.entries(metrics)) {
    const topic = `${config.mqttTopic}${key}`;
    const valStr = String(val);

    mqttClient.publish(topic, valStr);
    log(`[MQTT] -> ${topic} = ${valStr}`);
  }

  // Also publish combined JSON payload for easy HA integration
  const stateTopic = `${config.mqttTopic}state`;
  const stateJson = JSON.stringify(metrics);

  mqttClient.publish(stateTopic, stateJson);
  log(`[MQTT] -> ${stateTopic} = ${stateJson}`);
}

// ==========================================
// Inverter Modbus TCP Server
// ==========================================
const server = net.createServer((socket) => {
  const remoteIp = socket.remoteAddress;

  log(`Connected node: ${remoteIp}`);
  activeNodeSocket = socket;

  if (config.fakeClient) {
    // 1. Initial config handshake frame
    socket.write(Buffer.from(COMMANDS.cfg, 'hex'));
    log(`[FakeClient] Sent config handshake: ${COMMANDS.cfg}`);

    // 2. Periodic polling timer for telemetry data
    if (pollTimer) {
      clearInterval(pollTimer);
    }

    pollTimer = setInterval(() => {
      if (!activeNodeSocket || activeNodeSocket.destroyed) {
        clearInterval(pollTimer);
        pollTimer = null;

        return;
      }

      activeNodeSocket.write(Buffer.from(COMMANDS.getData, 'hex'));
      log(`[FakeClient] Sent getData poll frame: ${COMMANDS.getData}`);
    }, config.updateFrequency * 1000);
  } else {
    // Transparent bridge to real SmartESS cloud
    log(`[Proxy] Connecting to real cloud server ${config.realModbusServer}:${config.realModbusPort} ...`);
    realCloudSocket = net.connect({
      host: config.realModbusServer,
      port: config.realModbusPort
    });

    realCloudSocket.on('connect', () => {
      log(`[Proxy] Connected to real cloud server ${config.realModbusServer}:${config.realModbusPort}`);
    });

    realCloudSocket.on('data', (cloudData) => {
      log(`[Proxy] Cloud -> Node (${cloudData.length} bytes): ${cloudData.toString('hex').toUpperCase()}`);
      if (activeNodeSocket && !activeNodeSocket.destroyed) {
        activeNodeSocket.write(cloudData);
      }
    });

    realCloudSocket.on('error', (err) => {
      log(`[Proxy] Real cloud socket error: ${err.message}`);
    });

    realCloudSocket.on('close', () => {
      log('[Proxy] Real cloud socket closed');
      realCloudSocket = null;
    });
  }

  socket.on('data', (data) => {
    const hex = data.toString('hex').toUpperCase();

    log(`Node -> Server (${data.length} bytes): ${hex}`);

    // Forward to real cloud if in passthrough mode
    if (!config.fakeClient && realCloudSocket && !realCloudSocket.destroyed) {
      realCloudSocket.write(data);
    }

    // Process and decode telemetry or state ack
    const parsedResult = parseInverterData(data);

    if (parsedResult?.type === 'telemetry') {
      log(`[Parser] ✅ Decoded Telemetry JSON: ${JSON.stringify(parsedResult.data)}`);
      publishMetrics(parsedResult.data);
    } else if (parsedResult?.type === 'state_ack') {
      log(`[Parser] ✅ Decoded State Ack JSON: ${JSON.stringify(parsedResult.data)}`);
      publishMetrics(parsedResult.data);
    }
  });

  socket.on('error', (err) => {
    log(`Inverter socket error: ${err.message}`);
  });

  socket.on('close', () => {
    log('Inverter node disconnected');
    if (activeNodeSocket === socket) {
      activeNodeSocket = null;
    }

    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }

    if (realCloudSocket && !realCloudSocket.destroyed) {
      realCloudSocket.end();
      realCloudSocket = null;
    }
  });
});

server.listen(config.listenPort, '0.0.0.0', () => {
  log(`SmartESS-proxy (Node.js) started.`);
  log(`Listening on TCP port ${config.listenPort}`);
  log(`Mode: ${config.fakeClient ? 'FakeClient (Local Only)' : 'Passthrough to Real Cloud (' + config.realModbusServer + ')'}`);
  log(`Update Frequency: ${config.updateFrequency}s`);
  log(`MQTT Server: ${config.mqttServer}:${config.mqttPort}, Topic: ${config.mqttTopic}`);
});

// ==========================================
// Graceful Shutdown
// ==========================================
function cleanup() {
  log('Shutting down SmartESS-proxy...');
  if (pollTimer) {
    clearInterval(pollTimer);
  }

  if (activeNodeSocket && !activeNodeSocket.destroyed) {
    activeNodeSocket.destroy();
  }

  if (realCloudSocket && !realCloudSocket.destroyed) {
    realCloudSocket.destroy();
  }

  server.close(() => {
    mqttClient.end(false, () => {
      log('Closed all connections. Exiting.');
      process.exit(0);
    });
  });
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
