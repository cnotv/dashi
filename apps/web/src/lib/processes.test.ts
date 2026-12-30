import { describe, expect, it } from 'vitest'
import { sampleProcessesReport } from '@/demo/sample-activity'
import { filterProcessRows, processRowsFrom, processTotalsOf } from './processes'

const now = Date.parse('2026-12-30T12:00:00.000Z')
const rows = processRowsFrom(sampleProcessesReport(24, now))
const noFilters = { kind: 'all', repositoryKey: null, onlyProblems: false } as const

describe('processRowsFrom', () => {
  it('lists sessions and CI runs together, the latest start first', () => {
    const starts = rows.map((row) => row.startedAt)
    expect(starts).toEqual([...starts].sort().reverse())
    expect(new Set(rows.map((row) => row.kind))).toEqual(new Set(['agent', 'ci']))
  })

  it('ties a session to the pull request of its branch and what that changes', () => {
    expect(rows.find((row) => row.rowKey === 'agent:c1a7e3d2-demo-working')).toMatchObject({
      pullRequestNumber: 14,
      pullRequestLines: { added: 612, removed: 148 },
      errorCount: 2,
    })
  })

  it('counts a running CI run up to now, and gives Codex neither a cost nor an error count', () => {
    expect(rows.find((row) => row.rowKey === 'ci:105')?.durationMilliseconds).toBe(3 * 60_000)
    expect(rows.find((row) => row.runBy === 'Codex')).toMatchObject({ cost: null, errorCount: null })
  })
})

describe('filterProcessRows', () => {
  it('keeps only failed runs and sessions with errors', () => {
    const problems = filterProcessRows(rows, { ...noFilters, onlyProblems: true })
    expect(problems.map((row) => row.rowKey).sort()).toEqual(['agent:b9f04c11-demo-waiting', 'agent:c1a7e3d2-demo-working', 'ci:104'])
  })

  it('narrows by kind and repository', () => {
    const apiRows = filterProcessRows(rows, { ...noFilters, kind: 'agent', repositoryKey: 'cnotv/example-api' })
    expect(apiRows.every((row) => row.kind === 'agent' && row.repository?.name === 'example-api')).toBe(true)
    expect(apiRows).not.toHaveLength(0)
  })
})

describe('processTotalsOf', () => {
  it('leaves a running CI run out of the finished ones', () => {
    expect(processTotalsOf(rows)).toMatchObject({ ciRunCount: 4, finishedCiRunCount: 3, failedCiRunCount: 1, errorCount: 3 })
  })
})
