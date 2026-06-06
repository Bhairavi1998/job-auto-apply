'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

export default function IpcNavigator() {
  const router = useRouter()

  useEffect(() => {
    const cleanup = window.electronAPI?.onNavigate((url) => {
      router.push(url)
    })
    return cleanup
  }, [router])

  return null
}
