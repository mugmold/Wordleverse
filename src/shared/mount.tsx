import { StrictMode } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'

export function mountPage(page: ReactNode) {
  const root = document.getElementById('root')
  if (!root) {
    throw new Error('Wordleverse mount element is missing.')
  }

  createRoot(root).render(<StrictMode>{page}</StrictMode>)
}
