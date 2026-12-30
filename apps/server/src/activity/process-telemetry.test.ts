import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { createTestApp, getRequest, jsonRequest } from '../app/test-app.ts'
import { createActivityStore } from './activity-store.ts'
import { agentErrorsFrom, codeLinesPointsFrom } from './ingest.ts'
import { otlpLogsSchema, otlpMetricsSchema } from './schema.ts'

const receivedAt = '2026-12-30T12:00:00.000Z'
const nanoseconds = String(BigInt(Date.parse(receivedAt)) * 1_000_000n)
const attributesOf = (values: Record<string, string>) => Object.entries(values).map(([key, stringValue]) => ({ key, value: { stringValue } }))

const counterRequest = (name: string, points: { attributes: Record<string, string>; value: number }[], aggregationTemporality = 1) => ({
  resourceMetrics: [
    {
      scopeMetrics: [
        {
          metrics: [
            {
              name,
              sum: {
                aggregationTemporality,
                dataPoints: points.map(({ attributes, value }) => ({
                  attributes: attributesOf({ 'session.id': 's1', model: 'claude-opus-5-5', ...attributes }),
                  startTimeUnixNano: nanoseconds,
                  timeUnixNano: nanoseconds,
                  asDouble: value,
                })),
              },
            },
          ],
        },
      ],
    },
  ],
})

const logsRequest = (records: Record<string, string>[]) => ({
  resourceLogs: [
    { scopeLogs: [{ logRecords: records.map((attributes) => ({ timeUnixNano: nanoseconds, attributes: attributesOf({ 'session.id': 's1', ...attributes }) })) }] },
  ],
})

const unchanged = (text: string): string => text

describe('code lines', () => {
  it('keeps added and removed lines, and only the growth of a cumulative counter', () => {
    const store = createActivityStore(new DatabaseSync(':memory:'))
    const report = (added: number) =>
      codeLinesPointsFrom(
        otlpMetricsSchema.parse(
          counterRequest(
            'claude_code.lines_of_code.count',
            [
              { attributes: { type: 'added' }, value: added },
              { attributes: { type: 'removed' }, value: 4 },
              { attributes: { type: 'other' }, value: 9 },
            ],
            2,
          ),
        ),
        receivedAt,
      )
    store.recordCodeLines(report(10))
    store.recordCodeLines(report(25))
    expect(store.readCodeLinesSince('2026-12-30')).toEqual([
      { sessionId: 's1', kind: 'added', lines: 25 },
      { sessionId: 's1', kind: 'removed', lines: 4 },
    ])
  })
})

describe('agentErrorsFrom', () => {
  it('keeps failed API requests and failed tool calls, and drops every other event', () => {
    const request = otlpLogsSchema.parse(
      logsRequest([
        { 'event.name': 'api_error', model: 'claude-opus-5-5', status_code: '529', error: 'Overloaded' },
        { 'event.name': 'tool_result', tool_name: 'Bash', success: 'false', error_type: 'ShellError' },
        { 'event.name': 'tool_result', tool_name: 'Read', success: 'true' },
        { 'event.name': 'user_prompt', prompt: 'a private prompt' },
      ]),
    )
    expect(agentErrorsFrom(request, receivedAt, unchanged)).toEqual([
      { sessionId: 's1', kind: 'api', source: 'claude-opus-5-5', detail: '529 Overloaded', occurredAt: receivedAt },
      { sessionId: 's1', kind: 'tool', source: 'Bash', detail: 'ShellError', occurredAt: receivedAt },
    ])
  })

  it('reads the event name from the body, an integer status and a boolean success', () => {
    const request = otlpLogsSchema.parse({
      resourceLogs: [
        {
          scopeLogs: [
            {
              logRecords: [
                {
                  body: { stringValue: 'claude_code.api_error' },
                  attributes: [...attributesOf({ 'session.id': 's1' }), { key: 'status_code', value: { intValue: 429 } }],
                },
                {
                  body: { stringValue: 'claude_code.tool_result' },
                  attributes: [...attributesOf({ 'session.id': 's1', tool_name: 'Edit' }), { key: 'success', value: { boolValue: false } }],
                },
              ],
            },
          ],
        },
      ],
    })
    expect(agentErrorsFrom(request, receivedAt, unchanged).map(({ source, detail }) => [source, detail])).toEqual([
      ['unknown', '429'],
      ['Edit', null],
    ])
  })

  it('redacts and shortens the error text', () => {
    const request = otlpLogsSchema.parse(logsRequest([{ 'event.name': 'api_error', error: `key-123 ${'x'.repeat(500)}` }]))
    const [error] = agentErrorsFrom(request, receivedAt, (text) => text.replace('key-123', '[redacted]'))
    expect(error?.detail).toMatch(/^\[redacted\] x+$/)
    expect(error?.detail).toHaveLength(300)
  })
})

describe('telemetry routes', () => {
  it('shows lines, errors, skills and subagents on the session, and splits usage by them', async () => {
    const clock = { now: Date.parse(receivedAt) }
    const { app, ingestTokens } = createTestApp({}, {}, clock)
    const headers = { authorization: `Bearer ${ingestTokens.createToken('Laptop').token}` }
    const post = (path: string, body: unknown) => app.request(jsonRequest('POST', path, body, headers))
    await post('/api/events', { session_id: 's1', hook_event_name: 'UserPromptSubmit' })
    await post('/api/telemetry/v1/metrics', counterRequest('claude_code.lines_of_code.count', [{ attributes: { type: 'added' }, value: 12 }]))
    await post(
      '/api/telemetry/v1/metrics',
      counterRequest('claude_code.token.usage', [
        { attributes: { type: 'output', 'skill.name': 'workflow:start', query_source: 'main' }, value: 30 },
        { attributes: { type: 'output', 'agent.name': 'Explore', query_source: 'subagent' }, value: 70 },
        { attributes: { type: 'output', query_source: 'subagent' }, value: 5 },
      ]),
    )
    const logsAnswer = await post('/api/telemetry/v1/logs', logsRequest([{ 'event.name': 'tool_result', tool_name: 'Bash', success: 'false' }]))
    expect(logsAnswer.status).toBe(200)

    expect(await (await app.request(getRequest('/api/sessions'))).json()).toMatchObject({
      sessions: [{ lines: { added: 12, removed: 0 }, errorCount: 1, skills: ['workflow:start'], subagents: ['Explore'] }],
    })
    expect(await (await app.request(getRequest('/api/usage'))).json()).toMatchObject({
      bySkill: [
        { part: 'No skill', tokens: { total: 75 } },
        { part: 'workflow:start', tokens: { total: 30 } },
      ],
      bySubagent: [
        { part: 'Explore', tokens: { total: 70 } },
        { part: 'Main session', tokens: { total: 30 } },
        { part: 'Unnamed subagent', tokens: { total: 5 } },
      ],
    })
  })

  it('refuses events without an ingest token, signed in or not', async () => {
    const { app } = createTestApp({}, { signInRequired: true })
    const answer = await app.request(jsonRequest('POST', '/api/telemetry/v1/logs', logsRequest([])))
    expect(answer.status).toBe(401)
    expect(await answer.json()).toEqual({ error: 'Send a valid ingest token' })
  })
})
