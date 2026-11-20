// ═══════════════════════════════════════════════════
// Contract test: SARA ↔ scala-agent-definitions (Apache-2.0).
// Run: npx tsx src/__tests__/agent-definitions-contract.test.ts
//
// Where the definitions come from, in order:
//   1. SARA_AGENT_DEFINITIONS  — directory with the <vertical>.json files
//   2. ../scala-agent-definitions/definitions  — sibling checkout
//   3. node_modules/scala-agent-definitions/definitions  — npm package
// If none exists the test SKIPS (exit 0, loud message) — unless
// SARA_REQUIRE_DEFINITIONS=1, which turns the skip into a failure (use it in CI).
// A SARA_AGENT_DEFINITIONS that points nowhere is always a failure.
//
// What is guarded: every "brain" SARA ships (a key in prompts/vertical.it.json)
// must be a vertical the open schema defines, and every definition must keep
// the shape SARA relies on. Tool-level parity is NOT asserted: today SARA has
// more tools at runtime than the schema (see T18 report), so it would fail.
// ═══════════════════════════════════════════════════

import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VERTICAL_KEYS } from '../vertical-prompts.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

function findDefinitionsDir(): string | null {
    const fromEnv = process.env.SARA_AGENT_DEFINITIONS;
    if (fromEnv) {
        assert.ok(existsSync(fromEnv), `SARA_AGENT_DEFINITIONS=${fromEnv} does not exist`);
        return fromEnv;
    }
    const candidates = [
        join(ROOT, '..', 'scala-agent-definitions', 'definitions'),
        join(ROOT, 'node_modules', 'scala-agent-definitions', 'definitions'),
    ];
    return candidates.find(existsSync) ?? null;
}

type Definition = {
    vertical: string;
    agent_name: string;
    agent_identity: string;
    description: string;
    tools: Array<{ name: string; description: string; risk_level: string; requires_db: boolean; params: Record<string, unknown> }>;
    autonomy_levels: Record<string, unknown>;
    proactive_behaviors: string[];
};

const RISK = new Set(['low', 'medium', 'high', 'critical']);

function loadAll(dir: string): Map<string, Definition> {
    const out = new Map<string, Definition>();
    for (const f of readdirSync(dir).filter(n => n.endsWith('.json')).sort()) {
        const d = JSON.parse(readFileSync(join(dir, f), 'utf8')) as Definition;
        assert.equal(d.vertical, f.replace(/\.json$/, ''), `${f}: "vertical" must match the file name`);
        out.set(d.vertical, d);
    }
    return out;
}

function testEveryDefinitionHasTheExpectedShape(defs: Map<string, Definition>): void {
    assert.ok(defs.size >= 20, `expected at least 20 definitions, got ${defs.size}`);
    for (const [v, d] of defs) {
        for (const k of ['agent_name', 'agent_identity', 'description'] as const) {
            assert.equal(typeof d[k], 'string', `${v}: ${k} must be a string`);
            assert.ok(d[k].length > 0, `${v}: ${k} is empty`);
        }
        assert.ok(Array.isArray(d.tools) && d.tools.length > 0, `${v}: tools must be a non-empty array`);
        const names = new Set<string>();
        for (const t of d.tools) {
            assert.ok(/^[a-z][a-z0-9_]*$/.test(t.name), `${v}: bad tool name "${t.name}"`);
            assert.ok(!names.has(t.name), `${v}: duplicate tool ${t.name}`);
            names.add(t.name);
            assert.ok(RISK.has(t.risk_level), `${v}.${t.name}: bad risk_level "${t.risk_level}"`);
            assert.equal(typeof t.requires_db, 'boolean', `${v}.${t.name}: requires_db must be boolean`);
            assert.equal(typeof t.params, 'object', `${v}.${t.name}: params must be an object`);
        }
        assert.equal(typeof d.autonomy_levels, 'object', `${v}: autonomy_levels missing`);
        assert.ok(Array.isArray(d.proactive_behaviors), `${v}: proactive_behaviors must be an array`);
    }
    console.log(`✅ testEveryDefinitionHasTheExpectedShape: ${defs.size} definitions`);
}

function testEveryShippedBrainIsADefinedVertical(defs: Map<string, Definition>): void {
    const missing = VERTICAL_KEYS.filter(k => !defs.has(k));
    assert.deepEqual(missing, [], `brains with no definition in the open schema: ${missing.join(', ')}`);
    console.log(`✅ testEveryShippedBrainIsADefinedVertical: ${VERTICAL_KEYS.length} brains, all defined`);
}

function testContractCanFail(defs: Map<string, Definition>): void {
    // Mutant: a brain the schema does not know must be reported.
    const copy = new Map(defs);
    copy.delete('dine');
    assert.throws(() => testEveryShippedBrainIsADefinedVertical(copy), /dine/);
    console.log('✅ testContractCanFail: removing "dine" is detected');
}

const dir = findDefinitionsDir();
if (!dir) {
    if (process.env.SARA_REQUIRE_DEFINITIONS === '1') {
        console.error('✖ scala-agent-definitions not found and SARA_REQUIRE_DEFINITIONS=1');
        process.exit(1);
    }
    console.log('⏭  SKIP agent-definitions contract: set SARA_AGENT_DEFINITIONS=<dir> (or SARA_REQUIRE_DEFINITIONS=1 to make this fatal)');
    process.exit(0);
}
const defs = loadAll(dir);
testEveryDefinitionHasTheExpectedShape(defs);
testEveryShippedBrainIsADefinedVertical(defs);
testContractCanFail(defs);
