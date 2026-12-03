const assert = require('assert');
const { parseInverterData } = require('../parser');

const testHex = '2B270925008205110000119511D10400CE08F301B90001007C00420000000000CE08F301100000000100010072B20000C1A200000100DC05DC05E60006007800E600F401060000000000F9231601D70F72006501020001000000020000003C00E6001E00740087007E007D0064008D003C0078001E0062ECE90E010000004A000000000000000000';
const buffer = Buffer.from(testHex, 'hex');

const result = parseInverterData(buffer);

console.log('Parsed Inverter Data:', result);

assert(result !== null, 'Result should not be null');
assert.strictEqual(result.type, 'telemetry');
assert.strictEqual(result.data.batteryVoltage, 12.4);
assert.strictEqual(result.data.batteryCharged, 66);
assert.strictEqual(result.data.batteryChargingCurr, 0.0);
assert.strictEqual(result.data.batteryDisChargingCurr, 0.0);
assert.strictEqual(result.data.outputVoltage, 225.4);
assert.strictEqual(result.data.outputFrequency, 49.9);
assert.strictEqual(result.data.outputPower, 0);
assert.strictEqual(result.data.outputLoad, 1);
assert.strictEqual(result.data.acVoltage, 225.4);
assert.strictEqual(result.data.acFrequency, 49.9);
assert.strictEqual(result.data.pvVoltage, 18.5);
assert.strictEqual(result.data.pvPower, 1);
assert.strictEqual(result.data.mode, 4);
assert.strictEqual(result.data.chargeState, 2);
assert.strictEqual(result.data.loadState, 1);

console.log('✅ All parser tests passed! Output matches Java testDataExtract exactly.');
