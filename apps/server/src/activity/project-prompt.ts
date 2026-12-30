import type { ProjectPrompt } from './types.ts'

// A Claude project hands its threads every message inside a <wake> envelope that names the project
// and the thread. The format is Claude's own and undocumented, so a prompt that does not match is
// read as an ordinary one, and a missing part is left out rather than guessed.
const wakePattern = /^<wake\s[^>]*>\s*<project\s([^>]*)>(?:\s*<thread\s([^>]*)>)?/m
const projectIdPattern = /^chan_[A-Za-z0-9]{1,100}$/
const threadIdPattern = /^cmsg_[A-Za-z0-9]{1,100}$/
const threadTitlePattern = /^Thread title: "(.*)"$/m
const messagePattern = /<message\s([^>]*)>([\s\S]*?)<\/message>/g
const nameCharacters = 120

const namedEntities: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }

const decodedText = (text: string): string =>
  text.replace(/&(?:#(\d{1,6})|(lt|gt|quot|apos|amp));/g, (entity: string, code: string | undefined, name: string | undefined) => {
    if (name !== undefined) return namedEntities[name] ?? entity
    const codePoint = Number(code)
    return codePoint > 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : entity
  })

const attributeOf = (attributes: string, name: string): string | null => {
  const value = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attributes)?.[1]
  return value === undefined ? null : decodedText(value)
}

const shortLineOf = (value: string | null | undefined): string | null => {
  const line = value?.replace(/\s+/g, ' ').trim().slice(0, nameCharacters) ?? ''
  return line === '' ? null : line
}

const isFromPerson = (attributes: string): boolean =>
  attributeOf(attributes, 'from') === 'human' && attributeOf(attributes, 'trigger') === 'true'

/**
 * Reads the project, the thread and the person's own words out of a prompt a Claude project sent.
 * @param prompt The prompt a UserPromptSubmit hook carried.
 * @returns What it names, or null for a prompt that did not come from a project.
 */
export const projectPromptOf = (prompt: string | undefined): ProjectPrompt | null => {
  const wakeMatch = prompt === undefined ? null : wakePattern.exec(prompt)
  if (prompt === undefined || wakeMatch === null) return null
  const projectAttributes = wakeMatch[1] ?? ''
  const projectId = attributeOf(projectAttributes, 'id')
  if (projectId === null || !projectIdPattern.test(projectId)) return null

  // Only a thread is introduced by its title; the project's own conversation has none, and the
  // thread its messages name is not one of its own.
  const threadTitle = shortLineOf(threadTitlePattern.exec(prompt.slice(0, wakeMatch.index))?.[1])
  const threadId = attributeOf(wakeMatch[2] ?? '', 'ts')
  const personMessage = [...prompt.slice(wakeMatch.index).matchAll(messagePattern)]
    .filter(([, attributes]) => isFromPerson(attributes ?? ''))
    .map(([, , text]) => decodedText(text ?? '').trim())
    .filter((text) => text !== '')
    .join('\n\n')

  return {
    project: {
      projectId,
      name: shortLineOf(attributeOf(projectAttributes, 'name')),
      threadId: threadTitle !== null && threadId !== null && threadIdPattern.test(threadId) ? threadId : null,
    },
    threadTitle,
    personMessage: personMessage === '' ? null : personMessage,
  }
}
