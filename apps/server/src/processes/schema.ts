import { z } from 'zod'

export const workflowRunsSchema = z.object({
  workflow_runs: z.array(
    z.object({
      id: z.number(),
      name: z.string().nullish(),
      display_title: z.string(),
      html_url: z.string(),
      event: z.string(),
      status: z.string().nullable(),
      conclusion: z.string().nullable(),
      head_branch: z.string().nullable(),
      created_at: z.string(),
      run_started_at: z.string().nullish(),
      updated_at: z.string(),
      pull_requests: z.array(z.object({ number: z.number() })).nullish(),
    }),
  ),
})

// Merged and closed ones too, so a session keeps its pull request after it lands.
export const pullRequestChangesQuery = `
  query PullRequestChanges($owner: String!, $name: String!) {
    repository(owner: $owner, name: $name) {
      pullRequests(first: 100, orderBy: { field: UPDATED_AT, direction: DESC }) {
        nodes { number headRefName additions deletions }
      }
    }
  }
`

export const pullRequestChangesSchema = z.object({
  data: z.object({
    repository: z.object({
      pullRequests: z.object({
        nodes: z.array(z.object({ number: z.number(), headRefName: z.string(), additions: z.number(), deletions: z.number() })),
      }),
    }),
  }),
})
