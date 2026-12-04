import { BadRequestException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { StorageService } from './storage.service';

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

describe('StorageService', () => {
  const createSignedUploadUrl = jest.fn();
  const info = jest.fn();
  const remove = jest.fn();
  const getBucket = jest.fn();
  const list = jest.fn();
  const from = jest.fn(() => ({ createSignedUploadUrl, info, remove, list }));
  let service: StorageService;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(createClient).mockReturnValue({
      storage: { getBucket, from },
    } as unknown as ReturnType<typeof createClient>);
    const config = {
      getOrThrow: (key: string) => ({
        SUPABASE_URL: 'https://project.supabase.co',
        SUPABASE_STORAGE_BUCKET: 'lastbite-media',
        STORAGE_PUBLIC_URL: 'https://project.supabase.co/storage/v1/object/public/lastbite-media',
      })[key],
      get: (key: string) => ({
        SUPABASE_SECRET_KEY: 'test-secret',
        MAX_UPLOAD_BYTES: '5242880',
      })[key],
    } as ConfigService;
    service = new StorageService(config);
  });

  afterEach(() => jest.restoreAllMocks());

  it('creates an owner-scoped Supabase signed upload URL', async () => {
    createSignedUploadUrl.mockResolvedValue({
      data: { signedUrl: 'https://project.supabase.co/storage/v1/object/upload/sign/lastbite-media/file?token=test' },
      error: null,
    });

    const upload = await service.createUploadUrl('listings', 'shop-id', 'image/jpeg', 120);

    expect(upload.key).toMatch(/^listings\/shop-id\/[0-9a-f-]+\.jpg$/);
    expect(upload.uploadUrl).toContain('token=test');
    expect(upload.publicUrl).toBe(`https://project.supabase.co/storage/v1/object/public/lastbite-media/${upload.key}`);
    expect(createSignedUploadUrl).toHaveBeenCalledWith(upload.key);
  });

  it.each(['profiles', 'shops'] as const)('creates a signed upload URL for %s images', async (scope) => {
    createSignedUploadUrl.mockResolvedValue({
      data: { signedUrl: 'https://project.supabase.co/storage/v1/object/upload/sign/lastbite-media/file?token=test' },
      error: null,
    });

    const upload = await service.createUploadUrl(scope, 'owner-id', 'image/png', 120);

    expect(upload.key).toMatch(new RegExp(`^${scope}/owner-id/[0-9a-f-]+\\.png$`));
    expect(upload.publicUrl).toBe(`https://project.supabase.co/storage/v1/object/public/lastbite-media/${upload.key}`);
  });

  it('reports readiness when the configured bucket is accessible', async () => {
    getBucket.mockResolvedValue({ data: { id: 'lastbite-media' }, error: null });
    await expect(service.ready()).resolves.toBe(true);
    expect(getBucket).toHaveBeenCalledWith('lastbite-media');
  });

  it('reports the configured bucket as unavailable and logs only a sanitized error code', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    getBucket.mockResolvedValue({
      data: null,
      error: { code: 'AccessDenied', statusCode: '403', message: 'Invalid Compact JWS' },
    });

    await expect(service.ready()).rejects.toThrow('Supabase Storage unavailable (code=InvalidApiKeyFormat).');
    expect(getBucket).toHaveBeenCalledWith('lastbite-media');
    expect(warn).toHaveBeenCalledWith('Supabase Storage readiness check failed (code=InvalidApiKeyFormat).');
  });

  it('deletes only the requested object key from the configured bucket', async () => {
    remove.mockResolvedValue({ error: null });
    await service.deleteObject('profiles/user-id/image.png');
    expect(remove).toHaveBeenCalledWith(['profiles/user-id/image.png']);
  });

  it('rejects invalid file types and files above the configured limit', async () => {
    await expect(service.createUploadUrl('profiles', 'user-id', 'text/plain', 10))
      .rejects.toBeInstanceOf(BadRequestException);
    await expect(service.createUploadUrl('profiles', 'user-id', 'image/png', 5_242_881))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it('rejects image keys outside the authenticated owner path', async () => {
    await expect(service.validateUploadedObject('shops', 'shop-a', 'shops/shop-b/file.jpg', 'image/jpeg', 120))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(info).not.toHaveBeenCalled();
  });

  it('verifies metadata returned by Supabase before accepting an image', async () => {
    info.mockResolvedValue({ data: { size: 120, contentType: 'image/jpeg' }, error: null });
    await expect(service.validateUploadedObject('profiles', 'user-id', 'profiles/user-id/file.jpg', 'image/jpeg', 120))
      .resolves.toBeUndefined();
    info.mockResolvedValue({ data: { size: 121, contentType: 'image/jpeg' }, error: null });
    await expect(service.validateUploadedObject('profiles', 'user-id', 'profiles/user-id/file.jpg', 'image/jpeg', 120))
      .rejects.toBeInstanceOf(BadRequestException);
  });
});
