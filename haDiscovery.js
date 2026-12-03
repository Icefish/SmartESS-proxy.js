// Home Assistant MQTT Auto Discovery Generator for SmartESS Devices

function getMpptDiscoveryEntities(topicPrefix, deviceId = "smartess_mppt") {
  const stateTopic = `${topicPrefix}state`;
  const device = {
    identifiers: [deviceId],
    name: "SmartESS MPPT Controller",
    model: "Solar Charge Controller (Protocol 2511)",
    manufacturer: "PowMr / Eybond"
  };

  return [
    {
      objectId: "pv_voltage",
      config: {
        name: "PV Voltage",
        unique_id: `${deviceId}_pv_voltage`,
        state_topic: stateTopic,
        value_template: "{{ value_json.pvVoltage }}",
        unit_of_measurement: "V",
        device_class: "voltage",
        state_class: "measurement",
        icon: "mdi:solar-power",
        device
      }
    },
    {
      objectId: "pv_power",
      config: {
        name: "PV Power",
        unique_id: `${deviceId}_pv_power`,
        state_topic: stateTopic,
        value_template: "{{ value_json.pvPower }}",
        unit_of_measurement: "W",
        device_class: "power",
        state_class: "measurement",
        icon: "mdi:solar-power-variant",
        device
      }
    },
    {
      objectId: "battery_voltage",
      config: {
        name: "Battery Voltage",
        unique_id: `${deviceId}_battery_voltage`,
        state_topic: stateTopic,
        value_template: "{{ value_json.batteryVoltage }}",
        unit_of_measurement: "V",
        device_class: "voltage",
        state_class: "measurement",
        icon: "mdi:battery",
        device
      }
    },
    {
      objectId: "battery_charged",
      config: {
        name: "Battery SOC",
        unique_id: `${deviceId}_battery_charged`,
        state_topic: stateTopic,
        value_template: "{{ value_json.batteryCharged }}",
        unit_of_measurement: "%",
        device_class: "battery",
        state_class: "measurement",
        device
      }
    },
    {
      objectId: "battery_charging_current",
      config: {
        name: "Charging Current",
        unique_id: `${deviceId}_charging_curr`,
        state_topic: stateTopic,
        value_template: "{{ value_json.batteryChargingCurr }}",
        unit_of_measurement: "A",
        device_class: "current",
        state_class: "measurement",
        icon: "mdi:current-dc",
        device
      }
    },
    {
      objectId: "charge_voltage",
      config: {
        name: "Charging Voltage",
        unique_id: `${deviceId}_charge_voltage`,
        state_topic: stateTopic,
        value_template: "{{ value_json.chargeVoltage }}",
        unit_of_measurement: "V",
        device_class: "voltage",
        state_class: "measurement",
        device
      }
    },
    {
      objectId: "module_temperature",
      config: {
        name: "Module Temperature",
        unique_id: `${deviceId}_module_temp`,
        state_topic: stateTopic,
        value_template: "{{ value_json.moduleTemp }}",
        unit_of_measurement: "°C",
        device_class: "temperature",
        state_class: "measurement",
        device
      }
    },
    {
      objectId: "total_energy",
      config: {
        name: "Total Solar Generation",
        unique_id: `${deviceId}_total_energy`,
        state_topic: stateTopic,
        value_template: "{{ value_json.totalEnergy }}",
        unit_of_measurement: "kWh",
        device_class: "energy",
        state_class: "total_increasing",
        icon: "mdi:counter",
        device
      }
    },
    {
      objectId: "battery_type",
      config: {
        name: "Battery Chemistry",
        unique_id: `${deviceId}_battery_type`,
        state_topic: stateTopic,
        value_template: "{{ value_json.batteryType }}",
        icon: "mdi:information-outline",
        device
      }
    },
    {
      objectId: "bulk_voltage",
      config: {
        name: "Bulk Voltage Setting",
        unique_id: `${deviceId}_bulk_voltage`,
        state_topic: stateTopic,
        value_template: "{{ value_json.bulkVoltage }}",
        unit_of_measurement: "V",
        device_class: "voltage",
        icon: "mdi:tune",
        device
      }
    },
    {
      objectId: "float_voltage",
      config: {
        name: "Float Voltage Setting",
        unique_id: `${deviceId}_float_voltage`,
        state_topic: stateTopic,
        value_template: "{{ value_json.floatVoltage }}",
        unit_of_measurement: "V",
        device_class: "voltage",
        icon: "mdi:tune",
        device
      }
    }
  ];
}

function getInverterDiscoveryEntities(topicPrefix, deviceId = "smartess_inverter") {
  const stateTopic = `${topicPrefix}state`;
  const device = {
    identifiers: [deviceId],
    name: "SmartESS Inverter",
    model: "Solar Hybrid Inverter",
    manufacturer: "PowMr / Eybond"
  };

  return [
    {
      objectId: "ac_voltage",
      config: {
        name: "AC Input Voltage",
        unique_id: `${deviceId}_ac_voltage`,
        state_topic: stateTopic,
        value_template: "{{ value_json.acVoltage }}",
        unit_of_measurement: "V",
        device_class: "voltage",
        state_class: "measurement",
        device
      }
    },
    {
      objectId: "output_voltage",
      config: {
        name: "AC Output Voltage",
        unique_id: `${deviceId}_output_voltage`,
        state_topic: stateTopic,
        value_template: "{{ value_json.outputVoltage }}",
        unit_of_measurement: "V",
        device_class: "voltage",
        state_class: "measurement",
        device
      }
    },
    {
      objectId: "output_power",
      config: {
        name: "Output Active Power",
        unique_id: `${deviceId}_output_power`,
        state_topic: stateTopic,
        value_template: "{{ value_json.outputPower }}",
        unit_of_measurement: "W",
        device_class: "power",
        state_class: "measurement",
        device
      }
    },
    {
      objectId: "output_load",
      config: {
        name: "Output Load Percentage",
        unique_id: `${deviceId}_output_load`,
        state_topic: stateTopic,
        value_template: "{{ value_json.outputLoad }}",
        unit_of_measurement: "%",
        icon: "mdi:gauge",
        state_class: "measurement",
        device
      }
    },
    {
      objectId: "battery_voltage",
      config: {
        name: "Battery Voltage",
        unique_id: `${deviceId}_battery_voltage`,
        state_topic: stateTopic,
        value_template: "{{ value_json.batteryVoltage }}",
        unit_of_measurement: "V",
        device_class: "voltage",
        state_class: "measurement",
        device
      }
    },
    {
      objectId: "battery_charged",
      config: {
        name: "Battery SOC",
        unique_id: `${deviceId}_battery_charged`,
        state_topic: stateTopic,
        value_template: "{{ value_json.batteryCharged }}",
        unit_of_measurement: "%",
        device_class: "battery",
        state_class: "measurement",
        device
      }
    },
    {
      objectId: "pv_voltage",
      config: {
        name: "PV Voltage",
        unique_id: `${deviceId}_pv_voltage`,
        state_topic: stateTopic,
        value_template: "{{ value_json.pvVoltage }}",
        unit_of_measurement: "V",
        device_class: "voltage",
        state_class: "measurement",
        device
      }
    },
    {
      objectId: "pv_power",
      config: {
        name: "PV Power",
        unique_id: `${deviceId}_pv_power`,
        state_topic: stateTopic,
        value_template: "{{ value_json.pvPower }}",
        unit_of_measurement: "W",
        device_class: "power",
        state_class: "measurement",
        device
      }
    }
  ];
}

function publishHomeAssistantDiscovery(mqttClient, config, log = console.log) {
  if (!mqttClient || !mqttClient.connected) {
    return;
  }

  const prefix = config.haDiscoveryPrefix || "homeassistant";
  const isMppt = (config.deviceType || "").toLowerCase() !== "inverter";
  const entities = isMppt
    ? getMpptDiscoveryEntities(config.mqttTopic)
    : getInverterDiscoveryEntities(config.mqttTopic);

  const deviceNodeId = isMppt ? "smartess_mppt" : "smartess_inverter";

  log(`[HA Discovery] 📡 Publishing Home Assistant Auto Discovery for ${entities.length} entities...`);

  for (const entity of entities) {
    const discoveryTopic = `${prefix}/sensor/${deviceNodeId}/${entity.objectId}/config`;
    const payload = JSON.stringify(entity.config);

    // Retain must be true so Home Assistant receives it upon startup
    mqttClient.publish(discoveryTopic, payload, { retain: true }, (err) => {
      if (err) {
        log(`[HA Discovery] ❌ Error publishing ${discoveryTopic}: ${err.message}`);
      }
    });
  }

  log(`[HA Discovery] ✅ Published all discovery configs to "${prefix}/sensor/${deviceNodeId}/#"`);
}

module.exports = {
  getMpptDiscoveryEntities,
  getInverterDiscoveryEntities,
  publishHomeAssistantDiscovery
};
