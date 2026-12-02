/**
 * Object storage port (§6.2, ADR-0016). Outbound port for S3-compatible
 * object storage (SeaweedFS in dev). Genuinely shared — clinic documents
 * (M2), commerce downloads (M3b), intake uploads (M4) — so it lives in
 * shared/ rather than any single context.
 *
 * The port is S3-shaped: the storage implementation stays swappable without
 * code changes (the exit path ADR-0009 wanted, proven necessary by ADR-0016).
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

export abstract class ObjectStoragePort {
  /** Short-lived signed URL for a client to PUT an object directly. */
  abstract presignUpload(
    key: string,
    contentType: string,
  ): Promise<PresignedUploadUrl>;

  /** Short-lived signed URL for a client (or browser) to GET an object. */
  abstract presignDownload(key: string): Promise<PresignedDownloadUrl>;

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
