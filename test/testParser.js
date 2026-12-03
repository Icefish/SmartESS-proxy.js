const assert = require("assert");
const { parseInverterData, buildEybondModbusQuery } = require("../parser");

// Test 1: Paxy custom dump frame (starts with 2B27 0925...)
const paxyHex = "2B270925008205110000119511D10400CE08F301B90001007C00420000000000CE08F301100000000100010072B20000C1A200000100DC05DC05E60006007800E600F401060000000000F9231601D70F72006501020001000000020000003C00E6001E00740087007E007D0064008D003C0078001E0062ECE90E010000004A000000000000000000";
const paxyBuf = Buffer.from(paxyHex, "hex");
const res1 = parseInverterData(paxyBuf);

console.log("Test 1 (Paxy format):", res1.data);
assert(res1 !== null, "Result 1 should not be null");
assert.strictEqual(res1.type, "telemetry");
assert.strictEqual(res1.data.batteryVoltage, 12.4);
assert.strictEqual(res1.data.batteryCharged, 66);
assert.strictEqual(res1.data.outputVoltage, 225.4);
assert.strictEqual(res1.data.acVoltage, 225.4);
assert.strictEqual(res1.data.pvVoltage, 18.5);
assert.strictEqual(res1.data.mode, 4);

// Test 2: Standard Eybond Modbus Pass-through frame (Slave 5: FF 04 05 03 5A...)
const regPayload = paxyBuf.slice(14, 14 + 90);
const eybondHeader5 = Buffer.from("63BC00010061FF0405035A", "hex");
const crc5 = Buffer.from("9143", "hex");
const eybondBuf5 = Buffer.concat([eybondHeader5, regPayload, crc5]);
const res2 = parseInverterData(eybondBuf5);

console.log("Test 2 (Eybond Slave 5 format):", res2.data);
assert(res2 !== null, "Result 2 should not be null");
assert.strictEqual(res2.type, "telemetry");
assert.strictEqual(res2.data.batteryVoltage, 12.4);

// Test 3: Standard Eybond Modbus Pass-through frame (Slave 1: FF 04 01 03 5A...)
const eybondHeader1 = Buffer.from("63BC00010061FF0401035A", "hex");
const crc1 = Buffer.from("90C7", "hex");
const eybondBuf1 = Buffer.concat([eybondHeader1, regPayload, crc1]);
const res3 = parseInverterData(eybondBuf1);

console.log("Test 3 (Eybond Slave 1 format):", res3.data);
assert(res3 !== null, "Result 3 should not be null");
assert.strictEqual(res3.type, "telemetry");
assert.strictEqual(res3.data.batteryVoltage, 12.4);

// Test 4: Dynamic buildEybondModbusQuery validation for Slave 1 and Slave 5
const querySlave1 = buildEybondModbusQuery(1);
const querySlave5 = buildEybondModbusQuery(5);

console.log("Test 4 (Generated query Slave 1):", querySlave1.toString("hex").toUpperCase());
console.log("Test 4 (Generated query Slave 5):", querySlave5.toString("hex").toUpperCase());

assert.strictEqual(querySlave1.toString("hex").toUpperCase(), "63BC0001000AFF0401031195002D90C7");
assert.strictEqual(querySlave5.toString("hex").toUpperCase(), "63BC0001000AFF0405031195002D9143");

console.log("✅ All tests passed! Dynamic Slave ID query & multi-slave frame parsing verified.");
