// Uploads generated product images to the private S3 image origin using the
// stable trees/<productId>/primary.jpg keys consumed by the catalog.
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const imageRoot = path.resolve(scriptDirectory, '../public/images/trees')
const bucket = process.env.PRODUCT_IMAGE_BUCKET

if (!bucket) throw new Error('Set PRODUCT_IMAGE_BUCKET to the deployed private image bucket name before uploading.')

const client = new S3Client({})
const productIds = await fs.readdir(imageRoot, { withFileTypes: true })
for (const entry of productIds.filter((candidate) => candidate.isDirectory())) {
  const imagePath = path.join(imageRoot, entry.name, 'primary.jpg')
  const body = await fs.readFile(imagePath)
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: `trees/${entry.name}/primary.jpg`,
      Body: body,
      ContentType: 'image/jpeg',
      CacheControl: 'public,max-age=31536000,immutable',
    }),
  )
}

console.log(`Uploaded ${productIds.length} product images to ${bucket}.`)
