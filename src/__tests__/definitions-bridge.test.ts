// Runtime bridge: SARA_AGENT_DEFINITIONS folders become selectable verticals.
// Run: npx tsx src/__tests__/definitions-bridge.test.ts
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'sara-defs-'));
const def = (vertical: string, name: string) => JSON.stringify({
    vertical, agent_name: name, agent_identity: `assistant for ${vertical}`,
    tools: [{ name: 'check_stock', description: 'stock', risk_level: 'low' }],
    autonomy_levels: { '1': { name: 'Ask', behavior: 'asks first' } },
    proactive_behaviors: ['reminds'],
});
writeFileSync(join(dir, 'zoo.json'), def('zoo', 'ZooAgent'));
writeFileSync(join(dir, 'dine.json'), def('dine', 'ShouldNotOverride'));
writeFileSync(join(dir, 'broken.json'), '{not json');
writeFileSync(join(dir, 'empty.json'), '{}');

// 1. without the env var nothing changes
delete process.env.SARA_AGENT_DEFINITIONS;
const m = await import('../vertical-prompts.js');
assert.deepEqual(m.definitionVerticals(), []);
const baseDine = m.getVerticalPrompt('dine', 'en');
const baseUnknown = m.getVerticalPrompt('zoo', 'en');
assert.equal(baseUnknown, m.getVerticalPrompt('general', 'en'));

// 2. with it: new vertical appears, bundled brain is untouched, bad files skipped
process.env.SARA_AGENT_DEFINITIONS = dir;
m.reloadDefinitions();
assert.deepEqual(m.definitionVerticals(), ['zoo']);
const zoo = m.getVerticalPrompt('zoo', 'it');
assert.match(zoo, /ZooAgent/);
assert.match(zoo, /check_stock/);
assert.equal(m.getVerticalPrompt('dine', 'en'), baseDine);
assert.ok(!m.getVerticalPrompt('dine', 'en').includes('ShouldNotOverride'));

// 3. missing folder is not an error
process.env.SARA_AGENT_DEFINITIONS = join(dir, 'nope');
m.reloadDefinitions();
assert.deepEqual(m.definitionVerticals(), []);
console.log('definitions-bridge: OK');
