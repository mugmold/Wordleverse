const downloadTimeout = 15_000

export async function fetchAsset<T>(
  url: string,
  read: (response: Response) => Promise<T>,
  cache: RequestCache = 'default',
): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), downloadTimeout)
  try {
    const response = await fetch(url, { cache, signal: controller.signal })
    if (!response.ok) {
      throw new Error(`Could not download ${url}.`)
    }
    return await read(response)
  } finally {
    clearTimeout(timer)
  }
}
