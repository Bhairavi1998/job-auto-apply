'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import EmptyState from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'
import { relativeTime } from '@/lib/utils'
import type { HiringPost } from '@/lib/types'

export default function HiringPostsPage() {
  const [posts, setPosts] = useState<HiringPost[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/hiring-posts')
      .then((r) => r.json())
      .then((d) => { setPosts(Array.isArray(d) ? d : []); setLoading(false) })
  }, [])

  async function markReplied(id: number) {
    await fetch(`/api/hiring-posts/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message_sent: 'Yes' }),
    })
    setPosts((prev) => prev.map((p) => p.id === id ? { ...p, message_sent: 'Yes' } : p))
    toast.success('Marked as replied')
  }

  return (
    <div className="p-6">
      <h1 className="text-lg font-semibold text-text-primary mb-4">Hiring Posts</h1>
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
        </div>
      ) : posts.length === 0 ? (
        <EmptyState title="No hiring posts" description="Scrape hiring posts from the Jobs page" />
      ) : (
        <div className="space-y-3">
          {posts.map((post) => (
            <div key={post.id} className="bg-bg-card border border-border rounded-xl p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-semibold text-text-primary">{post.poster_name}</p>
                  <p className="text-xs text-text-secondary">{post.poster_headline}</p>
                </div>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                  post.message_sent === 'Yes'
                    ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                    : 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400'
                }`}>
                  {post.message_sent === 'Yes' ? 'Replied' : 'Pending'}
                </span>
              </div>
              <p className="text-sm text-text-secondary mt-2 line-clamp-2">{post.post_preview}</p>
              <div className="flex items-center gap-3 mt-3">
                <span className="text-xs text-text-muted">{relativeTime(post.date_found)}</span>
                <a href={post.post_url} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">
                  View Post
                </a>
                {post.message_sent !== 'Yes' && (
                  <button onClick={() => markReplied(post.id)} className="text-xs text-accent-green hover:underline">
                    Mark Replied
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
