import { PlusIcon } from '@radix-ui/react-icons'
import { Button, Flex, TextField } from '@radix-ui/themes'
import { useState, type FormEvent } from 'react'
import type { RepositoryReference } from '@dashi/contracts'
import { parseRepositoryKey } from '@/lib/presentation'

/** Adds a repository by its owner/name, for one that GitHub does not list for this reader. */
export const AddRepositoryForm = ({ onAdd }: { onAdd: (repository: RepositoryReference) => Promise<boolean> }) => {
  const [typedKey, setTypedKey] = useState('')
  const [isAdding, setIsAdding] = useState(false)
  const repository = parseRepositoryKey(typedKey.trim())

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (repository === null) return
    setIsAdding(true)
    const wasAdded = await onAdd(repository)
    setIsAdding(false)
    if (wasAdded) setTypedKey('')
  }

  return (
    <form onSubmit={(event) => void submit(event)}>
      <Flex gap="2">
        <TextField.Root
          value={typedKey}
          onChange={(event) => setTypedKey(event.target.value)}
          placeholder="owner/name"
          aria-label="Repository to add, as owner/name"
          autoCapitalize="none"
          autoCorrect="off"
        />
        <Button type="submit" variant="soft" disabled={repository === null} loading={isAdding}>
          <PlusIcon /> Add
        </Button>
      </Flex>
    </form>
  )
}
