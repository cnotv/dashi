import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { createDraftGithub, createTestApp, getRequest, jsonRequest, testOpenRouterModels } from '../app/test-app.ts'
import { sessionNameFor, sessionPromptFor } from '@dashi/contracts/first-message'

const repository = { owner: 'cnotv', name: 'generative-art' }
const startBody = (overrides: Record<string, unknown> = {}) => ({
  repository,
  issueNumber: 42,
  target: 'laptop-remote-control',
  permissionMode: 'auto',
  note: '',
  ...overrides,
})
const routineToken = 'sk-ant-oat01-exampleRoutineToken0123456789'
const issueStart: Parameters<typeof sessionPromptFor>[0] = { repository, issueNumber: 42, pullRequestNumber: null, workflow: null, note: '' }
const firstMessageOf = (overrides: Partial<typeof issueStart> = {}): string => sessionPromptFor({ ...issueStart, ...overrides }, [])

const startIdOf = async (response: Response): Promise<string> => z.object({ startId: z.string() }).parse(await response.json()).startId

const runnerRequest = (path: string, token: string, body: unknown = {}) =>
  jsonRequest('POST', `/api/runner${path}`, body, { authorization: `Bearer ${token}` })

describe('a start on a pull request', () => {
  const githubToken = 'ghp_exampleTokenValue1234567890abcd'

  it('turns the pull request back into a draft before the session starts on it', async () => {
    const github = createDraftGithub(false)
    const { app, vault } = createTestApp({ createGraphqlFetcher: github.createGraphqlFetcher })
    vault.saveSecret('github-token', githubToken)
    const response = await app.request(jsonRequest('POST', '/api/session-starts', startBody({ workflow: 'conflicts', pullRequestNumber: 43 })))
    expect(response.status).toBe(201)
    expect(github.receivedCalls.map((call) => call.variables)).toEqual([
      { owner: 'cnotv', name: 'generative-art', number: 43 },
      { pullRequestId: 'PR_kwDraft' },
    ])
  })

  it('leaves the pull request as it is for a review start, which changes nothing', async () => {
    const github = createDraftGithub(false)
    const { app, vault } = createTestApp({ createGraphqlFetcher: github.createGraphqlFetcher })
    vault.saveSecret('github-token', githubToken)
    const response = await app.request(jsonRequest('POST', '/api/session-starts', startBody({ workflow: 'review', pullRequestNumber: 43 })))
    expect(response.status).toBe(201)
    expect(await response.json()).toMatchObject({ workflow: 'review', pullRequestNumber: 43 })
    expect(github.receivedCalls).toHaveLength(0)
  })

  it('refuses a review start that names no pull request', async () => {
    const { app } = createTestApp()
    expect((await app.request(jsonRequest('POST', '/api/session-starts', startBody({ workflow: 'review' })))).status).toBe(422)
  })

  it('still starts when GitHub refuses, and leaves an issue start\'s pull request alone', async () => {
    const github = createDraftGithub(false, { errors: [{ message: 'Resource not accessible by integration' }] })
    const { app, vault } = createTestApp({ createGraphqlFetcher: github.createGraphqlFetcher })
    vault.saveSecret('github-token', githubToken)
    expect((await app.request(jsonRequest('POST', '/api/session-starts', startBody({ pullRequestNumber: 43 })))).status).toBe(201)
    const callsBefore = github.receivedCalls.length
    expect((await app.request(jsonRequest('POST', '/api/session-starts', startBody()))).status).toBe(201)
    expect(github.receivedCalls).toHaveLength(callsBefore)
  })
})

describe('sessionPromptFor', () => {
  it('opens with the router line on the issue alone, then the note, then the steps spelled out', () => {
    const [routerLine, note, introduction, skillLine, steps] = sessionPromptFor({ ...issueStart, note: 'Only the physics.' }, []).split('\n\n')
    expect(routerLine).toBe('/workflow:start https://github.com/cnotv/generative-art/issues/42')
    expect(note).toBe('Only the physics.')
    expect(introduction).toContain('on https://github.com/cnotv/generative-art/issues/42. The `workflow:start` skill picks the workflow from the request.')
    expect(skillLine).toContain('run the `workflow:start` skill yourself with `https://github.com/cnotv/generative-art/issues/42`')
    expect(steps?.split('\n').every((step, stepIndex) => step.startsWith(`${stepIndex + 1}. `))).toBe(true)
    expect(sessionNameFor(issueStart)).toBe('generative-art #42')
  })

  it('names the branch after the issue, with the type of the workflow the agent picks, and allows pushing it', () => {
    expect(firstMessageOf()).toContain('`<type>/42-<two or three word slug of the issue title>`')
    expect(firstMessageOf()).toContain('the branch type AGENTS.md gives the workflow you picked (feat, fix, refactor, docs, test or chore)')
    expect(firstMessageOf()).toContain("this message is the owner's permission to create and push it")
  })

  it('asks for the draft pull request, the checks, the git rules and staying until green', () => {
    const message = firstMessageOf()
    expect(message).toContain('open a draft pull request against the default branch, titled `<type>: <summary> (#42)`')
    expect(message).toContain('`Closes #42`')
    expect(message).toContain("run the repository's checks")
    expect(message).toContain('`--force-with-lease`')
    expect(message).toContain('waiting 2, 4, 8 and 16 seconds')
    expect(message).toContain('Stay with the pull request until it is green and mergeable')
    expect(message).toContain('mark the pull request ready')
  })

  it('has a start without an issue write one first', () => {
    const message = firstMessageOf({ issueNumber: null })
    expect(message.split('\n\n')[0]).toBe('/workflow:start')
    expect(message).toContain('run the `workflow:start` skill yourself. These steps')
    expect(message).toContain('Write the issue from the note first')
    expect(message).toContain('`<type>/<issue-number>-')
  })

  it('keeps a request that only asks a question to an answer, with no branch or pull request', () => {
    const message = firstMessageOf()
    expect(message).toContain('If the request only asks a question, answer it from the code, the issue and the documentation, and change nothing')
    expect(message).toContain('Post the answer as a comment on the issue')
    expect(message.indexOf('only asks a question')).toBeLessThan(message.indexOf('Branch:'))
  })

  it("points a conflicts start at its pull request and keeps it on that pull request's branch", () => {
    const conflictsStart = { ...issueStart, pullRequestNumber: 43, workflow: 'conflicts' as const }
    const message = sessionPromptFor(conflictsStart, [])
    expect(message.split('\n\n')[0]).toBe('/workflow:start conflicts https://github.com/cnotv/generative-art/pull/43')
    expect(message).toContain('The workflow is `conflicts`.')
    expect(message).toContain("Work on the pull request's own branch: no new issue, branch or pull request.")
    expect(message).toContain('stop and ask which wins')
    expect(message).not.toContain('Branch:')
    expect(sessionNameFor(conflictsStart)).toBe('generative-art #43 conflicts')
  })
})

describe('a review start', () => {
  const reviewStart = { ...issueStart, pullRequestNumber: 43, workflow: 'review' as const }
  const message = sessionPromptFor(reviewStart, [])

  it('runs the review workflow on the pull request', () => {
    expect(message.split('\n\n')[0]).toBe('/workflow:start review https://github.com/cnotv/generative-art/pull/43')
    expect(message).toContain('The workflow is `review`.')
    expect(sessionNameFor(reviewStart)).toBe('generative-art #43 review')
  })

  it('reads the diff and the ticket, changes nothing and posts the findings on the pull request', () => {
    expect(message).toContain('Read the diff of the pull request and the ticket it closes')
    expect(message).toContain('change nothing')
    expect(message).toContain('No issue, branch, commit or push')
    expect(message).toContain('review comment on the pull request')
    expect(message).toContain('End with a short report')
  })

  it('does not ask for the steps of a change: no tests, branch, ready mark or draft', () => {
    expect(message).not.toContain('Branch:')
    expect(message).not.toContain('Tests first')
    expect(message).not.toContain('mark the pull request ready')
    expect(message).not.toContain('turned it back to draft')
  })
})

describe('attachments', () => {
  const screenshot = { name: 'ramp.png', mediaType: 'image/png', base64: Buffer.from('not really a png').toString('base64') }

  it('carries the attachments of a session that only takes text inside its prompt', () => {
    const prompt = sessionPromptFor({ ...issueStart, note: 'See the image.' }, [screenshot])
    expect(prompt).toBe(
      [
        sessionPromptFor({ ...issueStart, note: 'See the image.' }, []),
        'Attachments, as base64. Decode each into a file outside the repository with `base64 -d` and read it:',
        `ramp.png (image/png):\n\`\`\`base64\n${screenshot.base64}\n\`\`\``,
      ].join('\n\n'),
    )
  })

  it('hands a laptop start its files once, with the claim, and never stores them', async () => {
    const { app, runnerTokens, database } = createTestApp()
    const { token } = runnerTokens.createToken('Mac mini')
    const queuedResponse = await app.request(jsonRequest('POST', '/api/session-starts', startBody({ attachments: [screenshot] })))
    expect(queuedResponse.status).toBe(201)
    expect(JSON.stringify(database.prepare('SELECT * FROM session_starts').all())).not.toContain(screenshot.base64)
    expect(await (await app.request(getRequest('/api/session-starts'))).text()).not.toContain(screenshot.base64)

    const claim = await (await app.request(runnerRequest('/claim', token))).json()
    expect(claim).toMatchObject({ prompt: firstMessageOf(), attachments: [screenshot] })

    await app.request(jsonRequest('POST', '/api/session-starts', startBody()))
    expect(await (await app.request(runnerRequest('/claim', token))).json()).toMatchObject({ attachments: [] })
  })

  it('puts the attachments of a laptop cloud start inside its prompt', async () => {
    const { app, runnerTokens } = createTestApp()
    const { token } = runnerTokens.createToken('Mac mini')
    await app.request(jsonRequest('POST', '/api/session-starts', startBody({ target: 'laptop-cloud', attachments: [screenshot] })))
    const claim = z.object({ prompt: z.string(), attachments: z.array(z.unknown()) }).parse(await (await app.request(runnerRequest('/claim', token))).json())
    expect(claim.prompt).toContain(screenshot.base64)
    expect(claim.attachments).toEqual([])
  })

  it('sends a routine its attachments inside the prompt', async () => {
    const { app, firedRoutines } = createTestApp()
    await app.request(jsonRequest('PUT', '/api/repositories/cnotv/generative-art/routine', { routineId: 'trig_01ABCDEFGHJK', token: routineToken }))
    await app.request(jsonRequest('POST', '/api/session-starts', startBody({ target: 'cloud-routine', attachments: [screenshot] })))
    expect(firedRoutines[0]?.text).toContain(screenshot.base64)
  })

  it('refuses attachments too large for the session, unsafe names and repeated names', async () => {
    const { app } = createTestApp()
    const largeFile = { name: 'large.bin', mediaType: 'application/octet-stream', base64: Buffer.alloc(41 * 1024).toString('base64') }
    const tooLarge = await app.request(jsonRequest('POST', '/api/session-starts', startBody({ target: 'laptop-cloud', attachments: [largeFile] })))
    expect(tooLarge.status).toBe(413)
    expect((await app.request(jsonRequest('POST', '/api/session-starts', startBody({ attachments: [largeFile] })))).status).toBe(201)
    const unsafeName = { ...screenshot, name: '../.ssh/authorized_keys' }
    expect((await app.request(jsonRequest('POST', '/api/session-starts', startBody({ attachments: [unsafeName] })))).status).toBe(400)
    expect((await app.request(jsonRequest('POST', '/api/session-starts', startBody({ attachments: [screenshot, screenshot] })))).status).toBe(400)
  })
})

describe('details, retry and routine tests', () => {
  const saveRoutine = (app: ReturnType<typeof createTestApp>['app']) =>
    app.request(jsonRequest('PUT', '/api/repositories/cnotv/generative-art/routine', { routineId: 'trig_01ABCDEFGHJK', token: routineToken }))

  it('shows a start with the first message it sent', async () => {
    const { app } = createTestApp()
    const startId = await startIdOf(await app.request(jsonRequest('POST', '/api/session-starts', startBody({ note: 'Keep it small' }))))
    expect(await (await app.request(getRequest(`/api/session-starts/${startId}`))).json()).toMatchObject({
      start: { startId, state: 'queued' },
      firstMessage: firstMessageOf({ note: 'Keep it small' }),
    })
    expect((await app.request(getRequest('/api/session-starts/unknown'))).status).toBe(404)
  })

  it('retries a failed start as a new one and keeps the failed one', async () => {
    const { app, startStore, firedRoutines } = createTestApp()
    await saveRoutine(app)
    const failedId = await startIdOf(await app.request(jsonRequest('POST', '/api/session-starts', startBody({ target: 'cloud-routine' }))))
    startStore.recordOutcome(failedId, { state: 'failed', sessionUrl: null, message: 'Authentication failed' })
    const retried = z.object({ startId: z.string(), state: z.string() }).parse(
      await (await app.request(jsonRequest('POST', `/api/session-starts/${failedId}/retry`, {}))).json(),
    )
    expect(retried.startId).not.toBe(failedId)
    expect(retried.state).toBe('started')
    expect(firedRoutines).toHaveLength(2)
    expect(startStore.readStart(failedId)?.state).toBe('failed')
  })

  it('retries only failed starts', async () => {
    const { app } = createTestApp()
    const startId = await startIdOf(await app.request(jsonRequest('POST', '/api/session-starts', startBody())))
    expect((await app.request(jsonRequest('POST', `/api/session-starts/${startId}/retry`, {}))).status).toBe(409)
  })

  it('discards a queued or failed start, which no runner then claims', async () => {
    const { app, runnerTokens, startStore } = createTestApp()
    const { token } = runnerTokens.createToken('Mac mini')
    const queuedId = await startIdOf(await app.request(jsonRequest('POST', '/api/session-starts', startBody())))
    const failedId = await startIdOf(await app.request(jsonRequest('POST', '/api/session-starts', startBody())))
    startStore.recordOutcome(failedId, { state: 'failed', sessionUrl: null, message: 'No runner' })

    expect((await app.request(jsonRequest('DELETE', `/api/session-starts/${queuedId}`, {}))).status).toBe(204)
    expect((await app.request(jsonRequest('DELETE', `/api/session-starts/${failedId}`, {}))).status).toBe(204)
    expect((await app.request(jsonRequest('DELETE', `/api/session-starts/${queuedId}`, {}))).status).toBe(404)
    expect(await (await app.request(getRequest('/api/session-starts'))).json()).toEqual([])
    expect((await app.request(runnerRequest('/claim', token))).status).toBe(204)
  })

  it('keeps a start a runner is launching or that started', async () => {
    const { app, runnerTokens, startStore } = createTestApp()
    const { token } = runnerTokens.createToken('Mac mini')
    const claimedId = await startIdOf(await app.request(jsonRequest('POST', '/api/session-starts', startBody())))
    await app.request(runnerRequest('/claim', token))
    const startedId = await startIdOf(await app.request(jsonRequest('POST', '/api/session-starts', startBody())))
    startStore.recordOutcome(startedId, { state: 'started', sessionUrl: null, message: null })

    expect((await app.request(jsonRequest('DELETE', `/api/session-starts/${claimedId}`, {}))).status).toBe(409)
    expect((await app.request(jsonRequest('DELETE', `/api/session-starts/${startedId}`, {}))).status).toBe(409)
    expect(startStore.readStart(claimedId)?.state).toBe('claimed')
    expect(startStore.readStart(startedId)?.state).toBe('started')
  })

  it('tests a routine with a run told to change nothing', async () => {
    const { app, firedRoutines } = createTestApp()
    expect((await app.request(jsonRequest('POST', '/api/repositories/cnotv/generative-art/routine/test', {}))).status).toBe(412)
    await saveRoutine(app)
    const testResponse = await app.request(jsonRequest('POST', '/api/repositories/cnotv/generative-art/routine/test', {}))
    expect(await testResponse.json()).toEqual({ ok: true, sessionUrl: 'https://claude.ai/code/session_01Fired' })
    expect(firedRoutines[0]?.text).toContain('Do not change any file')
  })

  it('refuses a routine first message longer than the routines API takes', async () => {
    const { app, firedRoutines } = createTestApp()
    await saveRoutine(app)
    const response = await app.request(jsonRequest('POST', '/api/session-starts', startBody({ target: 'cloud-routine', note: 'x'.repeat(20000) })))
    expect(response.status).toBe(201)
    const fortyKilobytes = { name: 'shot.png', mediaType: 'image/png', base64: Buffer.alloc(40 * 1024).toString('base64') }
    const withAttachment = await app.request(jsonRequest('POST', '/api/session-starts', startBody({ target: 'cloud-routine', attachments: [fortyKilobytes] })))
    expect(withAttachment.status).toBe(201)
    const tooLong = await app.request(
      jsonRequest('POST', '/api/session-starts', startBody({ target: 'cloud-routine', note: 'x'.repeat(20000), attachments: [fortyKilobytes] })),
    )
    expect(tooLong.status).toBe(413)
    expect(firedRoutines).toHaveLength(2)
  })

  it('describes the runner script it serves with its hash', async () => {
    const { app } = createTestApp()
    const script = await (await app.request(getRequest('/api/runner/script'))).text()
    const info = z.object({ sha256: z.string(), byteLength: z.number() }).parse(await (await app.request(getRequest('/api/runner/script-info'))).json())
    expect(info.byteLength).toBe(Buffer.byteLength(script))
    expect(info.sha256).toBe(createHash('sha256').update(script).digest('hex'))
  })
})

describe('laptop starts', () => {
  it('queues a start that a runner claims once, then reports on', async () => {
    const { app, runnerTokens } = createTestApp()
    const { token } = runnerTokens.createToken('Mac mini')
    const queuedResponse = await app.request(jsonRequest('POST', '/api/session-starts', startBody({ note: 'Keep it small' })))
    expect(await queuedResponse.clone().json()).toMatchObject({ state: 'queued', target: 'laptop-remote-control', runnerLabel: null })
    const queuedStartId = await startIdOf(queuedResponse)

    const claimResponse = await app.request(runnerRequest('/claim', token))
    expect(await claimResponse.json()).toMatchObject({
      start: { startId: queuedStartId, state: 'claimed', runnerLabel: 'Mac mini' },
      prompt: firstMessageOf({ note: 'Keep it small' }),
      sessionName: 'generative-art #42',
    })
    expect((await app.request(runnerRequest('/claim', token))).status).toBe(204)

    const reportResponse = await app.request(runnerRequest(`/starts/${queuedStartId}`, token, { state: 'started', message: 'In tmux' }))
    expect(await reportResponse.json()).toMatchObject({ state: 'started', message: 'In tmux' })
    expect(await (await app.request(getRequest('/api/session-starts'))).json()).toEqual([
      expect.objectContaining({ startId: queuedStartId, state: 'started' }),
    ])
  })

  it('shows a runner as online while it keeps asking', async () => {
    const clock = { now: Date.parse('2026-09-30T10:00:00Z') }
    const { app, runnerTokens } = createTestApp({}, {}, clock)
    const { token } = runnerTokens.createToken('Mac mini')
    await app.request(runnerRequest('/claim', token))
    const optionsPath = '/api/start-options?owner=cnotv&name=generative-art'
    expect(await (await app.request(getRequest(optionsPath))).json()).toEqual({
      runners: [{ label: 'Mac mini', lastSeenAt: '2026-09-30T10:00:00.000Z', isOnline: true }],
      routineConfigured: false,
      attachmentLimits: { fileCount: 5, fileTargetBytes: 8 * 1024 * 1024, inlineTargetBytes: 40 * 1024 },
    })
    clock.now += 60_000
    expect(await (await app.request(getRequest(optionsPath))).json()).toMatchObject({ runners: [{ isOnline: false }] })
  })

  it('refuses the runner routes without a runner token, even an ingest token', async () => {
    const { app, ingestTokens } = createTestApp()
    const { token } = ingestTokens.createToken('laptop')
    expect((await app.request(runnerRequest('/claim', token))).status).toBe(401)
    expect((await app.request(runnerRequest('/claim', 'adr_made-up'))).status).toBe(401)
  })

  it('reads a start stored with a workflow of its own as one the agent picks again', async () => {
    const { app, database } = createTestApp()
    const startId = await startIdOf(await app.request(jsonRequest('POST', '/api/session-starts', startBody())))
    database.prepare("UPDATE session_starts SET request_json = json_set(request_json, '$.workflow', 'fix') WHERE start_id = ?").run(startId)
    expect(await (await app.request(getRequest(`/api/session-starts/${startId}`))).json()).toMatchObject({ start: { startId, workflow: null } })
  })

  it('lets a runner report only on starts it claimed', async () => {
    const { app, runnerTokens } = createTestApp()
    const first = runnerTokens.createToken('Mac mini').token
    const second = runnerTokens.createToken('Laptop').token
    const queuedStartId = await startIdOf(await app.request(jsonRequest('POST', '/api/session-starts', startBody())))
    await app.request(runnerRequest('/claim', first))
    expect((await app.request(runnerRequest(`/starts/${queuedStartId}`, second, { state: 'started' }))).status).toBe(404)
  })

  it('refuses repositories that are not configured, and any workflow but conflicts and review, since the agent picks the rest', async () => {
    const { app } = createTestApp()
    expect((await app.request(jsonRequest('POST', '/api/session-starts', startBody({ repository: { owner: 'someone', name: 'else' } })))).status).toBe(404)
    expect((await app.request(jsonRequest('POST', '/api/session-starts', startBody({ workflow: 'rm -rf' })))).status).toBe(400)
    expect((await app.request(jsonRequest('POST', '/api/session-starts', startBody({ workflow: 'fix' })))).status).toBe(400)
    expect((await app.request(jsonRequest('POST', '/api/session-starts', startBody({ permissionMode: 'bypassPermissions' })))).status).toBe(400)
  })

  it('hands the runner an unattended start on an OpenRouter model, and keeps the model on a retry', async () => {
    const { app, runnerTokens, startStore } = createTestApp()
    const { token } = runnerTokens.createToken('Mac mini')
    const model = 'meta-llama/llama-3.3-70b-instruct:free'
    const startId = await startIdOf(
      await app.request(jsonRequest('POST', '/api/session-starts', startBody({ target: 'laptop-headless', openRouterModel: model }))),
    )
    expect(await (await app.request(runnerRequest('/claim', token))).json()).toMatchObject({ start: { startId, openRouterModel: model } })
    startStore.recordOutcome(startId, { state: 'failed', sessionUrl: null, message: 'Set OPENROUTER_API_KEY' })
    expect(await (await app.request(jsonRequest('POST', `/api/session-starts/${startId}/retry`, {}))).json()).toMatchObject({
      state: 'queued',
      openRouterModel: model,
    })
  })

  it('runs a start on the Claude login unless it names a model, and only an unattended one on OpenRouter', async () => {
    const { app } = createTestApp()
    expect(await (await app.request(jsonRequest('POST', '/api/session-starts', startBody()))).json()).toMatchObject({ openRouterModel: null })
    const remoteControlResponse = await app.request(jsonRequest('POST', '/api/session-starts', startBody({ openRouterModel: 'openai/gpt-5-mini' })))
    expect(remoteControlResponse.status).toBe(422)
    expect(await remoteControlResponse.json()).toEqual({ error: 'Only an unattended laptop session can run on an OpenRouter model' })
    const headless = { target: 'laptop-headless' }
    expect((await app.request(jsonRequest('POST', '/api/session-starts', startBody({ ...headless, openRouterModel: '$(whoami)' })))).status).toBe(400)
    expect((await app.request(jsonRequest('POST', '/api/session-starts', startBody({ ...headless, openRouterModel: '--model x' })))).status).toBe(400)
  })

  it('hands the runner a Claude model on every laptop target, and keeps it on a retry', async () => {
    const { app, runnerTokens, startStore } = createTestApp()
    const { token } = runnerTokens.createToken('Mac mini')
    const startId = await startIdOf(await app.request(jsonRequest('POST', '/api/session-starts', startBody({ claudeModel: 'sonnet' }))))
    expect(await (await app.request(runnerRequest('/claim', token))).json()).toMatchObject({ start: { startId, claudeModel: 'sonnet' } })
    startStore.recordOutcome(startId, { state: 'failed', sessionUrl: null, message: 'Model unavailable' })
    expect(await (await app.request(jsonRequest('POST', `/api/session-starts/${startId}/retry`, {}))).json()).toMatchObject({
      state: 'queued',
      claudeModel: 'sonnet',
    })
    const headless = await app.request(jsonRequest('POST', '/api/session-starts', startBody({ target: 'laptop-headless', claudeModel: 'claude-opus-4-1[1m]' })))
    expect(await headless.json()).toMatchObject({ claudeModel: 'claude-opus-4-1[1m]' })
  })

  it('runs a start on the login default unless it names a Claude model, and takes only an alias or a claude id', async () => {
    const { app } = createTestApp()
    expect(await (await app.request(jsonRequest('POST', '/api/session-starts', startBody()))).json()).toMatchObject({ claudeModel: null })
    const rejected = ['--dangerously-skip-permissions', 'sonnet --print', '$(whoami)', 'gpt-5', 'claude-', '']
    const statuses = await Promise.all(rejected.map(async (claudeModel) => (await app.request(jsonRequest('POST', '/api/session-starts', startBody({ claudeModel })))).status))
    expect(statuses).toEqual(rejected.map(() => 400))
  })

  it('says a cloud routine cannot take a Claude model, since the routine fixes its own', async () => {
    const { app } = createTestApp()
    const response = await app.request(jsonRequest('POST', '/api/session-starts', startBody({ target: 'cloud-routine', claudeModel: 'opus' })))
    expect(response.status).toBe(422)
    expect(await response.json()).toEqual({ error: "A cloud routine runs on the model its routine is set to, so it cannot take a Claude model" })
  })

  it('refuses a Claude model for OpenCode, and beside an OpenRouter or OpenCode model', async () => {
    const { app } = createTestApp()
    const headless = { target: 'laptop-headless', claudeModel: 'opus' }
    const opencodeResponse = await app.request(jsonRequest('POST', '/api/session-starts', startBody({ ...headless, agent: 'opencode' })))
    expect(opencodeResponse.status).toBe(422)
    expect(await opencodeResponse.json()).toEqual({ error: 'Only a Claude Code session can run on a Claude model' })
    const openRouterResponse = await app.request(jsonRequest('POST', '/api/session-starts', startBody({ ...headless, openRouterModel: 'openai/gpt-5-mini' })))
    expect(openRouterResponse.status).toBe(422)
    expect(await openRouterResponse.json()).toEqual({ error: 'A start runs on at most one of a Claude model, an OpenRouter model and an OpenCode model' })
  })

  it('hands the runner an unattended start on an OpenCode model, and keeps the model on a retry', async () => {
    const { app, runnerTokens, startStore } = createTestApp()
    const { token } = runnerTokens.createToken('Mac mini')
    const model = 'opencode/longcat-2.5-preview-free'
    const startId = await startIdOf(
      await app.request(jsonRequest('POST', '/api/session-starts', startBody({ target: 'laptop-headless', agent: 'opencode', opencodeModel: model }))),
    )
    expect(await (await app.request(runnerRequest('/claim', token))).json()).toMatchObject({ start: { startId, opencodeModel: model } })
    startStore.recordOutcome(startId, { state: 'failed', sessionUrl: null, message: 'Model unavailable' })
    expect(await (await app.request(jsonRequest('POST', `/api/session-starts/${startId}/retry`, {}))).json()).toMatchObject({
      state: 'queued',
      opencodeModel: model,
    })
  })

  it('runs a start on the default model unless it names an OpenCode one, and only an unattended one on it', async () => {
    const { app } = createTestApp()
    expect(await (await app.request(jsonRequest('POST', '/api/session-starts', startBody()))).json()).toMatchObject({ opencodeModel: null })
    const remoteControlResponse = await app.request(
      jsonRequest('POST', '/api/session-starts', startBody({ opencodeModel: 'opencode/longcat-2.5-preview-free' })),
    )
    expect(remoteControlResponse.status).toBe(422)
    expect(await remoteControlResponse.json()).toEqual({ error: 'Only an unattended laptop session can run on an OpenCode model' })
    const headless = { target: 'laptop-headless', agent: 'opencode' }
    expect((await app.request(jsonRequest('POST', '/api/session-starts', startBody({ ...headless, opencodeModel: 'openai/gpt-5-mini' })))).status).toBe(
      400,
    )
    expect((await app.request(jsonRequest('POST', '/api/session-starts', startBody({ ...headless, opencodeModel: '--model x' })))).status).toBe(400)
  })

  it('refuses an OpenCode model for Claude Code, and alongside an OpenRouter model', async () => {
    const { app } = createTestApp()
    const model = 'opencode/longcat-2.5-preview-free'
    const claudeResponse = await app.request(jsonRequest('POST', '/api/session-starts', startBody({ target: 'laptop-headless', opencodeModel: model })))
    expect(claudeResponse.status).toBe(422)
    expect(await claudeResponse.json()).toEqual({ error: 'Only an OpenCode session can run on an OpenCode model' })
    const bothResponse = await app.request(
      jsonRequest(
        'POST',
        '/api/session-starts',
        startBody({ target: 'laptop-headless', agent: 'opencode', opencodeModel: model, openRouterModel: 'openai/gpt-5-mini' }),
      ),
    )
    expect(bothResponse.status).toBe(422)
    expect(await bothResponse.json()).toEqual({ error: 'A start runs on at most one of a Claude model, an OpenRouter model and an OpenCode model' })
  })

  it('hands the runner an unattended OpenCode start, and runs every other start on Claude Code', async () => {
    const { app, runnerTokens } = createTestApp()
    const { token } = runnerTokens.createToken('Mac mini')
    expect(await (await app.request(jsonRequest('POST', '/api/session-starts', startBody()))).json()).toMatchObject({ agent: 'claude' })
    await app.request(runnerRequest('/claim', token))
    const startId = await startIdOf(
      await app.request(
        jsonRequest('POST', '/api/session-starts', startBody({ target: 'laptop-headless', agent: 'opencode', openRouterModel: 'openai/gpt-5-mini' })),
      ),
    )
    expect(await (await app.request(runnerRequest('/claim', token))).json()).toMatchObject({
      start: { startId, agent: 'opencode', openRouterModel: 'openai/gpt-5-mini' },
    })
  })

  it('refuses OpenCode anywhere but an unattended laptop start, and an agent it does not know', async () => {
    const { app } = createTestApp()
    const steerable = await app.request(jsonRequest('POST', '/api/session-starts', startBody({ agent: 'opencode' })))
    expect(steerable.status).toBe(422)
    expect(await steerable.json()).toEqual({ error: 'Only an unattended laptop session can run on OpenCode' })
    expect((await app.request(jsonRequest('POST', '/api/session-starts', startBody({ target: 'laptop-headless', agent: 'codex' })))).status).toBe(400)
  })

  it('serves the runner script without a sign-in', async () => {
    const { app } = createTestApp({}, { signInRequired: true })
    const scriptResponse = await app.request(getRequest('/api/runner/script'))
    expect(scriptResponse.status).toBe(200)
    expect(await scriptResponse.text()).toContain('DASHI_RUNNER_TOKEN')
    expect((await app.request(getRequest('/api/session-starts'))).status).toBe(401)
  })
})

describe('OpenRouter models', () => {
  it("serves OpenRouter's models and asks OpenRouter again only once the list is an hour old", async () => {
    const clock = { now: 0 }
    const { app, openRouterModelFetches } = createTestApp({}, {}, clock)
    expect(await (await app.request(getRequest('/api/openrouter-models'))).json()).toEqual(testOpenRouterModels)
    clock.now = 59 * 60 * 1000
    await app.request(getRequest('/api/openrouter-models'))
    expect(openRouterModelFetches).toEqual([0])
    clock.now = 61 * 60 * 1000
    await app.request(getRequest('/api/openrouter-models'))
    expect(openRouterModelFetches).toEqual([0, 61 * 60 * 1000])
  })

  it('serves the models only to a signed-in browser on an allowed host', async () => {
    expect((await createTestApp({}, { signInRequired: true }).app.request(getRequest('/api/openrouter-models'))).status).toBe(401)
    const attackerRequest = new Request('http://attacker.example/api/openrouter-models', { headers: { host: 'attacker.example' } })
    expect((await createTestApp().app.request(attackerRequest)).status).toBe(403)
  })
})

describe('cloud routine starts', () => {
  it('fires the repository routine with the prompt and keeps the session link', async () => {
    const { app, firedRoutines } = createTestApp()
    const saveResponse = await app.request(
      jsonRequest('PUT', '/api/repositories/cnotv/generative-art/routine', { routineId: 'trig_01ABCDEFGHJK', token: routineToken }),
    )
    expect(saveResponse.status).toBe(204)
    const settingsText = await (await app.request(getRequest('/api/repositories/cnotv/generative-art/routine'))).text()
    expect(JSON.parse(settingsText)).toEqual({ configured: true, routineId: 'trig_01ABCDEFGHJK' })
    expect(settingsText).not.toContain(routineToken)

    const started = await (await app.request(jsonRequest('POST', '/api/session-starts', startBody({ target: 'cloud-routine' })))).json()
    expect(started).toMatchObject({ state: 'started', sessionUrl: 'https://claude.ai/code/session_01Fired' })
    expect(firedRoutines).toEqual([
      { routineId: 'trig_01ABCDEFGHJK', routineToken, text: firstMessageOf() },
    ])
  })

  it('asks for a routine before firing one', async () => {
    const { app } = createTestApp()
    expect((await app.request(jsonRequest('POST', '/api/session-starts', startBody({ target: 'cloud-routine' })))).status).toBe(412)
  })
})
