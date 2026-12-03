const assert = require("assert");
const { parseInverterData, buildMpptQuery, buildInverterQuery } = require("../parser");

// ==========================================
// Test 1: Real MPPT Controller Frame (from device 192.168.1.228)
// ==========================================
const mpptHex = "3F1D0001002FFF040103280001000100002150005D04000002047004700390025808B10461002A04620000002900000000D995BA62";
const mpptBuf = Buffer.from(mpptHex, "hex");
const mpptResult = parseInverterData(mpptBuf);

console.log("Test 1 (Real MPPT Controller frame):", mpptResult);
assert(mpptResult !== null, "MPPT result should not be null");
assert.strictEqual(mpptResult.type, "telemetry");
assert.strictEqual(mpptResult.data.deviceType, "MPPT");
assert.strictEqual(mpptResult.data.pvVoltage, 222.5);
assert.strictEqual(mpptResult.data.chargeVoltage, 112.1);
assert.strictEqual(mpptResult.data.batteryChargingCurr, 4.2);
assert.strictEqual(mpptResult.data.batteryVoltage, 112.2);
assert.strictEqual(mpptResult.data.batteryCharged, 93);
assert.strictEqual(mpptResult.data.moduleTemp, 41);
assert.strictEqual(mpptResult.data.totalEnergy, 55.701);
assert.strictEqual(mpptResult.data.batteryType, "LiFePO4");
assert.strictEqual(mpptResult.data.batteryPower, 471);

// ==========================================
// Test 2: Inverter Frame (Paxy legacy dump)
// ==========================================
const paxyHex = "2B270925008205110000119511D10400CE08F301B90001007C00420000000000CE08F301100000000100010072B20000C1A200000100DC05DC05E60006007800E600F401060000000000F9231601D70F72006501020001000000020000003C00E6001E00740087007E007D0064008D003C0078001E0062ECE90E010000004A000000000000000000";
const paxyBuf = Buffer.from(paxyHex, "hex");
const paxyResult = parseInverterData(paxyBuf);

console.log("Test 2 (Paxy format):", paxyResult.data);
assert(paxyResult !== null, "Paxy result should not be null");
assert.strictEqual(paxyResult.data.batteryVoltage, 12.4);
assert.strictEqual(paxyResult.data.batteryCharged, 66);
assert.strictEqual(paxyResult.data.outputVoltage, 225.4);
assert.strictEqual(paxyResult.data.pvVoltage, 18.5);

// ==========================================
// Test 3: MPPT Query Generation
// ==========================================
const mpptQuery1 = buildMpptQuery(1);
console.log("Test 3 (Generated MPPT query Slave 1):", mpptQuery1.toString("hex").toUpperCase());
assert.strictEqual(mpptQuery1.toString("hex").toUpperCase(), "63BC0001000AFF0401030000001445C5");

// ==========================================
// Test 4: Inverter Query Generation
// ==========================================
const inverterQuery1 = buildInverterQuery(1);
console.log("Test 4 (Generated Inverter query Slave 1):", inverterQuery1.toString("hex").toUpperCase());
assert.strictEqual(inverterQuery1.toString("hex").toUpperCase(), "63BC0001000AFF0401031195002D90C7");


// ==========================================
// Test 5: Home Assistant Discovery Payload Validation
// ==========================================
const { getMpptDiscoveryEntities, getInverterDiscoveryEntities } = require("../haDiscovery");
const mpptEntities = getMpptDiscoveryEntities("paxyhome/Inverter/");
assert(mpptEntities.length >= 10, "Should generate at least 10 MPPT discovery entities");

const totalEnergySensor = mpptEntities.find(e => e.objectId === "total_energy");
assert(totalEnergySensor !== undefined, "total_energy sensor should exist");
assert.strictEqual(totalEnergySensor.config.device_class, "energy");
assert.strictEqual(totalEnergySensor.config.state_class, "total_increasing");
assert.strictEqual(totalEnergySensor.config.unit_of_measurement, "kWh");
assert.strictEqual(totalEnergySensor.config.device.identifiers[0], "smartess_mppt");

console.log("Test 5 (HA Discovery Entities Count):", mpptEntities.length);
console.log("Test 5 (Energy Sensor Config for HA Dashboard):", totalEnergySensor.config);

console.log("✅ All tests passed! MPPT Controller, Inverter decoders, and HA Discovery verified.");
