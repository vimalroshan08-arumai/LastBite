import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ListingStatus, Prisma, ShopVerificationStatus } from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import type { AuthenticatedUser } from '../shared/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import {
  CreateListingDto,
  ListingQueryDto,
  ListingReportDto,
  ListingStatusDto,
} from './listing.dto';

const categoryDefaults = ['Bakery', 'Produce', 'Prepared meals', 'Dairy', 'Pantry', 'Sweets', 'Other'];
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
const SHOP_TIME_ZONE = 'Asia/Kolkata';

@Injectable()
export class ListingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly config: ConfigService,
  ) {}

  async list(query: ListingQueryDto) {
    const now = new Date();
    const where: Prisma.FoodListingWhereInput = {
      status: ListingStatus.ACTIVE,
      deletedAt: null,
      availableQuantity: { gt: 0 },
      expiresAt: query.expiresWithinHours !== undefined
        ? { gt: now, lte: new Date(now.getTime() + query.expiresWithinHours * 3_600_000) }
        : { gt: now },
      category: query.category && query.category !== 'All food'
        ? { name: { equals: query.category, mode: 'insensitive' } }
        : undefined,
      shop: {
        verificationStatus: ShopVerificationStatus.VERIFIED,
        deletedAt: null,
        ...(query.district && query.district !== 'All Tamil Nadu'
          ? { district: { equals: query.district, mode: 'insensitive' } }
          : {}),
      },
      ...(query.minPrice !== undefined || query.maxPrice !== undefined
        ? {
            discountedPrice: {
              ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}),
              ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {}),
            },
          }
        : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q.trim(), mode: 'insensitive' } },
              { description: { contains: query.q.trim(), mode: 'insensitive' } },
              { category: { name: { contains: query.q.trim(), mode: 'insensitive' } } },
              { shop: { name: { contains: query.q.trim(), mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.FoodListingOrderByWithRelationInput = query.sort === 'price'
      ? { discountedPrice: 'asc' }
      : query.sort === 'newest'
        ? { createdAt: 'desc' }
        : query.sort === 'expiry'
          ? { expiresAt: 'asc' }
          : { createdAt: 'desc' };
    const hasCoordinates = query.latitude !== undefined && query.longitude !== undefined;
    const useDistanceSort = query.sort === 'distance' && hasCoordinates;
    const useDistanceFilter = query.distanceKm !== undefined && hasCoordinates;
    const loadDistanceCandidates = useDistanceSort || useDistanceFilter;
    const take = loadDistanceCandidates ? 1000 : query.limit;
    const skip = loadDistanceCandidates ? 0 : (query.page - 1) * query.limit;
    const [records, total] = await this.prisma.$transaction([
      this.prisma.foodListing.findMany({
        where,
        include: this.listingInclude(),
        orderBy,
        skip,
        take,
      }),
      this.prisma.foodListing.count({ where }),
    ]);
    let items = records.map((record) => this.serialize(record, query.latitude, query.longitude));
    if (useDistanceFilter) {
      items = items.filter((item) => item.distance !== null && item.distance <= query.distanceKm!);
    }
    if (useDistanceSort) {
      items.sort((a, b) => (a.distance ?? Number.MAX_VALUE) - (b.distance ?? Number.MAX_VALUE));
    }
    const distanceTotal = items.length;
    if (loadDistanceCandidates) items = items.slice((query.page - 1) * query.limit, query.page * query.limit);
    return {
      items: items.filter((item) => item.quantity > 0),
      pagination: {
        page: query.page,
        limit: query.limit,
        total: useDistanceFilter ? distanceTotal : total,
        totalPages: Math.ceil((useDistanceFilter ? distanceTotal : total) / query.limit),
      },
    };
  }

  async findOne(id: string, latitude?: number, longitude?: number) {
    const record = await this.prisma.foodListing.findFirst({
      where: {
        id,
        deletedAt: null,
        status: ListingStatus.ACTIVE,
        expiresAt: { gt: new Date() },
        shop: { verificationStatus: ShopVerificationStatus.VERIFIED, deletedAt: null },
      },
      include: this.listingInclude(),
    });
    if (!record) throw new NotFoundException('Listing was not found.');
    if (record.availableQuantity <= record.reservedQuantity) {
      throw new NotFoundException('Listing was not found.');
    }
    return this.serialize(record, latitude, longitude);
  }

  async mine(user: AuthenticatedUser, status?: ListingStatus) {
    const shop = await this.getOwnedShop(user.id);
    const records = await this.prisma.foodListing.findMany({
      where: { shopId: shop.id, deletedAt: null, ...(status ? { status } : {}) },
      include: this.listingInclude(),
      orderBy: { createdAt: 'desc' },
    });
    return records.map((record) => this.serialize(record));
  }

  async categories() {
    const stored = await this.prisma.listingCategory.findMany({ orderBy: { name: 'asc' } });
    return stored.length ? stored.map(({ id, name }) => ({ id, name })) : categoryDefaults.map((name) => ({ id: null, name }));
  }

  async create(user: AuthenticatedUser, dto: CreateListingDto) {
    const shop = await this.getOwnedShop(user.id);
    const status = dto.status ?? ListingStatus.ACTIVE;
    if (status === ListingStatus.ACTIVE && shop.verificationStatus !== ShopVerificationStatus.VERIFIED) {
      throw new ForbiddenException('Your shop must be verified before publishing listings.');
    }
    const values = this.validateInput(dto, status);
    await this.validateImages(user.id, shop.id, dto.images);
    const { category: categoryName, ...listingValues } = values;
    const category = await this.prisma.listingCategory.upsert({
      where: { name: categoryName },
      create: { name: categoryName },
      update: {},
    });
    const record = await this.prisma.$transaction(async (tx) => {
      const listing = await tx.foodListing.create({
        data: {
          ...listingValues,
          shopId: shop.id,
          categoryId: category.id,
          status,
          images: dto.images?.length
            ? {
                create: dto.images.map((image, sortOrder) => ({
                  storageKey: image.key,
                  publicUrl: this.storage.publicUrl(image.key),
                  contentType: image.contentType,
                  sizeBytes: image.sizeBytes,
                  sortOrder,
                })),
              }
            : undefined,
        },
      });
      if (status === ListingStatus.ACTIVE) {
        await tx.pickupSlot.create({
          data: {
            shopId: shop.id,
            listingId: listing.id,
            startsAt: values.pickupStartAt,
            endsAt: values.pickupEndAt,
            capacity: values.availableQuantity,
          },
        });
      }
      return listing;
    });
    return this.findOneForShop(user.id, record.id);
  }

  async update(user: AuthenticatedUser, id: string, dto: CreateListingDto) {
    const existing = await this.findOwnedListing(user.id, id);
    const status = dto.status ?? existing.status;
    const shop = await this.getOwnedShop(user.id);
    if (status === ListingStatus.ACTIVE && shop.verificationStatus !== ShopVerificationStatus.VERIFIED) {
      throw new ForbiddenException('Your shop must be verified before publishing listings.');
    }
    const values = this.validateInput(dto, status, existing);
    await this.validateImages(user.id, shop.id, dto.images);
    const { category: categoryName, ...listingValues } = values;
    const pickupScheduleChanged = values.pickupDate.getTime() !== existing.pickupDate.getTime()
      || values.pickupStartAt.getTime() !== existing.pickupStartAt.getTime()
      || values.pickupEndAt.getTime() !== existing.pickupEndAt.getTime();
    const category = await this.prisma.listingCategory.upsert({
      where: { name: categoryName },
      create: { name: categoryName },
      update: {},
    });
    await this.prisma.$transaction(async (tx) => {
      await tx.foodListing.update({
        where: { id },
        data: {
          ...listingValues,
          categoryId: category.id,
          status,
          ...(dto.images
            ? {
                images: {
                  deleteMany: {},
                  create: dto.images.map((image, sortOrder) => ({
                    storageKey: image.key,
                    publicUrl: this.storage.publicUrl(image.key),
                    contentType: image.contentType,
                    sizeBytes: image.sizeBytes,
                    sortOrder,
                  })),
                },
              }
            : {}),
        },
      });
      if (pickupScheduleChanged) {
        await tx.pickupSlot.updateMany({
          where: { shopId: shop.id, listingId: id, active: true },
          data: { active: false },
        });
        if (status === ListingStatus.ACTIVE) {
          await tx.pickupSlot.create({
            data: {
              shopId: shop.id,
              listingId: id,
              startsAt: values.pickupStartAt,
              endsAt: values.pickupEndAt,
              capacity: values.availableQuantity,
            },
          });
        }
      } else if (status === ListingStatus.ACTIVE) {
        const futureSlots = await tx.pickupSlot.findMany({
          where: {
            shopId: shop.id,
            listingId: id,
            active: true,
            startsAt: { gt: new Date() },
          },
          select: { startsAt: true, endsAt: true },
        });
        const hasValidFutureSlot = futureSlots.some((slot) => (
          slot.endsAt > slot.startsAt
          && slot.endsAt <= values.expiresAt
        ));
        if (!hasValidFutureSlot) {
          await tx.pickupSlot.create({
            data: {
              shopId: shop.id,
              listingId: id,
              startsAt: values.pickupStartAt,
              endsAt: values.pickupEndAt,
              capacity: values.availableQuantity,
            },
          });
        }
      }
    });
    for (const image of existing.images) {
      if (dto.images && !dto.images.some((next) => next.key === image.storageKey)) {
        await this.storage.deleteObject(image.storageKey);
      }
    }
    return this.findOneForShop(user.id, id);
  }

  async setStatus(user: AuthenticatedUser, id: string, dto: ListingStatusDto) {
    const listing = await this.findOwnedListing(user.id, id);
    const shop = await this.getOwnedShop(user.id);
    if (dto.status === ListingStatus.ACTIVE && shop.verificationStatus !== ShopVerificationStatus.VERIFIED) {
      throw new ForbiddenException('Your shop must be verified before publishing listings.');
    }
    if (
      dto.status !== ListingStatus.DRAFT
      && dto.status !== ListingStatus.ACTIVE
      && dto.status !== ListingStatus.PAUSED
      && dto.status !== ListingStatus.SOLD_OUT
    ) {
      throw new BadRequestException('This listing status cannot be set manually.');
    }
    if (
      dto.status === ListingStatus.ACTIVE
      && (listing.expiresAt <= new Date() || listing.availableQuantity <= listing.reservedQuantity)
    ) {
      throw new BadRequestException('An expired or unavailable listing cannot be published.');
    }
    if (dto.status === ListingStatus.ACTIVE) {
      this.validatePickupWindow(
        listing.pickupDate,
        listing.pickupStartAt,
        listing.pickupEndAt,
        listing.expiresAt,
        new Date(),
        true,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.foodListing.update({
        where: { id },
        data: { status: dto.status },
      });
      if (dto.status === ListingStatus.ACTIVE) {
        const futureSlots = await tx.pickupSlot.findMany({
          where: { shopId: shop.id, listingId: id, active: true, startsAt: { gt: new Date() } },
          select: { startsAt: true, endsAt: true },
        });
        const hasValidFutureSlot = futureSlots.some((slot) => (
          slot.endsAt > slot.startsAt
          && slot.endsAt <= listing.expiresAt
        ));
        if (!hasValidFutureSlot) {
          await tx.pickupSlot.create({
            data: {
              shopId: shop.id,
              listingId: id,
              startsAt: listing.pickupStartAt,
              endsAt: listing.pickupEndAt,
              capacity: listing.availableQuantity,
            },
          });
        }
      }
    });
    return this.findOneForShop(user.id, id);
  }

  async archive(user: AuthenticatedUser, id: string) {
    await this.findOwnedListing(user.id, id);
    await this.prisma.foodListing.update({
      where: { id },
      data: { status: ListingStatus.ARCHIVED, deletedAt: new Date() },
    });
    return { id, status: 'ARCHIVED' };
  }

  async createUploadUrl(user: AuthenticatedUser, contentType: string, sizeBytes: number) {
    const shop = await this.getOwnedShop(user.id);
    return this.storage.createUploadUrl('listings', shop.id, contentType, sizeBytes);
  }

  async report(user: AuthenticatedUser, id: string, dto: ListingReportDto) {
    const listing = await this.prisma.foodListing.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!listing) throw new NotFoundException('Listing was not found.');
    return this.prisma.report.create({
      data: {
        reporterId: user.id,
        listingId: listing.id,
        reason: dto.reason.trim(),
        description: dto.description?.trim() || '',
      },
      select: { id: true, status: true, createdAt: true },
    });
  }

  async favoriteIds(userId: string) {
    const records = await this.prisma.favorite.findMany({
      where: { userId },
      select: { listingId: true },
      orderBy: { createdAt: 'desc' },
    });
    return records.map(({ listingId }) => listingId);
  }

  async addFavorite(userId: string, listingId: string) {
    const listing = await this.prisma.foodListing.findFirst({
      where: {
        id: listingId,
        status: ListingStatus.ACTIVE,
        deletedAt: null,
        expiresAt: { gt: new Date() },
        shop: { verificationStatus: ShopVerificationStatus.VERIFIED, deletedAt: null },
      },
      select: { id: true, availableQuantity: true, reservedQuantity: true },
    });
    if (!listing || listing.availableQuantity <= listing.reservedQuantity) {
      throw new NotFoundException('Active listing was not found.');
    }
    await this.prisma.favorite.upsert({
      where: { userId_listingId: { userId, listingId } },
      create: { userId, listingId },
      update: {},
    });
    return { listingId, saved: true };
  }

  async removeFavorite(userId: string, listingId: string) {
    await this.prisma.favorite.deleteMany({ where: { userId, listingId } });
    return { listingId, saved: false };
  }

  async expireDueListings() {
    const result = await this.prisma.foodListing.updateMany({
      where: {
        status: ListingStatus.ACTIVE,
        expiresAt: { lte: new Date() },
      },
      data: { status: ListingStatus.EXPIRED },
    });
    return result.count;
  }

  private listingInclude() {
    return {
      category: true,
      shop: { include: { profile: true } },
      images: { orderBy: { sortOrder: 'asc' as const } },
      pickupSlots: {
        where: { active: true, startsAt: { gt: new Date() } },
        orderBy: { startsAt: 'asc' as const },
      },
    };
  }

  private serialize(
    record: Prisma.FoodListingGetPayload<{ include: ReturnType<ListingsService['listingInclude']> }>,
    latitude?: number,
    longitude?: number,
  ) {
    const shop = record.shop;
    const quantity = Math.max(0, record.availableQuantity - record.reservedQuantity);
    const distance = latitude !== undefined && longitude !== undefined && shop.latitude !== null && shop.longitude !== null
      ? haversine(latitude, longitude, shop.latitude, shop.longitude)
      : null;
    const firstImage = record.images[0];
    return {
      id: record.id,
      name: record.name,
      category: record.category.name,
      shopId: shop.id,
      shopName: shop.name,
      shopArea: shop.address.split(',')[0].trim(),
      district: shop.district || shop.city,
      distance,
      originalPrice: Number(record.originalPrice),
      price: Number(record.discountedPrice),
      quantity,
      expiryHours: Math.max(0, Math.ceil((record.expiresAt.getTime() - Date.now()) / 3_600_000)),
      expiresAt: record.expiresAt,
      pickupDate: record.pickupDate,
      pickupStartAt: record.pickupStartAt,
      pickupEndAt: record.pickupEndAt,
      pickupWindow: `${formatDate(record.pickupStartAt)}, ${formatTime(record.pickupStartAt)}–${formatTime(record.pickupEndAt)}`,
      pickupSlots: record.pickupSlots
        .filter((slot) => (
          slot.shopId === shop.id
          && slot.endsAt > slot.startsAt
          && slot.endsAt <= record.expiresAt
        ))
        .map((slot) => ({
          id: slot.id,
          startsAt: slot.startsAt,
          endsAt: slot.endsAt,
          available: Math.max(0, slot.capacity - slot.reservedCount),
          label: `${formatDate(slot.startsAt)}, ${formatTime(slot.startsAt)}–${formatTime(slot.endsAt)}`,
        })),
      description: record.description,
      ingredients: record.ingredients,
      allergens: record.allergens,
      storageInstructions: record.storageInstructions,
      collectionInstructions: record.collectionInstructions || shop.profile?.pickupInstructions || '',
      estimatedWeightKg: Number(record.estimatedWeightKg),
      image: firstImage?.publicUrl ?? '',
      images: record.images.map((image) => ({
        id: image.id,
        url: image.publicUrl,
        contentType: image.contentType,
      })),
      status: statusLabel(record.status),
      statusCode: record.status,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  private validateInput(
    dto: CreateListingDto,
    status: ListingStatus,
    existing?: {
      name: string;
      description: string;
      originalPrice: Prisma.Decimal;
      discountedPrice: Prisma.Decimal;
      availableQuantity: number;
      reservedQuantity: number;
      expiresAt: Date;
      pickupDate: Date;
      pickupStartAt: Date;
      pickupEndAt: Date;
      ingredients: string;
      allergens: string;
      storageInstructions: string;
      collectionInstructions: string;
      estimatedWeightKg: Prisma.Decimal;
      category: { name: string };
    },
  ) {
    const now = new Date();
    if (
      status !== ListingStatus.DRAFT
      && !existing
      && (!dto.pickupDate || !dto.pickupStartAt || !dto.pickupEndAt)
    ) {
      throw new BadRequestException('Pickup date, start, and end are required to publish a listing.');
    }
    const expiresAt = toDate(dto.expiresAt ?? existing?.expiresAt, new Date(now.getTime() + 86_400_000));
    const pickupDate = toDate(dto.pickupDate ?? existing?.pickupDate, now);
    const pickupStartAt = toDate(dto.pickupStartAt ?? existing?.pickupStartAt, new Date(now.getTime() + 3_600_000));
    const pickupEndAt = toDate(dto.pickupEndAt ?? existing?.pickupEndAt, new Date(now.getTime() + 7_200_000));
    const originalPrice = Number(dto.originalPrice ?? existing?.originalPrice ?? 0);
    const discountedPrice = Number(dto.discountedPrice ?? existing?.discountedPrice ?? 0);
    const quantity = dto.quantity ?? existing?.availableQuantity ?? 1;
    const name = dto.name?.trim() || existing?.name || 'Untitled surplus draft';
    const category = dto.category?.trim() || existing?.category.name || 'Other';

    if (status !== ListingStatus.DRAFT) {
      if (!dto.name?.trim() && !existing?.name) throw new BadRequestException('Food name is required to publish.');
      if (!dto.description?.trim() && !existing?.description) throw new BadRequestException('Description is required to publish.');
      if (!category) throw new BadRequestException('Food category is required to publish.');
      if (!(originalPrice > 0 && discountedPrice > 0 && discountedPrice < originalPrice)) {
        throw new BadRequestException('Discounted price must be greater than zero and lower than the original price.');
      }
      if (!(quantity > 0)) throw new BadRequestException('Quantity must be greater than zero.');
      if (!(expiresAt > now)) throw new BadRequestException('Expiry must be in the future.');
    }
    if (
      status !== ListingStatus.DRAFT
      || existing
      || dto.pickupDate !== undefined
      || dto.pickupStartAt !== undefined
      || dto.pickupEndAt !== undefined
    ) {
      this.validatePickupWindow(pickupDate, pickupStartAt, pickupEndAt, expiresAt, now, Boolean(existing));
    }
    for (const image of dto.images ?? []) {
      if (!image.key.startsWith('listings/') || image.key.split('/').length !== 3) {
        throw new BadRequestException('Uploaded image key is invalid.');
      }
      if (!imageTypes.has(image.contentType)) throw new BadRequestException('Unsupported image type.');
      if (image.sizeBytes > Number(this.config.get('MAX_UPLOAD_BYTES') || 5_242_880)) {
        throw new BadRequestException('Image exceeds the maximum upload size.');
      }
    }

    return {
      name,
      description: dto.description?.trim() ?? existing?.description ?? '',
      originalPrice,
      discountedPrice,
      availableQuantity: quantity + (existing?.reservedQuantity ?? 0),
      expiresAt,
      pickupDate,
      pickupStartAt,
      pickupEndAt,
      ingredients: dto.ingredients?.trim() ?? existing?.ingredients ?? '',
      allergens: dto.allergens?.trim() ?? existing?.allergens ?? '',
      storageInstructions: dto.storageInstructions?.trim() ?? existing?.storageInstructions ?? '',
      collectionInstructions: dto.collectionInstructions?.trim() ?? existing?.collectionInstructions ?? '',
      estimatedWeightKg: dto.estimatedWeightKg ?? Number(existing?.estimatedWeightKg ?? 1),
      category,
    };
  }

  private async getOwnedShop(userId: string) {
    const shop = await this.prisma.shop.findUnique({ where: { userId } });
    if (!shop) throw new NotFoundException('Shop profile was not found.');
    return shop;
  }

  private validatePickupWindow(
    pickupDate: Date,
    pickupStartAt: Date,
    pickupEndAt: Date,
    expiresAt: Date,
    now: Date,
    existingListing = false,
  ) {
    if (![pickupDate, pickupStartAt, pickupEndAt, expiresAt].every((value) => Number.isFinite(value.getTime()))) {
      throw new BadRequestException('Enter a valid pickup date, pickup window, and expiry.');
    }
    if (!(pickupStartAt < pickupEndAt)) {
      throw new BadRequestException('Pickup end must be after the start.');
    }
    if (!(pickupStartAt > now)) {
      throw new BadRequestException(existingListing
        ? 'This listing’s pickup window has started or passed. Update the pickup date and times to a future window before saving or publishing.'
        : 'Pickup date and start time must be in the future.');
    }
    if (
      shopLocalDate(pickupDate) !== shopLocalDate(pickupStartAt)
      || shopLocalDate(pickupStartAt) !== shopLocalDate(pickupEndAt)
    ) {
      throw new BadRequestException('Pickup date must match the pickup window, which must stay within one local day.');
    }
    if (pickupEndAt > expiresAt) {
      throw new BadRequestException('The pickup window must end before the listing expires.');
    }
  }

  private async findOwnedListing(userId: string, id: string) {
    const shop = await this.getOwnedShop(userId);
    const listing = await this.prisma.foodListing.findFirst({
      where: { id, shopId: shop.id, deletedAt: null },
      include: { images: true, category: true },
    });
    if (!listing) throw new NotFoundException('Listing was not found.');
    return listing;
  }

  private async findOneForShop(userId: string, id: string) {
    const record = await this.prisma.foodListing.findFirst({
      where: { id, deletedAt: null, shop: { userId } },
      include: this.listingInclude(),
    });
    if (!record) throw new NotFoundException('Listing was not found.');
    return this.serialize(record);
  }

  private async validateImages(
    userId: string,
    shopId: string,
    images: CreateListingDto['images'],
  ) {
    for (const image of images ?? []) {
      await this.storage.validateUploadedObject('listings', shopId, image.key, image.contentType, image.sizeBytes);
    }
  }
}

function toDate(value: string | Date | undefined, fallback: Date) {
  if (value === undefined) return fallback;
  return value instanceof Date ? value : new Date(value);
}

function shopLocalDate(value: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SHOP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  const part = (type: string) => parts.find((item) => item.type === type)?.value || '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function haversine(lat1: number, lon1: number, lat2: number, lon2: number) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const dLat = radians(lat2 - lat1);
  const dLon = radians(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

function formatTime(date: Date) {
  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    hour: undefined,
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(date);
}

function statusLabel(status: ListingStatus) {
  return ({
    DRAFT: 'Draft',
    ACTIVE: 'Active',
    PAUSED: 'Paused',
    SOLD_OUT: 'Sold out',
    EXPIRED: 'Expired',
    ARCHIVED: 'Archived',
  })[status];
}
