// ProcessInverterData - Parser for SmartESS Inverter Modbus binary frames

const COMMANDS = {
  chargeSolarOnly: '40630001000A05040506139900031CE4',
  chargeSolarUtility: '48E30001000A0504050613990002DD24',
  loadUtility: '490A0001000A05040506139A0000ACE5',
  loadSBU: '490D0001000A05040506139A00022D24',
  cfg: '3D0A0001000EFF020102030405080C0E191A2041',
  ping: '3D0B0001000AFF011609190F00350023',
  getData: '3D0C00010003001100'
};

const INDICES = {
  mode: 14,
  acVoltage: 16,
  acFrequency: 18,
  pvVoltage: 20,
  pvPower: 22,
  batteryVoltage: 24,
  batteryCharged: 26,
  batteryChargingCurr: 28,
  batteryDisChargingCurr: 30,
  outputVoltage: 32,
  outputFrequency: 34,
  outputPower: 38,
  outputLoad: 40,
  chargeState: 84,
  loadState: 86
};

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

function parseInverterData(data) {
  if (!Buffer.isBuffer(data) || data.length < 4) {
    return null;
  }

  // Telemetry frame: 0x09 0x25
  if (data[2] === 0x09 && data[3] === 0x25) {
    const parsed = {
      batteryVoltage: readUInt16LEData(data, INDICES.batteryVoltage, 10),
      batteryCharged: readUInt16LEData(data, INDICES.batteryCharged, 1, true),
      batteryChargingCurr: readUInt16LEData(data, INDICES.batteryChargingCurr, 10),
      batteryDisChargingCurr: readUInt16LEData(data, INDICES.batteryDisChargingCurr, 10),
      outputVoltage: readUInt16LEData(data, INDICES.outputVoltage, 10),
      outputFrequency: readUInt16LEData(data, INDICES.outputFrequency, 10),
      outputPower: readUInt16LEData(data, INDICES.outputPower, 1, true),
      outputLoad: readUInt16LEData(data, INDICES.outputLoad, 1, true),
      acVoltage: readUInt16LEData(data, INDICES.acVoltage, 10),
      acFrequency: readUInt16LEData(data, INDICES.acFrequency, 10),
      pvVoltage: readUInt16LEData(data, INDICES.pvVoltage, 10),
      pvPower: readUInt16LEData(data, INDICES.pvPower, 1, true),
      mode: readUInt16LEData(data, INDICES.mode, 1, true),
      chargeState: readUInt16LEData(data, INDICES.chargeState, 1, true),
      loadState: readUInt16LEData(data, INDICES.loadState, 1, true)
    };

    return { type: 'telemetry', data: parsed };
  }

  // State command ack frame: 0x00 0x01
  if (data[2] === 0x00 && data[3] === 0x01) {
    const hex = data.toString('hex').toUpperCase();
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
      return { type: 'state_ack', data: result };
    }
  }

  return null;
}

module.exports = {
  COMMANDS,
  INDICES,
  parseInverterData,
  readUInt16LEData
};
