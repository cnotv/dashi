import { useState } from 'react'
import { usePolledResource } from '@/hooks/usePolledResource'
import { dashboardApi } from '@/lib/api'

const pollMilliseconds = 60_000

/**
 * Reads the connected Designo server's designs, and connects or disconnects one.
 * @returns The designs or why there are none, any error, connect, which leaves the page for Designo, and disconnect.
 */
export const useDesigns = () => {
  const [disconnectCount, setDisconnectCount] = useState(0)
  const { resource: overview, errorMessage } = usePolledResource(`designs:${disconnectCount}`, () => dashboardApi.readDesigns(), pollMilliseconds)

  const connect = async (address: string): Promise<void> => {
    const { authorizeUrl } = await dashboardApi.connectDesigno(address)
    window.location.assign(authorizeUrl)
  }

  const disconnect = async (): Promise<boolean> => {
    const { isRevoked } = await dashboardApi.disconnectDesigno()
    setDisconnectCount((count) => count + 1)
    return isRevoked
  }

  return { overview, errorMessage, connect, disconnect }
}
