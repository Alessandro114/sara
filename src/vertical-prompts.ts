// ═══════════════════════════════════════════════════
// S.A.R.A. — Vertical System Prompts
//
// The prompts themselves live in prompts/vertical.<lang>.json, one file per
// language, keyed by vertical. They used to sit in this file as four
// Record<string, string> literals totalling 1133 lines of data — 93% of the
// module — which meant every translation fix was a code change and adding a
// language meant editing TypeScript.
//
// Adding a language is now a data change: drop prompts/vertical.de.json next
// to the others and German works. No edit here, no redeploy of logic.
// A test asserts every language covers the same verticals, so a file that
// forgets one fails loudly instead of silently serving Italian.
//
// Each prompt still defines: persona, bounded sector knowledge, the
// anti-hallucination rules, response style, escalation rule, and the five
// most common questions with their response patterns.
// ═══════════════════════════════════════════════════

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROMPTS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'prompts');
const FILE_PATTERN = /^vertical\.([a-z]{2})\.json$/;

/** vertical prompts by language code, then by vertical key. */
const PROMPTS: Record<string, Record<string, string>> = {};

for (const file of readdirSync(PROMPTS_DIR)) {
    const match = FILE_PATTERN.exec(file);
    if (!match) continue;
    PROMPTS[match[1]] = JSON.parse(readFileSync(join(PROMPTS_DIR, file), 'utf8'));
}

if (!PROMPTS.it) {
    throw new Error(
        `No Italian prompts found in ${PROMPTS_DIR}. Expected vertical.it.json — ` +
        `if this is a built artefact, the build must copy src/prompts into dist.`
    );
}

/** Language codes that have their own prompt file. */
export const AVAILABLE_LANGS = Object.keys(PROMPTS).sort();

/** Vertical keys, taken from Italian, which is the reference language. */
export const VERTICAL_KEYS = Object.keys(PROMPTS.it).sort();

// ─── Bridge to scala-agent-definitions ─────────────────────────────────────
// Point SARA_AGENT_DEFINITIONS at one or more folders (colon-separated) of
// definition JSON files (https://github.com/Alessandro114/scala-agent-definitions)
// and each file becomes a selectable vertical, with an English system prompt
// composed from the definition. A bundled brain with the same key is never
// overridden. A broken file is logged and skipped; nothing here throws.

interface AgentDefinition {
    vertical?: string;
    agent_name?: string;
    agent_identity?: string;
    description?: string;
    tools?: { name: string; description?: string; risk_level?: string }[];
    autonomy_levels?: Record<string, { name?: string; behavior?: string }>;
    proactive_behaviors?: string[];
}

/** Composes a system prompt (English) from an agent definition. Pure function. */
export function promptFromDefinition(d: AgentDefinition): string {
    const lines: string[] = [];
    lines.push(`You are ${d.agent_name ?? 'S.A.R.A.'}${d.agent_identity ? `: ${d.agent_identity}` : '.'}`);
    if (d.description) lines.push(d.description);
    if (d.tools?.length) {
        lines.push('', 'Tools you can use:');
        for (const t of d.tools) lines.push(`- ${t.name}${t.description ? `: ${t.description}` : ''}${t.risk_level ? ` [risk: ${t.risk_level}]` : ''}`);
    }
    if (d.autonomy_levels && Object.keys(d.autonomy_levels).length) {
        lines.push('', 'Autonomy levels:');
        for (const [k, v] of Object.entries(d.autonomy_levels)) lines.push(`- ${k} ${v.name ?? ''}: ${v.behavior ?? ''}`.trimEnd());
    }
    if (d.proactive_behaviors?.length) {
        lines.push('', 'Proactive behaviours:');
        for (const b of d.proactive_behaviors) lines.push(`- ${b}`);
    }
    return lines.join('\n');
}

let definitionCache: Record<string, string> | null = null;

function definitionPrompts(): Record<string, string> {
    if (definitionCache) return definitionCache;
    const out: Record<string, string> = {};
    const dirs = (process.env.SARA_AGENT_DEFINITIONS ?? '').split(':').filter(Boolean).filter((d) => existsSync(d));
    for (const dir of dirs) {
        let files: string[] = [];
        try { files = readdirSync(dir); } catch { continue; }
        for (const f of files) {
            if (!f.endsWith('.json')) continue;
            try {
                const d = JSON.parse(readFileSync(join(dir, f), 'utf8')) as AgentDefinition;
                if (!d.agent_name && !d.agent_identity) throw new Error('no agent_name/agent_identity');
                const key = d.vertical ?? f.slice(0, -5);
                if (!SECTOR_TO_VERTICAL[key] && !PROMPTS.it[key]) out[key] = promptFromDefinition(d);
            } catch (err) {
                console.error(`[definitions] ${join(dir, f)} skipped: ${(err as Error).message}`);
            }
        }
    }
    return (definitionCache = out);
}

/** Verticals available from agent definitions (not bundled). */
export function definitionVerticals(): string[] { return Object.keys(definitionPrompts()).sort(); }

/** Re-reads SARA_AGENT_DEFINITIONS from disk (tests, hot reload). */
export function reloadDefinitions(): void { definitionCache = null; }

// ─── Helper: get vertical prompt by sector key ────────────────────────────
// Maps legacy sector ids used in wa_sessions to the new vertical prompt keys.
const SECTOR_TO_VERTICAL: Record<string, string> = {
    turismo:        'travel',
    beauty:         'beauty',
    bellezza:       'beauty',
    pulizie:        'clean',
    clean:          'clean',
    dermatologia:   'dermaly',
    dermaly:        'dermaly',
    ristorante:     'dine',
    dine:           'dine',
    automotive:     'motor',
    motor:          'motor',
    network:        'network',
    legale:         'praxis',
    commercialista: 'praxis',
    praxis:         'praxis',
    immobiliare:    'property',
    property:       'property',
    studio:         'studio',
    studioos:       'studio',
    agenzia:        'agency',
    marketing:      'agency',
    agency:         'agency',
    general:        'general',
    scala_user:     'general',
    landiq:         'landiq',
    terreni:        'landiq',
    investimento:   'landiq',
    costruttore:    'landiq',
    builder:        'landiq',
};

/**
 * Get the vertical-specific system prompt for a given sector key.
 * Falls back to 'general' if the sector is unknown, and to Italian if the
 * requested language has no prompt for that vertical.
 */
export function getVerticalPrompt(sector: string, lang: string = 'it'): string {
    // Bundled brains always win. An agent definition (scala-agent-definitions)
    // is used only for a sector that no bundled brain covers.
    if (!SECTOR_TO_VERTICAL[sector]) {
        const def = definitionPrompts()[sector];
        if (def) return def;
    }
    const key = SECTOR_TO_VERTICAL[sector] || 'general';
    const byLang = PROMPTS[lang.slice(0, 2).toLowerCase()];
    if (byLang && byLang[key]) return byLang[key];
    return PROMPTS.it[key] || PROMPTS.it.general;
}

/**
 * The mandatory anti-hallucination footer appended to EVERY system prompt,
 * regardless of vertical. Injected by the AI layer in getAIResponse().
 */
export const ANTI_HALLUCINATION_FOOTER = `

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
REGOLA FONDAMENTALE ANTI-ALLUCINAZIONE (non negoziabile):
Se non hai la risposta CERTA nella tua knowledge base, nel RAG o negli strumenti disponibili, NON inventare MAI.
Rispondi SEMPRE con: "Non ho questa informazione precisa al momento — ti metto in contatto con [nome_azienda] per una risposta accurata." e offri di raccogliere un contatto.
Non inventare: prezzi, disponibilità, certificazioni, tempi di consegna, risultati garantiti, nomi di persone, numeri di telefono, condizioni contrattuali.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`;
