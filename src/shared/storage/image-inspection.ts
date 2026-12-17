import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import type { MalwareScannerPort } from './malware-scanner.port';
import type { ObjectStoragePort } from './object-storage.port';

/**
 * Shared image helpers (M13). Plain functions — no provider, no DI, no state.
 * Owners call these with `ObjectStoragePort` and persist the returned metadata
 * in their own tables. They know nothing about products, articles, or users.
 */

export interface StoredMedia {
  key: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  checksum: string;
  altText?: string | null;
  caption?: string | null;
  decorative?: boolean;
}

export interface InspectImageOptions {
  key: string;
  maxBytes: number;
  maxPixels: number;
  allowedMimeTypes: readonly string[];
}

export interface RenditionSpec {
  kind: 'webp' | 'thumbnail';
  key: string;
  width: number;
  quality?: number;
}

export interface RenditionPlanOptions {
  renditionsEnabled: boolean;
  webpWidths: readonly number[];
  webpQuality: number;
  thumbnailWidth: number;
}

/** Build the standard WebP/thumbnail plans under an object's prefix. */
export function planRenditions(
  options: RenditionPlanOptions,
  prefix: string,
): RenditionSpec[] {
  if (!options.renditionsEnabled) return [];
  const base = prefix.replace(/\/+$/, '');
  const specs: RenditionSpec[] = options.webpWidths.map((width) => ({
    kind: 'webp',
    key: `${base}/w${width}.webp`,
    width,
    quality: options.webpQuality,
  }));
  specs.push({
    kind: 'thumbnail',
    key: `${base}/thumb.webp`,
    width: options.thumbnailWidth,
    quality: options.webpQuality,
  });
  return specs;
}

export interface GeneratedRendition {
  kind: 'webp' | 'thumbnail';
  key: string;
  body: Buffer;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
}

/** Server-generated key; clients never supply storage keys. */
export function generateMediaKey(prefix: string): string {
  return `${prefix.replace(/\/+$/, '')}/${randomUUID()}/original`;
}

/**
 * Validate the real image type from magic bytes, read dimensions with sharp,
 * enforce byte/pixel limits, and return the shared media shape.
 */
export async function inspectImage(
  buffer: Buffer,
  options: InspectImageOptions,
): Promise<StoredMedia> {
  if (buffer.byteLength === 0) {
    throw new Error('Image is empty.');
  }
  if (buffer.byteLength > options.maxBytes) {
    throw new Error('Image exceeds the maximum size.');
  }

  const sniffed = sniffMime(buffer);
  if (!sniffed || !options.allowedMimeTypes.includes(sniffed)) {
    throw new Error('Unsupported image type.');
  }

  let metadata: sharp.Metadata;
  try {
    metadata = await sharp(buffer, {
      limitInputPixels: options.maxPixels,
    }).metadata();
  } catch {
    throw new Error('Image could not be decoded.');
  }
  if (!metadata.width || !metadata.height) {
    throw new Error('Image has no readable dimensions.');
  }
  if (metadata.width * metadata.height > options.maxPixels) {
    throw new Error('Image exceeds the maximum pixel count.');
  }
  if (metadata.format === 'svg') {
    throw new Error('SVG images are not allowed.');
  }

  return {
    key: options.key,
    mimeType: sniffed,
    sizeBytes: buffer.byteLength,
    width: metadata.width,
    height: metadata.height,
    checksum: createHash('sha256').update(buffer).digest('hex'),
  };
}

/**
 * Best-effort renditions. The caller writes each body with `putObject` and
 * stores the returned metadata; failures should be logged, not block upload.
 */
export async function generateRenditions(
  buffer: Buffer,
  specs: readonly RenditionSpec[],
): Promise<GeneratedRendition[]> {
  const results: GeneratedRendition[] = [];
  for (const spec of specs) {
    const pipeline = sharp(buffer, { limitInputPixels: 40_000_000 }).resize({
      width: spec.width,
      withoutEnlargement: true,
    });
    const body = await pipeline
      .webp({ quality: spec.quality ?? 80 })
      .toBuffer();
    const metadata = await sharp(body).metadata();
    results.push({
      kind: spec.kind,
      key: spec.key,
      body,
      mimeType: 'image/webp',
      sizeBytes: body.byteLength,
      width: metadata.width ?? spec.width,
      height: metadata.height ?? 0,
    });
  }
  return results;
}

/**
 * The shared confirm path: HEAD, size gate, GET, inspect. On any validation
 * failure the object is deleted and the error rethrown. Owners then persist
 * the returned metadata and mark their row ready.
 */
export async function confirmStoredMedia(
  storage: ObjectStoragePort,
  key: string,
  options: Omit<InspectImageOptions, 'key'>,
  scanner?: MalwareScannerPort,
): Promise<StoredMedia> {
  const head = await storage.headObject(key);
  if (head.sizeBytes > options.maxBytes) {
    await storage.deleteObject(key).catch(() => undefined);
    throw new Error('Image exceeds the maximum size.');
  }
  const buffer = await storage.getObject(key);
  try {
    if (scanner) {
      await scanner.scan({ key, buffer, mimeType: head.contentType });
    }
    return await inspectImage(buffer, { ...options, key });
  } catch (error) {
    await storage.deleteObject(key).catch(() => undefined);
    throw error;
  }
}

/** Delete an original and all rendition keys; not-found is ignored. */
export async function deleteStoredMedia(
  storage: ObjectStoragePort,
  keys: Array<string | null | undefined>,
): Promise<void> {
  for (const key of new Set(keys.filter((value): value is string => !!value))) {
    await storage.deleteObject(key).catch(() => undefined);
  }
}

function sniffMime(buffer: Buffer): string | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}
