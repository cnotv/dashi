import { useCallback, useEffect, useState } from 'react'
import type { RepositoryReference, RepositorySettings } from '@dashi/contracts'
import { dashboardApi } from '@/lib/api'
import { errorMessageOf } from '@/lib/presentation'

/**
 * Loads the repositories Dashi can monitor and changes which ones it does.
 * @returns The settings, any load error, and setMonitored, which throws with the server's reason.
 */
export const useRepositorySettings = () => {
  const [settings, setSettings] = useState<RepositorySettings | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const reload = useCallback(
    () =>
      dashboardApi
        .readRepositorySettings()
        .then((loadedSettings) => {
          setSettings(loadedSettings)
          setErrorMessage(null)
        })
        .catch((loadError: unknown) => setErrorMessage(errorMessageOf(loadError))),
    [],
  )

  useEffect(() => {
    void reload()
  }, [reload])

  const setMonitored = async (repository: RepositoryReference, isMonitored: boolean): Promise<void> => {
    await dashboardApi.setRepositoryMonitored(repository, isMonitored)
    await reload()
  }

  return { settings, errorMessage, setMonitored }
}
