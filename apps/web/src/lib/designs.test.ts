import { describe, expect, it } from 'vitest'
import type { DesignSummary } from '@dashi/contracts'
import { designoLink, filterDesigns, openCommentsLabel } from './designs'

const designOf = (name: string, openCommentCount: number | null): DesignSummary => ({ fileId: name, name, updatedAt: '2026-12-01T00:00:00Z', openCommentCount })
const designs = [designOf('Lobby UI', 2), designOf('Lobby kit', 0), designOf('Poster', null)]

describe('filterDesigns', () => {
  it('matches part of the name in any case, and keeps only commented designs when asked', () => {
    expect(filterDesigns(designs, { search: ' lobby ', onlyCommented: false }).map((design) => design.name)).toEqual(['Lobby UI', 'Lobby kit'])
    expect(filterDesigns(designs, { search: '', onlyCommented: true }).map((design) => design.name)).toEqual(['Lobby UI'])
  })
})

describe('designoLink', () => {
  it('opens a design, on a page when one is named', () => {
    expect(designoLink('https://designo.example.com', 'file-1')).toBe('https://designo.example.com/files/file-1')
    expect(designoLink('https://designo.example.com', 'file-1', 'a:b')).toBe('https://designo.example.com/files/file-1?page=a%3Ab')
  })
})

describe('openCommentsLabel', () => {
  it('says when the comments could not be read rather than none', () => {
    expect([null, 0, 1, 2].map(openCommentsLabel)).toEqual(['Comments not read', '0 open comments', '1 open comment', '2 open comments'])
  })
})
