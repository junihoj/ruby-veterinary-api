import { ObjectStoragePort } from '../../../../shared/storage/object-storage.port';
import type { MediaImageDto } from './clinic-content.dto';

export interface ImageFields {
  key: string | null | undefined;
  widthPx: number | null | undefined;
  heightPx: number | null | undefined;
  altText: string | null | undefined;
  decorative: boolean | null | undefined;
  status: string | null | undefined;
  renditions: unknown;
}

interface RenditionFields {
  kind: string;
  key: string;
  mimeType?: string;
  sizeBytes?: number;
  width: number;
  height: number;
}

function readRenditions(value: unknown): RenditionFields[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry): entry is RenditionFields =>
      typeof entry === 'object' &&
      entry !== null &&
      typeof (entry as RenditionFields).kind === 'string' &&
      typeof (entry as RenditionFields).key === 'string',
  );
}

/**
 * Sign one owner image for a response. Signature failures degrade to `null` so
 * a storage hiccup never breaks public reads; non-ready images are not served.
 */
export async function presentImage(
  storage: ObjectStoragePort,
  fields: ImageFields | null | undefined,
): Promise<MediaImageDto | null> {
  if (!fields?.key || (fields.status && fields.status !== 'ready')) {
    return null;
  }
  try {
    const { url } = await storage.presignDownload(fields.key);
    const renditions = await Promise.all(
      readRenditions(fields.renditions).map(async (rendition) => {
        try {
          const signed = await storage.presignDownload(rendition.key);
          return {
            kind: rendition.kind,
            url: signed.url,
            widthPx: rendition.width,
            heightPx: rendition.height,
          };
        } catch {
          return null;
        }
      }),
    );
    return {
      url,
      widthPx: fields.widthPx ?? null,
      heightPx: fields.heightPx ?? null,
      altText: fields.altText ?? null,
      decorative: fields.decorative === true,
      renditions: renditions.filter(
        (entry): entry is NonNullable<typeof entry> => entry !== null,
      ),
    };
  } catch {
    return null;
  }
}
