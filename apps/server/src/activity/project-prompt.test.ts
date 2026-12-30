import { describe, expect, it } from 'vitest'
import { projectPromptOf } from './project-prompt.ts'

const wakeOf = (body: string, projectAttributes = 'id="chan_01Demo" name="Webhooks" type="project"'): string =>
  `<wake reason="mention" current-time="2026-12-30T12:00:00Z">\n  <project ${projectAttributes}>\n    <thread ts="cmsg_01Thread">\n${body}\n    </thread>\n  </project>\n</wake>`

const personMessage = (text: string): string => `      <message trigger="true" from="human" trust="principal" id="cmsg_01Said">${text}</message>`

describe('projectPromptOf', () => {
  it('reads the project, the thread with its title, and what the person wrote', () => {
    const firstPrompt = `Project: "Webhooks"\nThread title: "Retry webhooks that time out"\n\n${wakeOf(personMessage('Can&#39;t we retry &lt;30 s timeouts?'))}`
    expect(projectPromptOf(firstPrompt)).toEqual({
      project: { projectId: 'chan_01Demo', name: 'Webhooks', threadId: 'cmsg_01Thread' },
      threadTitle: 'Retry webhooks that time out',
      personMessage: "Can't we retry <30 s timeouts?",
    })
  })

  it('decodes an escaped entity once, so text about markup survives', () => {
    expect(projectPromptOf(wakeOf(personMessage('Escape &amp;lt; too')))?.personMessage).toBe('Escape &lt; too')
  })

  it('leaves out a name, a thread and a message the prompt does not give', () => {
    const systemWake = wakeOf('      <message trigger="true" from="system">Checks passed</message>', 'id="chan_01Demo" type="project"')
    expect(projectPromptOf(systemWake)).toEqual({
      project: { projectId: 'chan_01Demo', name: null, threadId: null },
      threadTitle: null,
      personMessage: null,
    })
  })

  it("takes no thread title from the person's own message", () => {
    expect(projectPromptOf(wakeOf(personMessage('Look:\nThread title: "Not this"\n')))?.threadTitle).toBeNull()
  })

  it('reads any other prompt as an ordinary one', () => {
    const prompts = [undefined, '', 'Fix the wake lock', 'What does <wake reason="x"> mean?', wakeOf('', 'id="../../x" name="Forged"')]
    expect(prompts.map(projectPromptOf)).toEqual([null, null, null, null, null])
  })
})
