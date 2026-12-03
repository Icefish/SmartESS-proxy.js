const fs = require("fs");
const path = require("path");

function parseIniFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return {};
  }

  const content = fs.readFileSync(filePath, "utf-8");
  const result = {};
  const lines = content.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith(";")) {
      continue;
    }

    const separatorIndex = trimmed.indexOf("=");

    if (separatorIndex === -1) {
      continue;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1).trim();

    result[key] = value;
  }

  return result;
}

function parseDuration(val, defaultSec = 60) {
  if (val === undefined || val === null || val === "") {
    return defaultSec;
  }

  const str = String(val).trim().toLowerCase();

  if (str.endsWith("m")) {
    const num = parseFloat(str.slice(0, -1));

    return isNaN(num) || num <= 0 ? defaultSec : Math.round(num * 60);
  }

  if (str.endsWith("s")) {
    const num = parseFloat(str.slice(0, -1));

    return isNaN(num) || num <= 0 ? defaultSec : Math.round(num);
  }

  const num = parseInt(str, 10);

  return isNaN(num) || num <= 0 ? defaultSec : num;
}

function loadConfig() {
  const iniPath = fs.existsSync("conf.ini")
    ? "conf.ini"
    : path.join(__dirname, "bin", "conf.ini");
  const ini = parseIniFile(iniPath);

  const pollIntervalSec = parseDuration(
    process.env.POLL_INTERVAL || process.env.UPDATE_FREQUENCY || ini?.pollInterval || ini?.updateFrequency,
    60
  );

  const config = {
    fakeClient: process.env.FAKE_CLIENT !== undefined
      ? process.env.FAKE_CLIENT === "true"
      : (ini?.fakeClient === "true"),
    mqttServer: process.env.MQTT_SERVER || ini?.mqttServer || "172.16.2.1",
    mqttPort: parseInt(process.env.MQTT_PORT || ini?.mqttPort || "1883", 10),
    enableMqttAuth: process.env.ENABLE_MQTT_AUTH !== undefined
      ? process.env.ENABLE_MQTT_AUTH === "true"
      : ini?.enableMqttAuth === "true",
    mqttUser: process.env.MQTT_USER || ini?.mqttUser || "",
    mqttPass: process.env.MQTT_PASS || ini?.mqttPass || "",
    mqttTopic: process.env.MQTT_TOPIC || ini?.mqttTopic || "paxyhome/Inverter/",
    pollInterval: pollIntervalSec,
    updateFrequency: pollIntervalSec,
    listenPort: parseInt(process.env.LISTEN_PORT || "502", 10),
    slaveId: (() => {
      const parsed = parseInt(process.env.SLAVE_ID || ini?.slaveId || "1", 10);

      return (isNaN(parsed) || parsed < 1 || parsed > 10) ? 1 : parsed;
    })(),
    deviceType: (process.env.DEVICE_TYPE || ini?.deviceType || "mppt").toLowerCase(),
    haDiscoveryEnable: process.env.HA_DISCOVERY_ENABLE !== undefined
      ? process.env.HA_DISCOVERY_ENABLE === "true"
      : (ini?.haDiscoveryEnable !== "false"),
    haDiscoveryPrefix: process.env.HA_DISCOVERY_PREFIX || ini?.haDiscoveryPrefix || "homeassistant",
    haStatusTopic: process.env.HA_STATUS_TOPIC || ini?.haStatusTopic || "homeassistant/status",
    realModbusServer: process.env.REAL_MODBUS_SERVER || "47.242.188.205",
    realModbusPort: parseInt(process.env.REAL_MODBUS_PORT || "502", 10)
  };

  if (!config.mqttTopic.endsWith("/")) {
    config.mqttTopic += "/";
  }

  return config;
}

module.exports = {
  loadConfig,
  parseIniFile,
  parseDuration
};
