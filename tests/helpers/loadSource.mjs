import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

export async function loadSource(paths) {
  const server = await createServer({
    configFile: false,
    root: fileURLToPath(new URL('../../src/', import.meta.url)),
    appType: 'custom',
    server: { middlewareMode: true, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true },
  })

  try {
    const modules = await Promise.all(paths.map((path) => server.ssrLoadModule(path)))
    return { modules, close: () => server.close() }
  } catch (error) {
    await server.close()
    throw error
  }
}
