import { Inject, Injectable } from '@nestjs/common';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  APP_CONFIG,
  type AppConfig,
  type S3Config,
} from '../../config/config.types';
import {
  ObjectStoragePort,
  PresignedDownloadUrl,
  PresignedUploadUrl,
  StorageHealth,
  StoredObjectHead,
} from './object-storage.port';

const MAX_PRESIGN_DOWNLOAD_SECONDS = 7 * 24 * 60 * 60;

/**
 * SeaweedFS S3 adapter (ADR-0016). Speaks the S3 API to the configured
 * endpoint (dev compose: http://localhost:8333) with path-style addressing,
 * which SeaweedFS requires. Storage stays optional: the client is built
 * lazily on first use, and presigning fails closed with a clear error when
 * S3_* is not configured — boot never depends on it.
 */
@Injectable()
export class SeaweedFsS3Adapter implements ObjectStoragePort {
  private readonly s3?: S3Config;
  private client?: S3Client;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.s3 = config.s3;
  }

  /** Lazily constructed client; throws only when storage is used unconfigured. */
  private requireClient(): S3Client {
    if (!this.s3) {
      throw new Error(
        'Object storage is not configured: set S3_ENDPOINT, S3_ACCESS_KEY, S3_SECRET_KEY.',
      );
    }
    this.client ??= new S3Client({
      endpoint: this.s3.endpoint,
      region: 'us-east-1',
      forcePathStyle: true,
      credentials: {
        accessKeyId: this.s3.accessKey,
        secretAccessKey: this.s3.secretKey,
      },
    });
    return this.client;
  }

  private get bucket(): string {
    if (!this.s3) {
      throw new Error(
        'Object storage is not configured: set S3_ENDPOINT, S3_ACCESS_KEY, S3_SECRET_KEY.',
      );
    }
    return this.s3.bucket;
  }

  async presignUpload(
    key: string,
    contentType: string,
  ): Promise<PresignedUploadUrl> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
    });
    const url = await getSignedUrl(this.requireClient(), command, {
      expiresIn: 900,
    });
    return { url, key, expiresIn: 900 };
  }

  async presignDownload(
    key: string,
    ttlSeconds = 300,
  ): Promise<PresignedDownloadUrl> {
    const expiresIn = Math.max(
      1,
      Math.min(Math.floor(ttlSeconds), MAX_PRESIGN_DOWNLOAD_SECONDS),
    );
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });
    const url = await getSignedUrl(this.requireClient(), command, {
      expiresIn,
    });
    return { url, expiresIn };
  }

  async headObject(key: string): Promise<StoredObjectHead> {
    const result = await this.requireClient()
      .send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }))
      .catch((error: unknown) => {
        const status = httpStatusOf(error);
        if (status === 404 || status === 403) {
          throw new Error(`Object not found: ${key}`);
        }
        throw error;
      });
    return {
      sizeBytes: result.ContentLength ?? 0,
      contentType: result.ContentType ?? 'application/octet-stream',
    };
  }

  async getObject(key: string): Promise<Buffer> {
    const result = await this.requireClient()
      .send(new GetObjectCommand({ Bucket: this.bucket, Key: key }))
      .catch((error: unknown) => {
        const status = httpStatusOf(error);
        if (status === 404 || status === 403) {
          throw new Error(`Object not found: ${key}`);
        }
        throw error;
      });
    const bytes = await result.Body?.transformToByteArray();
    return Buffer.from(bytes ?? new Uint8Array());
  }

  async putObject(
    key: string,
    body: Buffer,
    contentType: string,
  ): Promise<void> {
    await this.requireClient().send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async deleteObject(key: string): Promise<void> {
    await this.requireClient()
      .send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }))
      .catch((error: unknown) => {
        const status = httpStatusOf(error);
        if (status === 404 || status === 403) return;
        throw error;
      });
  }

  async health(): Promise<StorageHealth> {
    if (!this.s3) {
      return {
        status: 'up',
        configured: false,
        message: 'S3 storage is not configured.',
      };
    }
    try {
      await this.requireClient().send(
        new HeadBucketCommand({ Bucket: this.bucket }),
      );
      return { status: 'up', configured: true };
    } catch (error) {
      return {
        status: 'down',
        configured: true,
        message: error instanceof Error ? error.message : 'S3 probe failed.',
      };
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.requireClient().send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      return true;
    } catch (error) {
      const status = httpStatusOf(error);
      if (status === 404 || status === 403) {
        // SeaweedFS answers HEAD on a missing key with 404; some S3 builds
        // mask it as 403 for anonymous callers. Either way: not there.
        return false;
      }
      throw error;
    }
  }
}

/** Best-effort HTTP status of an SDK client error (NotFoundError name, $metadata). */
function httpStatusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const named = error as {
    name?: string;
    $metadata?: { httpStatusCode?: number };
  };
  if (named.name === 'NotFound' || named.name === 'NoSuchKey') return 404;
  return named.$metadata?.httpStatusCode;
}
