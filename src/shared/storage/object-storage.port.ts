/**
 * Object storage port (§6.2, ADR-0016). Outbound port for S3-compatible
 * object storage (SeaweedFS in dev). Genuinely shared — clinic documents
 * (M2), commerce downloads (M3b), intake uploads (M4), and M13 owner-local
 * images — so it lives in `shared/` rather than any single context.
 *
 * The port is S3-primitive only: it knows nothing about images, owners, or
 * processing. M13 adds head/get/put/delete on top of the existing presign and
 * existence primitives.
 */
export interface PresignedUploadUrl {
  url: string;
  key: string;
  expiresIn: number;
}

export interface PresignedDownloadUrl {
  url: string;
  expiresIn: number;
}

export interface StoredObjectHead {
  sizeBytes: number;
  contentType: string;
}

export abstract class ObjectStoragePort {
  /** Short-lived signed URL for a client to PUT an object directly. */
  abstract presignUpload(
    key: string,
    contentType: string,
  ): Promise<PresignedUploadUrl>;

  /**
   * Signed URL for a client (or browser) to GET an object. Defaults to 300s;
   * callers may request a longer TTL (capped at S3's 7-day maximum).
   */
  abstract presignDownload(
    key: string,
    ttlSeconds?: number,
  ): Promise<PresignedDownloadUrl>;

  /** Object metadata (HEAD); throws not-found when the key is missing. */
  abstract headObject(key: string): Promise<StoredObjectHead>;

  /** Full object bytes. Intended for server-side validation/processing. */
  abstract getObject(key: string): Promise<Buffer>;

  /** Server-side write (e.g. generated renditions). */
  abstract putObject(
    key: string,
    body: Buffer,
    contentType: string,
  ): Promise<void>;

  /** Delete an object; not-found is a no-op. */
  abstract deleteObject(key: string): Promise<void>;

  /**
   * True when the object exists (HEAD). Staff upload finalisation uses it to
   * verify the owner's PUT actually landed — the API never sees the browser
   * complete the upload (ADR-0016).
   */
  abstract exists(key: string): Promise<boolean>;

  /**
   * Readiness probe. Unconfigured storage is reported as up+configured:false
   * so the API can boot without object storage while making the gap visible.
   */
  abstract health(): Promise<StorageHealth>;
}

export interface StorageHealth {
  status: 'up' | 'down';
  configured: boolean;
  message?: string;
}
