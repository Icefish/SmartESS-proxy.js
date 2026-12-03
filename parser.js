// Universal Parser for SmartESS Inverter & MPPT Controller Modbus frames

const COMMANDS = {
  // MQTT control commands
  chargeSolarOnly: "40630001000A05040506139900031CE4",
  chargeSolarUtility: "48E30001000A0504050613990002DD24",
  loadUtility: "490A0001000A05040506139A0000ACE5",
  loadSBU: "490D0001000A05040506139A00022D24",

  // Wi-Fi dongle config & handshake
  cfg: "3D0A0001000EFF020102030405080C0E191A2041",
  ping: "3D0B0001000AFF011609190F00350023"
};

// Relative byte offset of each field from start of Register 4501 (All-in-One Inverter, Little-Endian)
const INVERTER_RELATIVE_OFFSETS = {
  mode: 0,
  acVoltage: 2,
  acFrequency: 4,
  pvVoltage: 6,
  pvPower: 8,
  batteryVoltage: 10,
  batteryCharged: 12,
  batteryChargingCurr: 14,
  batteryDisChargingCurr: 16,
  outputVoltage: 18,
  outputFrequency: 20,
  outputPower: 24,
  outputLoad: 26,
  chargeState: 70,
  loadState: 72
};

/**
 * Calculate Modbus RTU CRC16 (Polynomial 0xA001, Initial 0xFFFF)
 */
function calcModbusCrc(buf) {
  let crc = 0xffff;

  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc & 1) ? ((crc >> 1) ^ 0xa001) : (crc >> 1);
    }
  }

  return crc;
}

/**
 * Construct an Eybond Modbus RTU query frame for any Slave ID (1 ~ 10)
 */
function buildEybondModbusQuery(slaveId = 1, startReg = 0x0000, count = 0x0014, tid = 0x63bc) {
  const safeSlaveId = (slaveId >= 1 && slaveId <= 10) ? slaveId : 1;
  const modbusReq = Buffer.alloc(6);

  modbusReq.writeUInt8(safeSlaveId, 0);
  modbusReq.writeUInt8(0x03, 1);
  modbusReq.writeUInt16BE(startReg, 2);
  modbusReq.writeUInt16BE(count, 4);

  const crc = calcModbusCrc(modbusReq);
  const crcBuf = Buffer.alloc(2);

  crcBuf.writeUInt16LE(crc, 0); // Modbus CRC is Little-Endian

  const payload = Buffer.concat([modbusReq, crcBuf]);
  const header = Buffer.alloc(8);

  header.writeUInt16BE(tid, 0);
  header.writeUInt16BE(0x0001, 2);
  header.writeUInt16BE(payload.length + 2, 4);
  header.writeUInt8(0xff, 6);
  header.writeUInt8(0x04, 7);

  return Buffer.concat([header, payload]);
}

/**
 * Build MPPT Controller Query (Registers 0x0000 ~ 0x0013, 20 registers = 40 bytes)
 */
function buildMpptQuery(slaveId = 1, tid = 0x63bc) {
  return buildEybondModbusQuery(slaveId, 0x0000, 0x0014, tid);
}

/**
 * Build All-in-One Inverter Query (Registers 4501 ~ 4545, 45 registers = 90 bytes)
 */
function buildInverterQuery(slaveId = 1, tid = 0x63bc) {
  return buildEybondModbusQuery(slaveId, 0x1195, 0x002d, tid);
}

function readUInt16LEData(data, idx, denominator = 1, toInt = false) {
  if (idx + 1 >= data.length) {
    return 0;
  }

  const raw = data.readUInt16LE(idx);

  if (toInt) {
    return Math.floor(raw / denominator);
  }

  return Number((raw / denominator).toFixed(1));
}

function readUInt16BEData(data, idx, denominator = 1, toInt = false) {
  if (idx + 1 >= data.length) {
    return 0;
  }

  const raw = data.readUInt16BE(idx);

  if (toInt) {
    return Math.floor(raw / denominator);
  }

  return Number((raw / denominator).toFixed(1));
}

/**
 * Locate start of MPPT Controller registers (20 registers = 40 bytes, Big-Endian)
 */
function findMpptRegisterOffset(data) {
  if (!Buffer.isBuffer(data) || data.length < 40) {
    return -1;
  }

  // Variant 1: Eybond transparent Modbus frame with 40 bytes payload (FF 04 <slave> 03 28)
  for (let i = 0; i <= data.length - 45; i++) {
    if (
      data[i] === 0xFF &&
      data[i + 1] === 0x04 &&
      data[i + 2] >= 1 && data[i + 2] <= 10 &&
      data[i + 3] === 0x03 &&
      data[i + 4] === 0x28
    ) {
      return i + 5;
    }
  }

  // Variant 2: Direct Modbus RTU Response (<slave> 03 28)
  for (let i = 0; i <= data.length - 43; i++) {
    if (
      data[i] >= 1 && data[i] <= 10 &&
      data[i + 1] === 0x03 &&
      data[i + 2] === 0x28
    ) {
      return i + 3;
    }
  }

  return -1;
}

/**
 * Parse MPPT Controller 20 Big-Endian registers (0x0000 ~ 0x0013)
 */
function parseMpptData(data, baseOffset) {
  const pvVoltage = readUInt16BEData(data, baseOffset + 22, 10);      // Reg 11: 222.5 V
  const chargeVoltage = readUInt16BEData(data, baseOffset + 24, 10);  // Reg 12: 112.1 V
  const chargeCurrent = readUInt16BEData(data, baseOffset + 26, 10);  // Reg 13: 4.2 A
  const batteryVoltage = readUInt16BEData(data, baseOffset + 28, 10); // Reg 14: 112.2 V
  const dcOutputCurrent = readUInt16BEData(data, baseOffset + 30, 10);// Reg 15: 0.0 A
  const moduleTemp = readUInt16BEData(data, baseOffset + 32, 1, true);// Reg 16: 41 °C
  const batteryTemp = readUInt16BEData(data, baseOffset + 34, 1, true);// Reg 17: 0 °C
  const totalEnergy = Number((data.readUInt16BE(baseOffset + 38) / 1000).toFixed(3)); // Reg 19: 55.701 kWh

  const batterySoc = readUInt16BEData(data, baseOffset + 8, 1, true); // Reg 4: 93 %
  const recoveryVoltage = readUInt16BEData(data, baseOffset + 10, 10); // Reg 5: 102.4 V
  const rawBatteryType = readUInt16BEData(data, baseOffset + 12, 1, true); // Reg 6: 2 (LiFePO4)
  const bulkVoltage = readUInt16BEData(data, baseOffset + 14, 10);     // Reg 7: 113.6 V
  const floatVoltage = readUInt16BEData(data, baseOffset + 16, 10);    // Reg 8: 113.6 V
  const cutOffVoltage = readUInt16BEData(data, baseOffset + 18, 10);   // Reg 9: 91.2 V
  const currentLimit = readUInt16BEData(data, baseOffset + 20, 10);    // Reg 10: 60.0 A

  const batteryPower = Math.round(chargeVoltage * chargeCurrent);     // 470 W

  return {
    deviceType: "MPPT",
    batteryVoltage: batteryVoltage,
    batteryCharged: batterySoc,
    batteryChargingCurr: chargeCurrent,
    batteryPower: batteryPower,
    chargeVoltage: chargeVoltage,
    pvVoltage: pvVoltage,
    pvPower: batteryPower,
    dcOutputCurrent: dcOutputCurrent,
    moduleTemp: moduleTemp,
    batteryTemp: batteryTemp,
    totalEnergy: totalEnergy,
    batteryType: rawBatteryType === 2 ? "LiFePO4" : String(rawBatteryType),
    floatVoltage: floatVoltage,
    bulkVoltage: bulkVoltage,
    cutOffVoltage: cutOffVoltage,
    currentLimit: currentLimit
  };
}

/**
 * Locate start of All-in-One Inverter registers (45 registers = 90 bytes, Little-Endian)
 */
function findInverterRegisterOffset(data) {
  if (!Buffer.isBuffer(data) || data.length < 40) {
    return -1;
  }

  // Variant 1: Paxy custom dump header (0x09 0x25 at index 2)
  if (data[2] === 0x09 && data[3] === 0x25 && data.length >= 88) {
    return 14;
  }

  // Variant 2: Standard Eybond Pass-through (FF 04 <slaveId 1~10> 03 5A ...)
  for (let i = 0; i <= data.length - 35; i++) {
    if (
      data[i] === 0xFF &&
      data[i + 1] === 0x04 &&
      data[i + 2] >= 1 && data[i + 2] <= 10 &&
      data[i + 3] === 0x03 &&
      data[i + 4] === 0x5A
    ) {
      return i + 5;
    }
  }

  // Variant 3: Direct Modbus RTU Response (<slaveId 1~10> 03 5A ...)
  for (let i = 0; i <= data.length - 33; i++) {
    if (
      data[i] >= 1 && data[i] <= 10 &&
      data[i + 1] === 0x03 &&
      data[i + 2] === 0x5A
    ) {
      return i + 3;
    }
  }

  return -1;
}

/**
 * Universal Inverter / MPPT Frame Parser
 */
function parseInverterData(data) {
  if (!Buffer.isBuffer(data) || data.length < 4) {
    return null;
  }

  // 1. Check for MPPT Controller Telemetry Frame (40 bytes payload, Big-Endian)
  const mpptOffset = findMpptRegisterOffset(data);

  if (mpptOffset !== -1) {
    const parsed = parseMpptData(data, mpptOffset);

    return { type: "telemetry", data: parsed };
  }

  // 2. Check for Inverter Telemetry Data Frame (90 bytes payload, Little-Endian)
  const inverterOffset = findInverterRegisterOffset(data);

  if (inverterOffset !== -1) {
    const parsed = {
      deviceType: "Inverter",
      mode: readUInt16LEData(data, inverterOffset + INVERTER_RELATIVE_OFFSETS.mode, 1, true),
      acVoltage: readUInt16LEData(data, inverterOffset + INVERTER_RELATIVE_OFFSETS.acVoltage, 10),
      acFrequency: readUInt16LEData(data, inverterOffset + INVERTER_RELATIVE_OFFSETS.acFrequency, 10),
      pvVoltage: readUInt16LEData(data, inverterOffset + INVERTER_RELATIVE_OFFSETS.pvVoltage, 10),
      pvPower: readUInt16LEData(data, inverterOffset + INVERTER_RELATIVE_OFFSETS.pvPower, 1, true),
      batteryVoltage: readUInt16LEData(data, inverterOffset + INVERTER_RELATIVE_OFFSETS.batteryVoltage, 10),
      batteryCharged: readUInt16LEData(data, inverterOffset + INVERTER_RELATIVE_OFFSETS.batteryCharged, 1, true),
      batteryChargingCurr: readUInt16LEData(data, inverterOffset + INVERTER_RELATIVE_OFFSETS.batteryChargingCurr, 10),
      batteryDisChargingCurr: readUInt16LEData(data, inverterOffset + INVERTER_RELATIVE_OFFSETS.batteryDisChargingCurr, 10),
      outputVoltage: readUInt16LEData(data, inverterOffset + INVERTER_RELATIVE_OFFSETS.outputVoltage, 10),
      outputFrequency: readUInt16LEData(data, inverterOffset + INVERTER_RELATIVE_OFFSETS.outputFrequency, 10),
      outputPower: readUInt16LEData(data, inverterOffset + INVERTER_RELATIVE_OFFSETS.outputPower, 1, true),
      outputLoad: readUInt16LEData(data, inverterOffset + INVERTER_RELATIVE_OFFSETS.outputLoad, 1, true),
      chargeState: readUInt16LEData(data, inverterOffset + INVERTER_RELATIVE_OFFSETS.chargeState, 1, true),
      loadState: readUInt16LEData(data, inverterOffset + INVERTER_RELATIVE_OFFSETS.loadState, 1, true)
    };

    return { type: "telemetry", data: parsed };
  }

  // 3. State command ack frame: 0x00 0x01
  if (data[2] === 0x00 && data[3] === 0x01) {
    const hex = data.toString("hex").toUpperCase();
    const result = {};

    if (hex === COMMANDS.chargeSolarOnly) {
      result.chargeState = 3;
    } else if (hex === COMMANDS.chargeSolarUtility) {
      result.chargeState = 2;
    } else if (hex === COMMANDS.loadSBU) {
      result.loadState = 2;
    } else if (hex === COMMANDS.loadUtility) {
      result.loadState = 0;
    }

    if (Object.keys(result).length > 0) {
      return { type: "state_ack", data: result };
    }
  }

  return null;
}

module.exports = {
  COMMANDS,
  INVERTER_RELATIVE_OFFSETS,
  calcModbusCrc,
  buildEybondModbusQuery,
  buildMpptQuery,
  buildInverterQuery,
  parseInverterData,
  parseMpptData,
  findMpptRegisterOffset,
  findInverterRegisterOffset,
  readUInt16LEData,
  readUInt16BEData
};
