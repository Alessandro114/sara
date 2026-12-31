// ═══════════════════════════════════════════════════
// Health checks for GET /api/sara/health
// ═══════════════════════════════════════════════════
// crm_contacts belongs to the SCALA CRM backend, not to a fresh
// self-hosted install. When SCALA_BACKEND_URL is empty there is no
// CRM backend to check, so a missing crm_contacts table must not
// mark the install degraded. When a backend is configured, a
// missing or broken table still reports degraded.

export type HealthStatus = 'ok' | 'degraded';

export interface HealthResult {
    status: HealthStatus;
    checks: Record<string, string>;
}

type QueryFn = (sql: string) => Promise<unknown>;

async function probeTable(query: QueryFn, table: string): Promise<string> {
    try {
        await query(`SELECT 1 FROM ${table} LIMIT 0`);
        return 'ok';
    } catch {
        return 'missing_or_broken';
    }
}

export async function runHealthChecks(
    query: QueryFn,
    backendUrl: string | undefined,
): Promise<HealthResult> {
    // Throws when the database itself is unreachable; the caller
    // turns that into a 503 "down" response.
    await query('SELECT 1');

    const checks: Record<string, string> = {};
    checks.crm_contacts = backendUrl?.trim()
        ? await probeTable(query, 'crm_contacts')
        : 'not_configured';
    checks.wa_messages = await probeTable(query, 'wa_messages');
    checks.sara_contact_profiles = await probeTable(query, 'sara_contact_profiles');

    const degraded = Object.values(checks).some(v => v === 'missing_or_broken');
    return { status: degraded ? 'degraded' : 'ok', checks };
}
