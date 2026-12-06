// Publishes the static Next.js export to the private frontend S3 origin and
// preserves content types so CloudFront can serve browser-ready assets.
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const outputRoot = path.resolve(scriptDirectory, '../out')
const bucket = process.env.FRONTEND_BUCKET

if (!bucket) throw new Error('Set FRONTEND_BUCKET to the deployed storefront bucket name before uploading.')

const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

async function filesIn(directory, prefix = '') {
  const entries = await fs.readdir(directory, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const relative = path.posix.join(prefix, entry.name)
    const absolute = path.join(directory, entry.name)
    if (entry.isDirectory()) files.push(...(await filesIn(absolute, relative)))
    else if (entry.isFile()) files.push({ absolute, key: relative })
  }
  return files
}

const files = await filesIn(outputRoot)
const client = new S3Client({})
for (const file of files) {
  const extension = path.extname(file.key).toLowerCase()
  const isDocument = extension === '.html' || extension === '.txt'
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: file.key,
      Body: await fs.readFile(file.absolute),
      ContentType: contentTypes[extension] ?? 'application/octet-stream',
      CacheControl: isDocument ? 'no-cache' : 'public,max-age=31536000,immutable',
    }),
  )
}

console.log(`Uploaded ${files.length} frontend assets to ${bucket}.`)
