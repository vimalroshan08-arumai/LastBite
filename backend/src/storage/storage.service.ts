import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

export type ImageScope = 'listings' | 'shops' | 'profiles';

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: SupabaseClient;
  private readonly bucket: string;
  private readonly publicEndpoint: string;
  private readonly maxBytes: number;

  constructor(config: ConfigService) {
    const url = config.getOrThrow<string>('SUPABASE_URL');
    const secret = config.get<string>('SUPABASE_SECRET_KEY')
      || config.get<string>('SUPABASE_SERVICE_ROLE_KEY');
    if (!secret) {
      throw new Error('SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY must be configured.');
    }
    this.bucket = config.getOrThrow<string>('SUPABASE_STORAGE_BUCKET');
    this.publicEndpoint = config.getOrThrow<string>('STORAGE_PUBLIC_URL').replace(/\/$/, '');
    this.maxBytes = Number(config.get<string>('MAX_UPLOAD_BYTES') || 5_242_880);
    this.client = createClient(url, secret, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }

  async ready() {
    const { data, error } = await this.client.storage.getBucket(this.bucket);
    if (error) {
      const code = this.logStorageError('readiness check', error);
      if (Number(error.statusCode) === 404) return false;
      throw new ServiceUnavailableException(
        `Supabase Storage unavailable (code=${code}).`,
        { cause: error },
      );
    }
    return Boolean(data);
  }

  async createUploadUrl(
    scope: ImageScope,
    ownerId: string,
    contentType: string,
    sizeBytes: number,
  ) {
    if (!IMAGE_TYPES.has(contentType)) {
      throw new BadRequestException('Only JPEG, PNG, WebP, or AVIF images are accepted.');
    }
    if (!Number.isInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > this.maxBytes) {
      throw new BadRequestException(`Image size must be between 1 byte and ${this.maxBytes} bytes.`);
    }

    const key = `${scope}/${ownerId}/${randomUUID()}.${IMAGE_EXTENSIONS[contentType]}`;
    const { data, error } = await this.client.storage.from(this.bucket).createSignedUploadUrl(key);
    if (error) {
      this.logStorageError('signed upload URL creation', error);
      throw new ServiceUnavailableException('A Supabase Storage upload URL could not be created.', { cause: error });
    }
    return {
      key,
      uploadUrl: data.signedUrl,
      publicUrl: this.publicUrl(key),
      expiresInSeconds: 7_200,
    };
  }

  publicUrl(key: string) {
    const path = key.split('/').map(encodeURIComponent).join('/');
    return `${this.publicEndpoint}/${path}`;
  }

  async validateUploadedObject(
    scope: ImageScope,
    ownerId: string,
    key: string,
    contentType: string,
    sizeBytes: number,
  ) {
    const prefix = `${scope}/${ownerId}/`;
    if (!key.startsWith(prefix) || key.slice(prefix.length).includes('/')) {
      throw new BadRequestException('Uploaded image does not belong to this account.');
    }
    const { data, error } = await this.client.storage.from(this.bucket).info(key);
    if (error) {
      this.logStorageError('uploaded object verification', error);
      if (Number(error.statusCode) === 404) {
        throw new BadRequestException('Uploaded image was not found.');
      }
      throw new ServiceUnavailableException('The uploaded image could not be verified.', { cause: error });
    }
    if (data.size !== sizeBytes || data.contentType !== contentType) {
      throw new BadRequestException('Uploaded image metadata does not match the authorized upload.');
    }
    if (!IMAGE_TYPES.has(data.contentType) || data.size > this.maxBytes) {
      throw new BadRequestException('Uploaded image type or size is not allowed.');
    }
  }

  async deleteObject(key: string) {
    const { error } = await this.client.storage.from(this.bucket).remove([key]);
    if (error) {
      this.logStorageError('object deletion', error);
      throw new ServiceUnavailableException('The image could not be deleted from Supabase Storage.', { cause: error });
    }
  }

  async listExpiredImageKeys(olderThan: Date) {
    const keys: string[] = [];
    await this.listExpiredInFolder('listings', olderThan, keys);
    return keys;
  }

  private async listExpiredInFolder(folder: string, olderThan: Date, keys: string[]) {
    const pageSize = 1_000;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await this.client.storage.from(this.bucket).list(folder, {
        limit: pageSize,
        offset,
        sortBy: { column: 'name', order: 'asc' },
      });
      if (error) {
        this.logStorageError('object listing', error);
        throw new ServiceUnavailableException('Supabase Storage objects could not be listed.', { cause: error });
      }
      for (const entry of data) {
        const key = `${folder}/${entry.name}`;
        if (!entry.id) {
          await this.listExpiredInFolder(key, olderThan, keys);
          continue;
        }
        const createdAt = entry.created_at || entry.updated_at;
        if (createdAt && new Date(createdAt) < olderThan) keys.push(key);
      }
      if (data.length < pageSize) return;
    }
  }

  private logStorageError(operation: string, error: unknown) {
    let code = 'unknown';
    if (typeof error === 'object' && error !== null) {
      const storageError = error as { code?: unknown; statusCode?: unknown; message?: unknown };
      if (typeof storageError.code === 'string') code = storageError.code;
      else if (typeof storageError.statusCode === 'string' || typeof storageError.statusCode === 'number') {
        code = String(storageError.statusCode);
      }
      if (storageError.message === 'Invalid Compact JWS') code = 'InvalidApiKeyFormat';
    }
    code = code.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'unknown';
    this.logger.warn(`Supabase Storage ${operation} failed (code=${code}).`);
    return code;
  }
}
