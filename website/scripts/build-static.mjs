// Builds the static storefront in an isolated staging tree so local API routes
// are excluded before the result is uploaded to the frontend S3 origin.
import { spawnSync } from 'node:child_process'
import { cp, mkdtemp, rm, symlink } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const stagingRoot = await mkdtemp(path.join(os.tmpdir(), 'hollybrook-frontend-'))

try {
  await cp(projectRoot, stagingRoot, {
    recursive: true,
    filter(source) {
      const relative = path.relative(projectRoot, source)
      if (!relative) return true
      const firstSegment = relative.split(path.sep)[0]
      return !['node_modules', '.next', 'out'].includes(firstSegment)
    },
  })
  await symlink(path.join(projectRoot, 'node_modules'), path.join(stagingRoot, 'node_modules'), 'dir')
  await rm(path.join(stagingRoot, 'app', 'api'), { recursive: true, force: true })

  const nextBinary = path.join(stagingRoot, 'node_modules', '.bin', 'next')
  const result = spawnSync(nextBinary, ['build', '--webpack'], {
    cwd: stagingRoot,
    env: { ...process.env, NEXT_STATIC_EXPORT: 'true', NEXT_PUBLIC_STATIC_EXPORT: 'true' },
    stdio: 'inherit',
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`Static frontend build exited with status ${result.status ?? 'unknown'}.`)

  await rm(path.join(projectRoot, 'out'), { recursive: true, force: true })
  await cp(path.join(stagingRoot, 'out'), path.join(projectRoot, 'out'), { recursive: true })
} finally {
  await rm(stagingRoot, { recursive: true, force: true })
}
