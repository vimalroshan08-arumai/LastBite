import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);

@Injectable()
export class StorageService {
  private readonly client: S3Client;
  private readonly uploadClient: S3Client;
  private readonly bucket: string;
  private readonly publicEndpoint: string;
  private readonly publicPathStyle: boolean;
  private readonly maxBytes: number;

  constructor(config: ConfigService) {
    this.bucket = config.getOrThrow<string>('STORAGE_BUCKET');
    this.publicEndpoint = (
      config.get<string>('STORAGE_PUBLIC_URL')
      || config.getOrThrow<string>('STORAGE_PUBLIC_ENDPOINT')
    ).replace(/\/$/, '');
    this.publicPathStyle = config.get<string>('STORAGE_PUBLIC_PATH_STYLE') === 'true';
    this.maxBytes = Number(config.get<string>('MAX_UPLOAD_BYTES') || 5_242_880);
    const accessKeyId = config.get<string>('STORAGE_ACCESS_KEY');
    const secretAccessKey = config.get<string>('STORAGE_SECRET_KEY');
    if (Boolean(accessKeyId) !== Boolean(secretAccessKey)) {
      throw new Error('STORAGE_ACCESS_KEY and STORAGE_SECRET_KEY must be configured together.');
    }
    const credentials = accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined;
    this.client = new S3Client({
      region: config.get<string>('STORAGE_REGION') || 'us-east-1',
      endpoint: config.get<string>('STORAGE_ENDPOINT') || undefined,
      forcePathStyle: config.get<string>('STORAGE_FORCE_PATH_STYLE') === 'true',
      credentials,
    });
    this.uploadClient = new S3Client({
      region: config.get<string>('STORAGE_REGION') || 'us-east-1',
      endpoint: config.get<string>('STORAGE_UPLOAD_ENDPOINT') || undefined,
      forcePathStyle: config.get<string>('STORAGE_FORCE_PATH_STYLE') === 'true',
      credentials,
    });
  }

  async ready() {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      return true;
    } catch (error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 404 || (error as { name?: string }).name === 'NotFound') return false;
      throw new ServiceUnavailableException('Object storage is unavailable.', { cause: error });
    }
  }

  async ensureBucket() {
    if (await this.ready()) return;
    await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
  }

  async createUploadUrl(userId: string, contentType: string, sizeBytes: number) {
    if (!IMAGE_TYPES.has(contentType)) {
      throw new BadRequestException('Only JPEG, PNG, WebP, or AVIF images are accepted.');
    }
    if (!Number.isInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > this.maxBytes) {
      throw new BadRequestException(`Image size must be between 1 byte and ${this.maxBytes} bytes.`);
    }
    const extension = contentType.split('/')[1].replace('jpeg', 'jpg');
    const key = `listing-images/${userId}/${randomUUID()}.${extension}`;
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: sizeBytes,
    });
    return {
      key,
      uploadUrl: await getSignedUrl(this.uploadClient, command, { expiresIn: 300 }),
      publicUrl: this.publicUrl(key),
      expiresInSeconds: 300,
    };
  }

  publicUrl(key: string) {
    const bucketPath = this.publicPathStyle ? `/${this.bucket}` : '';
    return `${this.publicEndpoint}${bucketPath}/${key}`;
  }

  async validateUploadedObject(userId: string, key: string, contentType: string, sizeBytes: number) {
    if (!key.startsWith(`listing-images/${userId}/`)) {
      throw new BadRequestException('Uploaded image does not belong to this account.');
    }
    const object = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
    if (object.ContentLength !== sizeBytes || object.ContentType !== contentType) {
      throw new BadRequestException('Uploaded image metadata does not match the authorized upload.');
    }
    if (!IMAGE_TYPES.has(object.ContentType || '') || sizeBytes > this.maxBytes) {
      throw new BadRequestException('Uploaded image type or size is not allowed.');
    }
  }

  async deleteObject(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async listExpiredImageKeys(olderThan: Date) {
    const keys: string[] = [];
    let continuationToken: string | undefined;
    do {
      const page = await this.client.send(new ListObjectsV2Command({
        Bucket: this.bucket,
        Prefix: 'listing-images/',
        ContinuationToken: continuationToken,
      }));
      keys.push(
        ...(page.Contents ?? [])
          .filter((object) => object.Key && object.LastModified && object.LastModified < olderThan)
          .map((object) => object.Key!),
      );
      continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (continuationToken);
    return keys;
  }

  async onModuleDestroy() {
    this.client.destroy();
    this.uploadClient.destroy();
  }
}
