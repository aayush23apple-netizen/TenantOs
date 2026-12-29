const { spawnSync } = require("node:child_process");

const checks = [
    ["MongoDB Connection", "testConnection.js"],
    ["Master Model Factory", "testMasterModelFactory.js"],
    ["Tenant Model Factory", "testModelFactory.js"],
    ["Tenant Database Isolation", "testTenantConnection.js"],
    ["Tenant Registration", "testTenantService.js"],
    ["Idempotent Tenant Seeding", "scripts/seedTenants.js"],
    ["Database Index Verification", "scripts/verifyIndexes.js"]
];

const results = [];

console.log("\n======================================");
console.log("       TENANTOS PHASE 1 VERIFICATION");
console.log("======================================");

for (const [name, file] of checks) {
    console.log(`\n\n>>> Running: ${name}`);
    console.log("--------------------------------------");

    const result = spawnSync(
        process.execPath,
        [file],
        {
            stdio: "inherit",
            env: process.env
        }
    );

    const passed = result.status === 0 && !result.error;

    results.push({ name, passed });

    if (!passed) {
        console.error(`\nFAILED: ${name}`);
        if (result.error) console.error(result.error.message);
        break;
    }

    console.log(`\nPASSED: ${name}`);
}

console.log("\n======================================");
console.log("             FINAL REPORT");
console.log("======================================");

for (const result of results) {
    console.log(`${result.passed ? "PASS" : "FAIL"}  ${result.name}`);
}

const passedCount = results.filter(r => r.passed).length;
const failedCount = results.length - passedCount;

console.log(`\nPassed: ${passedCount}/${checks.length}`);
console.log(`Failed: ${failedCount}/${checks.length}`);

if (passedCount === checks.length) {
    console.log("\nPHASE 1 VERIFICATION: SUCCESS");
} else {
    console.log("\nPHASE 1 VERIFICATION: INCOMPLETE");
    process.exitCode = 1;
}
