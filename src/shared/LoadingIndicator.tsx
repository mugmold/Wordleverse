import type { ReactNode } from 'react'

export function LoadingIndicator({ children }: { children: ReactNode }) {
  return (
    <span className="loading-indicator">
      <span className="loading-spinner" aria-hidden="true" />
      {children}
    </span>
  )
}
