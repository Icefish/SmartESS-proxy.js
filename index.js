const net = require("net");
const mqtt = require("mqtt");
const { loadConfig } = require("./config");
const { COMMANDS, parseInverterData, buildMpptQuery, buildInverterQuery } = require("./parser");
const { publishHomeAssistantDiscovery } = require("./haDiscovery");

const config = loadConfig();

let activeNodeSocket = null;
let pollTimer = null;
let initialPollTimeout = null;
let realCloudSocket = null;
let isReconnectingCloud = false;

// Transaction ID used exclusively by proxy for local polling (0x63BC)
const LOCAL_POLL_TID = 0x63bc;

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

mqttClient.on("connect", () => {
  log(`MQTT connected. Subscribing to ${config.mqttTopic}Set/#`);
  mqttClient.subscribe(`${config.mqttTopic}Set/#`, (err) => {
    if (err) {
      log(`MQTT subscribe error: ${err.message}`);
    }
  });

  if (config.haDiscoveryEnable) {
    // 1. Publish discovery config immediately on connect
    publishHomeAssistantDiscovery(mqttClient, config, log);

    // 2. Subscribe to Home Assistant status topic (birth message on restart)
    log(`[HA Discovery] Subscribing to ${config.haStatusTopic} for HA restart detection...`);
    mqttClient.subscribe(config.haStatusTopic, (err) => {
      if (err) {
        log(`[HA Discovery] Subscribe error for ${config.haStatusTopic}: ${err.message}`);
      }
    });
  }
});

mqttClient.on("error", (err) => {
  log(`MQTT error: ${err.message}`);
});

mqttClient.on("message", (topic, message) => {
  const payload = message.toString().trim();

  // Handle Home Assistant birth message on HA reboot
  if (config.haDiscoveryEnable && topic === config.haStatusTopic) {
    log(`[HA Discovery] 🔄 Received message on ${topic}: ${payload}`);
    if (payload.toLowerCase() === "online") {
      log("[HA Discovery] Home Assistant is online. Re-publishing auto discovery configs...");
      publishHomeAssistantDiscovery(mqttClient, config, log);
    }

    return;
  }

  log(`MQTT message received: [${topic}] -> ${payload}`);

  if (!activeNodeSocket || activeNodeSocket.destroyed) {
    log("Cannot send command: Inverter node is not connected");

    return;
  }

  if (topic.includes("chargeState")) {
    const commandHex = payload === "3" ? COMMANDS.chargeSolarOnly : COMMANDS.chargeSolarUtility;

    activeNodeSocket.write(Buffer.from(commandHex, "hex"));
    log(`Sent chargeState command to inverter: ${commandHex} (value: ${payload})`);

    return;
  }

  if (topic.includes("loadState")) {
    const commandHex = payload === "2" ? COMMANDS.loadSBU : COMMANDS.loadUtility;

    activeNodeSocket.write(Buffer.from(commandHex, "hex"));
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
// Cloud Connection Helper (for Passthrough mode)
// ==========================================
function connectToRealCloud() {
  if (config.fakeClient || isReconnectingCloud) {
    return;
  }

  log(`[Proxy] Connecting to real cloud server ${config.realModbusServer}:${config.realModbusPort} ...`);
  realCloudSocket = net.connect({
    host: config.realModbusServer,
    port: config.realModbusPort
  });

  realCloudSocket.on("connect", () => {
    log(`[Proxy] ✅ Connected to real SmartESS cloud server ${config.realModbusServer}:${config.realModbusPort}`);
    isReconnectingCloud = false;
  });

  realCloudSocket.on("data", (cloudData) => {
    log(`[Proxy] Cloud -> Node (${cloudData.length} bytes): ${cloudData.toString("hex").toUpperCase()}`);
    if (activeNodeSocket && !activeNodeSocket.destroyed) {
      activeNodeSocket.write(cloudData);
    }
  });

  realCloudSocket.on("error", (err) => {
    log(`[Proxy] Real cloud socket error: ${err.message}`);
  });

  realCloudSocket.on("close", () => {
    log("[Proxy] Real cloud socket disconnected");
    realCloudSocket = null;

    // If node is still connected, retry reconnecting to cloud after 3s
    if (activeNodeSocket && !activeNodeSocket.destroyed && !isReconnectingCloud) {
      isReconnectingCloud = true;
      setTimeout(() => {
        isReconnectingCloud = false;
        if (activeNodeSocket && !activeNodeSocket.destroyed) {
          connectToRealCloud();
        }
      }, 3000);
    }
  });
}

// ==========================================
// Inverter Telemetry Polling Function
// ==========================================
function triggerInverterPoll() {
  if (!activeNodeSocket || activeNodeSocket.destroyed) {
    return;
  }

  const isMppt = config.deviceType !== "inverter";
  const pollFrame = isMppt
    ? buildMpptQuery(config.slaveId, LOCAL_POLL_TID)
    : buildInverterQuery(config.slaveId, LOCAL_POLL_TID);

  const desc = isMppt
    ? `MPPT Controller (Slave ${config.slaveId}, Reg 0x0000)`
    : `Inverter (Slave ${config.slaveId}, Reg 0x1195)`;

  activeNodeSocket.write(pollFrame);
  log(`[InverterPoller] 📡 Sent Modbus poll query (${desc}): ${pollFrame.toString("hex").toUpperCase()}`);
}

function startPollingSchedule() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }

  if (initialPollTimeout) {
    clearTimeout(initialPollTimeout);
    initialPollTimeout = null;
  }

  // First poll 3 seconds after connection settles
  initialPollTimeout = setTimeout(() => {
    triggerInverterPoll();
  }, 3000);

  // Periodic poll based on configured pollInterval (default 60s)
  pollTimer = setInterval(() => {
    triggerInverterPoll();
  }, config.pollInterval * 1000);

  log(`[InverterPoller] Scheduled polling every ${config.pollInterval}s (first poll in 3s)`);
}

// ==========================================
// Inverter Modbus TCP Server
// ==========================================
const server = net.createServer((socket) => {
  const remoteIp = socket.remoteAddress;

  log(`Connected node: ${remoteIp}`);
  activeNodeSocket = socket;

  if (config.fakeClient) {
    // Local-only mode: send initial config handshake
    socket.write(Buffer.from(COMMANDS.cfg, "hex"));
    log(`[FakeClient] Sent config handshake: ${COMMANDS.cfg}`);
  } else {
    // Hybrid mode: maintain passthrough to real cloud so mobile App stays online
    connectToRealCloud();
  }

  // In BOTH modes, actively poll the inverter for telemetry at configured interval
  startPollingSchedule();

  socket.on("data", (data) => {
    const hex = data.toString("hex").toUpperCase();

    // Check if this incoming frame is a reply to our local injected query (TID == 0x63BC)
    const isOurPollReply = data.length >= 6 && data.readUInt16BE(0) === LOCAL_POLL_TID;

    if (isOurPollReply) {
      log(`Node -> Proxy [Telemetry Reply] (${data.length} bytes): ${hex}`);
    } else {
      log(`Node -> Cloud (${data.length} bytes): ${hex}`);

      // Forward genuine node traffic to real cloud in passthrough mode
      if (!config.fakeClient) {
        if (realCloudSocket && !realCloudSocket.destroyed) {
          realCloudSocket.write(data);
        } else {
          log("[Proxy] Warning: Cloud socket not ready, cannot forward node frame");
        }
      }
    }

    // Process and decode telemetry or state ack
    const parsedResult = parseInverterData(data);

    if (parsedResult?.type === "telemetry") {
      log(`[Parser] ✅ Decoded Telemetry JSON: ${JSON.stringify(parsedResult.data)}`);
      publishMetrics(parsedResult.data);
    } else if (parsedResult?.type === "state_ack") {
      log(`[Parser] ✅ Decoded State Ack JSON: ${JSON.stringify(parsedResult.data)}`);
      publishMetrics(parsedResult.data);
    }
  });

  socket.on("error", (err) => {
    log(`Inverter socket error: ${err.message}`);
  });

  socket.on("close", () => {
    log("Inverter node disconnected");
    if (activeNodeSocket === socket) {
      activeNodeSocket = null;
    }

    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }

    if (initialPollTimeout) {
      clearTimeout(initialPollTimeout);
      initialPollTimeout = null;
    }

    if (realCloudSocket && !realCloudSocket.destroyed) {
      realCloudSocket.end();
      realCloudSocket = null;
    }
  });
});

server.listen(config.listenPort, "0.0.0.0", () => {
  log("SmartESS-proxy.js started.");
  log(`Listening on TCP port: ${config.listenPort}`);
  log(`Mode: ${config.fakeClient ? "FakeClient (Local Only)" : "Hybrid Passthrough (Real Cloud: " + config.realModbusServer + " + Local Polling)"}`);
  log(`Device Type: ${config.deviceType.toUpperCase()}`);
  log(`Inverter Slave ID: ${config.slaveId} (1~10)`);
  log(`Inverter Poll Interval: ${config.pollInterval}s (${Math.round(config.pollInterval / 60)} min)`);
  log(`MQTT Broker: ${config.mqttServer}:${config.mqttPort}, Topic: ${config.mqttTopic}`);
});

// ==========================================
// Graceful Shutdown
// ==========================================
function cleanup() {
  log("Shutting down SmartESS-proxy...");
  if (pollTimer) {
    clearInterval(pollTimer);
  }

  if (initialPollTimeout) {
    clearTimeout(initialPollTimeout);
  }

  if (activeNodeSocket && !activeNodeSocket.destroyed) {
    activeNodeSocket.destroy();
  }

  if (realCloudSocket && !realCloudSocket.destroyed) {
    realCloudSocket.destroy();
  }

  server.close(() => {
    mqttClient.end(false, () => {
      log("Closed all connections. Exiting.");
      process.exit(0);
    });
  });
}

process.on("SIGINT", cleanup);
process.on("SIGTERM", cleanup);
