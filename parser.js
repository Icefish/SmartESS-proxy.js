// ProcessInverterData - Universal Parser for SmartESS Inverter Modbus binary frames

const COMMANDS = {
  // MQTT control commands
  chargeSolarOnly: "40630001000A05040506139900031CE4",
  chargeSolarUtility: "48E30001000A0504050613990002DD24",
  loadUtility: "490A0001000A05040506139A0000ACE5",
  loadSBU: "490D0001000A05040506139A00022D24",

  // Wi-Fi dongle config & handshake
  cfg: "3D0A0001000EFF020102030405080C0E191A2041",
  ping: "3D0B0001000AFF011609190F00350023",

  // Legacy hardcoded query frames (kept for compatibility)
  pollSlave5_Block1: "63BC0001000AFF0405031195002D9143",
  pollSlave1_Block1: "63BC0001000AFF0401031195002D90C7",
  pollSlave5_Block2: "63BD0001000AFF04050311C20010E142",
  pollSlave1_Block2: "63BD0001000AFF04010311C20010E046"
};

// Relative byte offset of each field from start of Register 4501
const RELATIVE_OFFSETS = {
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
 * Dynamically construct an Eybond Modbus RTU query frame for any Slave ID (1 ~ 10)
 */
function buildEybondModbusQuery(slaveId = 1, startReg = 0x1195, count = 0x002d, tid = 0x63bc) {
  const safeSlaveId = (slaveId >= 1 && slaveId <= 10) ? slaveId : 1;
  const modbusReq = Buffer.alloc(6);

  modbusReq.writeUInt8(safeSlaveId, 0);
  modbusReq.writeUInt8(0x03, 1);
  modbusReq.writeUInt16BE(startReg, 2);
  modbusReq.writeUInt16BE(count, 4);

  const crc = calcModbusCrc(modbusReq);
  const crcBuf = Buffer.alloc(2);

  crcBuf.writeUInt16LE(crc, 0);

  const payload = Buffer.concat([modbusReq, crcBuf]);
  const header = Buffer.alloc(8);

  header.writeUInt16BE(tid, 0);
  header.writeUInt16BE(0x0001, 2);
  header.writeUInt16BE(payload.length + 2, 4);
  header.writeUInt8(0xff, 6);
  header.writeUInt8(0x04, 7);

  return Buffer.concat([header, payload]);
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

/**
 * Dynamically locate the start byte of Register 4501 across different Eybond frame variants
 */
function findTelemetryRegisterOffset(data) {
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

function parseInverterData(data) {
  if (!Buffer.isBuffer(data) || data.length < 4) {
    return null;
  }

  // 1. Check for Telemetry Data Frame
  const baseOffset = findTelemetryRegisterOffset(data);

  if (baseOffset !== -1) {
    const parsed = {
      mode: readUInt16LEData(data, baseOffset + RELATIVE_OFFSETS.mode, 1, true),
      acVoltage: readUInt16LEData(data, baseOffset + RELATIVE_OFFSETS.acVoltage, 10),
      acFrequency: readUInt16LEData(data, baseOffset + RELATIVE_OFFSETS.acFrequency, 10),
      pvVoltage: readUInt16LEData(data, baseOffset + RELATIVE_OFFSETS.pvVoltage, 10),
      pvPower: readUInt16LEData(data, baseOffset + RELATIVE_OFFSETS.pvPower, 1, true),
      batteryVoltage: readUInt16LEData(data, baseOffset + RELATIVE_OFFSETS.batteryVoltage, 10),
      batteryCharged: readUInt16LEData(data, baseOffset + RELATIVE_OFFSETS.batteryCharged, 1, true),
      batteryChargingCurr: readUInt16LEData(data, baseOffset + RELATIVE_OFFSETS.batteryChargingCurr, 10),
      batteryDisChargingCurr: readUInt16LEData(data, baseOffset + RELATIVE_OFFSETS.batteryDisChargingCurr, 10),
      outputVoltage: readUInt16LEData(data, baseOffset + RELATIVE_OFFSETS.outputVoltage, 10),
      outputFrequency: readUInt16LEData(data, baseOffset + RELATIVE_OFFSETS.outputFrequency, 10),
      outputPower: readUInt16LEData(data, baseOffset + RELATIVE_OFFSETS.outputPower, 1, true),
      outputLoad: readUInt16LEData(data, baseOffset + RELATIVE_OFFSETS.outputLoad, 1, true),
      chargeState: readUInt16LEData(data, baseOffset + RELATIVE_OFFSETS.chargeState, 1, true),
      loadState: readUInt16LEData(data, baseOffset + RELATIVE_OFFSETS.loadState, 1, true)
    };

    return { type: "telemetry", data: parsed };
  }

  // 2. State command ack frame: 0x00 0x01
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
  RELATIVE_OFFSETS,
  calcModbusCrc,
  buildEybondModbusQuery,
  parseInverterData,
  findTelemetryRegisterOffset,
  readUInt16LEData
};
