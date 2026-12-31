// ═══════════════════════════════════════════════════
// health-checks tests
// Run: npx tsx src/__tests__/health-checks.test.ts
// ═══════════════════════════════════════════════════

import assert from 'node:assert/strict';
import { runHealthChecks } from '../lib/health-checks.js';

// Fake pool: every probed table in `broken` throws, the rest succeed.
function fakeQuery(broken: string[]) {
    return async (sql: string): Promise<unknown> => {
        for (const table of broken) {
            if (sql.includes(`FROM ${table}`)) throw new Error(`relation "${table}" does not exist`);
        }
        return {};
    };
}

async function testNoBackendReportsOk(): Promise<void> {
    // Fresh install: no CRM backend, so crm_contacts does not exist.
    const result = await runHealthChecks(fakeQuery(['crm_contacts']), '');
    assert.equal(result.status, 'ok');
    assert.equal(result.checks.crm_contacts, 'not_configured');
    assert.equal(result.checks.wa_messages, 'ok');
    assert.equal(result.checks.sara_contact_profiles, 'ok');
    console.log('✅ testNoBackendReportsOk: empty SCALA_BACKEND_URL reports ok');
}

async function testUnsetBackendReportsOk(): Promise<void> {
    const result = await runHealthChecks(fakeQuery(['crm_contacts']), undefined);
    assert.equal(result.status, 'ok');
    assert.equal(result.checks.crm_contacts, 'not_configured');
    console.log('✅ testUnsetBackendReportsOk: unset SCALA_BACKEND_URL reports ok');
}

async function testConfiguredBackendBrokenTableDegraded(): Promise<void> {
    const result = await runHealthChecks(
        fakeQuery(['crm_contacts']),
        'https://backend.example.com',
    );
    assert.equal(result.status, 'degraded');
    assert.equal(result.checks.crm_contacts, 'missing_or_broken');
    console.log('✅ testConfiguredBackendBrokenTableDegraded: configured backend + broken table is degraded');
}

async function testConfiguredBackendHealthyTableOk(): Promise<void> {
    const result = await runHealthChecks(fakeQuery([]), 'https://backend.example.com');
    assert.equal(result.status, 'ok');
    assert.equal(result.checks.crm_contacts, 'ok');
    console.log('✅ testConfiguredBackendHealthyTableOk: configured backend + healthy table is ok');
}

async function testBrokenOwnTableStillDegraded(): Promise<void> {
    const result = await runHealthChecks(fakeQuery(['wa_messages']), '');
    assert.equal(result.status, 'degraded');
    assert.equal(result.checks.wa_messages, 'missing_or_broken');
    console.log('✅ testBrokenOwnTableStillDegraded: broken bot table is degraded even without a backend');
}

async function testDatabaseDownThrows(): Promise<void> {
    const down = async (): Promise<unknown> => { throw new Error('connection refused'); };
    await assert.rejects(() => runHealthChecks(down, ''));
    console.log('✅ testDatabaseDownThrows: unreachable database still throws for the 503 path');
}

await testNoBackendReportsOk();
await testUnsetBackendReportsOk();
await testConfiguredBackendBrokenTableDegraded();
await testConfiguredBackendHealthyTableOk();
await testBrokenOwnTableStillDegraded();
await testDatabaseDownThrows();
console.log('health-checks: all tests passed');
