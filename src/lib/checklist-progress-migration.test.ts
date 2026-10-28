// FIX-24 part 1: the migration that makes checklist_progress treat a NULL
// shipment_id as one key. Static checks on the SQL text: the dedupe stays
// scoped to duplicate groups, nothing destructive beyond that, and the
// constraint keeps its name so the app's onConflict string stays valid.
// The behaviour itself is proven against a real database in
// grants.integration.test.ts.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const MIGRATION = resolve(__dirname, '../../supabase/migrations/20261027000001_checklist_progress_nulls_not_distinct.sql')
const CONSTRAINT = 'checklist_progress_company_id_shipment_id_country_code_key'

/** The SQL with `--` comment lines removed, so checks look at statements only. */
function statements(): string {
  return readFileSync(MIGRATION, 'utf8')
    .split('\n')
    .filter(line => !line.trim().startsWith('--'))
    .join('\n')
}

describe('checklist_progress NULLS NOT DISTINCT migration', () => {
  it('adds the unique constraint as NULLS NOT DISTINCT on the same three columns', () => {
    expect(statements()).toContain('UNIQUE NULLS NOT DISTINCT (company_id, shipment_id, country_code)')
  })

  it('drops and re-adds the constraint under its existing name', () => {
    const sql = statements()
    expect(sql).toMatch(new RegExp(`DROP CONSTRAINT\\s+${CONSTRAINT}`))
    expect(sql).toMatch(new RegExp(`ADD CONSTRAINT\\s+${CONSTRAINT}`))
  })

  it('deletes only strictly older rows of the same (company, country, shipment-or-NULL) group', () => {
    const sql = statements()
    const del = sql.slice(sql.indexOf('DELETE FROM public.checklist_progress'))
    expect(sql).toContain('DELETE FROM public.checklist_progress')
    expect(del).toMatch(/USING\s+public\.checklist_progress/)
    expect(del).toMatch(/a\.company_id\s*=\s*b\.company_id/)
    expect(del).toMatch(/a\.country_code\s*=\s*b\.country_code/)
    expect(del).toMatch(/a\.shipment_id\s+IS NOT DISTINCT FROM\s+b\.shipment_id/)
    expect(del).toMatch(/\(a\.updated_at,\s*a\.id\)\s*<\s*\(b\.updated_at,\s*b\.id\)/)
  })

  it('merges ticks into the kept row before any duplicate is deleted', () => {
    const sql = statements()
    expect(sql).toContain('jsonb_object_agg')
    expect(sql).toContain('jsonb_each')
    const update = sql.indexOf('UPDATE public.checklist_progress')
    const del = sql.indexOf('DELETE FROM public.checklist_progress')
    expect(update).toBeGreaterThanOrEqual(0)
    expect(del).toBeGreaterThan(update)
  })

  it('only updates the newest row of a multi-row group', () => {
    const sql = statements()
    const update = sql.slice(sql.indexOf('UPDATE public.checklist_progress'), sql.indexOf('DELETE FROM public.checklist_progress'))
    expect(update).toMatch(/HAVING\s+count\(\*\)\s*>\s*1/i)
    expect(update).toMatch(/a\.company_id\s*=\s*t\.company_id/)
    expect(update).toMatch(/a\.shipment_id\s+IS NOT DISTINCT FROM\s+t\.shipment_id/)
  })

  it('is not destructive beyond the scoped delete and touches no grants or policies', () => {
    const sql = statements()
    expect(sql).not.toMatch(/TRUNCATE/i)
    expect(sql).not.toMatch(/DROP\s+TABLE/i)
    expect(sql).not.toMatch(/\bGRANT\b/i)
    expect(sql).not.toMatch(/\bREVOKE\b/i)
    expect(sql).not.toMatch(/ALTER\s+POLICY/i)
    expect(sql.match(/DELETE\s+FROM/gi)).toHaveLength(1)
  })
})
