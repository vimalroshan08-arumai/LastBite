import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ListingStatus, Prisma, ReservationStatus, ShopVerificationStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AdminAnalyticsQueryDto, ShopVerificationDto } from './admin.dto';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async analytics(query: AdminAnalyticsQueryDto) {
    const now = new Date();
    const from = query.from ? new Date(query.from) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 29));
    const through = query.to ? new Date(query.to) : now;
    if (Boolean(query.from) !== Boolean(query.to) || Number.isNaN(from.getTime()) || Number.isNaN(through.getTime()) || from > through) {
      throw new BadRequestException('Provide a valid start and end date.');
    }
    const start = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
    const end = new Date(Date.UTC(through.getUTCFullYear(), through.getUTCMonth(), through.getUTCDate() + 1));
    if (end.getTime() - start.getTime() > 366 * 24 * 60 * 60 * 1000) {
      throw new BadRequestException('The date range cannot exceed 366 days.');
    }
    const range = { gte: start, lt: end };
    const expiresBefore = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const listingSearch = query.listing?.trim();
    const shopSearch = query.shop?.trim();
    const reservationWhere: Prisma.ReservationWhereInput = {
      createdAt: range,
      ...(shopSearch ? { shop: { is: { name: { contains: shopSearch, mode: 'insensitive' } } } } : {}),
      ...(listingSearch ? { items: { some: { listingName: { contains: listingSearch, mode: 'insensitive' } } } } : {}),
    };

    const [
      shoppers,
      shopAccounts,
      activeListings,
      expiringListings,
      shopsAwaitingVerification,
      reservationsCreated,
      completedPickups,
      cancelledReservations,
      expiredReservations,
      impact,
      orderValue,
      favoritesAdded,
      listingStatuses,
      currentListingStatuses,
      listingsUpdated,
      recentReservations,
      recentAudit,
      reservationDays,
      pickupDays,
      orderValueDays,
      matchingShops,
    ] = await Promise.all([
      this.prisma.user.count({ where: { role: UserRole.SHOPPER, status: 'ACTIVE', deletedAt: null } }),
      this.prisma.user.count({ where: { role: UserRole.SHOP_OWNER, status: 'ACTIVE', deletedAt: null } }),
      this.prisma.foodListing.count({
        where: {
          status: ListingStatus.ACTIVE,
          deletedAt: null,
          expiresAt: { gt: now },
          shop: { verificationStatus: ShopVerificationStatus.VERIFIED, deletedAt: null },
        },
      }),
      this.prisma.foodListing.count({
        where: {
          status: ListingStatus.ACTIVE,
          deletedAt: null,
          expiresAt: { gt: now, lte: expiresBefore },
          shop: { verificationStatus: ShopVerificationStatus.VERIFIED, deletedAt: null },
        },
      }),
      this.prisma.shop.count({ where: { verificationStatus: ShopVerificationStatus.PENDING, deletedAt: null } }),
      this.prisma.reservation.count({ where: { createdAt: range } }),
      this.prisma.reservation.count({ where: { status: ReservationStatus.COLLECTED, collectedAt: range } }),
      this.prisma.reservation.count({ where: { status: ReservationStatus.CANCELLED, cancelledAt: range } }),
      this.prisma.reservation.count({ where: { status: ReservationStatus.EXPIRED, updatedAt: range } }),
      this.prisma.impactRecord.aggregate({
        where: { createdAt: range },
        _sum: { foodWeightKg: true, co2eAvoidedKg: true },
      }),
      this.prisma.reservation.aggregate({
        where: { status: ReservationStatus.COLLECTED, collectedAt: range },
        _sum: { totalPrice: true },
      }),
      this.prisma.favorite.count({ where: { createdAt: range, listing: { deletedAt: null } } }),
      this.prisma.foodListing.groupBy({
        by: ['status'],
        where: { createdAt: range, deletedAt: null },
        _count: { _all: true },
      }),
      this.prisma.foodListing.groupBy({
        by: ['status'],
        where: { deletedAt: null },
        _count: { _all: true },
      }),
      this.prisma.foodListing.count({ where: { updatedAt: range, deletedAt: null } }),
      this.prisma.reservation.findMany({
        where: { ...reservationWhere, ...(query.status ? { status: query.status } : {}) },
        select: {
          publicId: true,
          status: true,
          createdAt: true,
          collectedAt: true,
          totalPrice: true,
          shop: { select: { name: true } },
          items: { select: { listingName: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      this.prisma.auditLog.findMany({
        where: {
          createdAt: range,
          action: { in: ['auth.register_shop', 'reservation.created', 'reservation.cancelled', 'reservation.collected'] },
        },
        select: { action: true, targetType: true, targetId: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.dailyCounts('Reservation', 'createdAt', range),
      this.dailyCounts('Reservation', 'collectedAt', range, { status: ReservationStatus.COLLECTED }),
      this.dailySums('Reservation', 'collectedAt', 'totalPrice', range, { status: ReservationStatus.COLLECTED }),
      this.prisma.shop.findMany({
        where: {
          deletedAt: null,
          ...(shopSearch ? { name: { contains: shopSearch, mode: 'insensitive' } } : {}),
        },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    const shopIds = matchingShops.map(({ id }) => id);
    const listingFilter: Prisma.ReservationWhereInput = listingSearch
      ? { items: { some: { listingName: { contains: listingSearch, mode: 'insensitive' } } } }
      : {};
    const [shopReservations, shopPickups, shopListings] = shopIds.length
      ? await Promise.all([
        this.prisma.reservation.groupBy({
          by: ['shopId', 'status'],
          where: {
            createdAt: range,
            shopId: { in: shopIds },
            ...listingFilter,
            ...(query.status ? { status: query.status } : {}),
          },
          _count: { _all: true },
        }),
        query.status && query.status !== ReservationStatus.COLLECTED
          ? Promise.resolve([])
          : this.prisma.reservation.groupBy({
            by: ['shopId'],
            where: { status: ReservationStatus.COLLECTED, collectedAt: range, shopId: { in: shopIds }, ...listingFilter },
            _count: { _all: true },
            _sum: { totalPrice: true },
          }),
        this.prisma.foodListing.groupBy({
          by: ['shopId', 'status'],
          where: { createdAt: range, deletedAt: null, shopId: { in: shopIds } },
          _count: { _all: true },
        }),
      ])
      : [[], [], []];

    const byStatus = (rows: Array<{ status: ReservationStatus; _count: { _all: number } }>) => (
      Object.fromEntries(rows.map(({ status, _count }) => [status, _count._all]))
    );
    const listingCounts = Object.fromEntries(listingStatuses.map(({ status, _count }) => [status, _count._all]));
    const currentListingCounts = Object.fromEntries(currentListingStatuses.map(({ status, _count }) => [status, _count._all]));
    const pickupMap = new Map(shopPickups.map((row) => [row.shopId, row]));
    const shopActivity = matchingShops.map((shop) => {
      const reservations = shopReservations.filter((row) => row.shopId === shop.id);
      const listings = shopListings.filter((row) => row.shopId === shop.id);
      const statuses = byStatus(reservations);
      const listingStatusesByShop = Object.fromEntries(listings.map(({ status, _count }) => [status, _count._all]));
      const pickup = pickupMap.get(shop.id);
      return {
        shop: shop.name,
        reservations: Object.values(statuses).reduce((sum, count) => sum + count, 0),
        completedPickups: pickup?._count._all ?? 0,
        estimatedOrderValue: Number(pickup?._sum.totalPrice ?? 0),
        listingsCreated: listings.reduce((sum, row) => sum + row._count._all, 0),
        listingStatuses: listingStatusesByShop,
        reservationStatuses: statuses,
      };
    }).filter((shop) => shop.reservations || shop.completedPickups || shop.listingsCreated)
      .sort((a, b) => b.completedPickups - a.completedPickups || b.reservations - a.reservations)
      .slice(0, 25);

    return {
      period: { from: start.toISOString().slice(0, 10), to: through.toISOString().slice(0, 10) },
      summary: {
        shoppers,
        shopAccounts,
        activeListings,
        listingsNearingExpiry: expiringListings,
        shopsAwaitingVerification,
        reservations: {
          created: reservationsCreated,
          completed: completedPickups,
          cancelled: cancelledReservations,
          expired: expiredReservations,
        },
        completedPickups,
        foodRescuedKg: Number(impact._sum.foodWeightKg ?? 0),
        co2eAvoidedKg: Number(impact._sum.co2eAvoidedKg ?? 0),
        estimatedOrderValue: Number(orderValue._sum.totalPrice ?? 0),
        favoritesAdded: favoritesAdded,
      },
      listingStatuses: listingCounts,
      listingOperations: {
        createdInPeriod: Object.values(listingCounts).reduce((sum, count) => sum + count, 0),
        lastUpdatedInPeriod: listingsUpdated,
        currentStatuses: currentListingCounts,
      },
      shopperActivity: {
        listingViews: null,
        reservationAttempts: null,
        successfulReservations: reservationsCreated,
        favoritesAdded,
        note: 'Listing views and failed reservation attempts are not recorded. Favorites count only current favorite rows created in this period; removed favorites are not retained.',
      },
      funnel: [
        { stage: 'Listing discovery', count: null },
        { stage: 'Reservation attempt', count: null },
        { stage: 'Reservation created', count: reservationsCreated },
        { stage: 'Pickup completed', count: completedPickups },
      ],
      trends: this.buildTrends(start, end, reservationDays, pickupDays, orderValueDays),
      shopActivity,
      recentReservations: recentReservations.map((reservation) => ({
        reference: reservation.publicId,
        status: reservation.status,
        createdAt: reservation.createdAt,
        shop: reservation.shop.name,
        listings: reservation.items.map((item) => item.listingName),
        estimatedOrderValue: reservation.status === ReservationStatus.COLLECTED
          && reservation.collectedAt !== null
          && reservation.collectedAt >= start
          && reservation.collectedAt < end
          ? Number(reservation.totalPrice)
          : null,
      })),
      recentActivity: recentAudit.map((event) => ({
        action: event.action,
        reference: event.targetId,
        recordType: event.targetType,
        createdAt: event.createdAt,
      })),
      trackingLimitations: {
        activeListingsTrend: 'Historical listing status transitions are not stored; only current active inventory is shown.',
        listingLifecycle: 'Listing counts are grouped by their current status, not historical transitions.',
      },
    };
  }

  private async dailyCounts(
    table: 'Reservation',
    dateColumn: 'createdAt' | 'collectedAt',
    range: { gte: Date; lt: Date },
    extra: { status?: ReservationStatus } = {},
  ) {
    const statusFilter = extra.status ? Prisma.sql`AND "status" = ${extra.status}::"ReservationStatus"` : Prisma.empty;
    return this.prisma.$queryRaw<Array<{ day: Date; count: number }>>(Prisma.sql`
      SELECT date_trunc('day', "${Prisma.raw(dateColumn)}") AS day, COUNT(*)::int AS count
      FROM "${Prisma.raw(table)}"
      WHERE "${Prisma.raw(dateColumn)}" >= ${range.gte} AND "${Prisma.raw(dateColumn)}" < ${range.lt}
      ${statusFilter}
      GROUP BY day ORDER BY day
    `);
  }

  private async dailySums(
    table: 'Reservation',
    dateColumn: 'createdAt' | 'collectedAt',
    sumColumn: 'totalPrice',
    range: { gte: Date; lt: Date },
    extra: { status?: ReservationStatus } = {},
  ) {
    const statusFilter = extra.status ? Prisma.sql`AND "status" = ${extra.status}::"ReservationStatus"` : Prisma.empty;
    return this.prisma.$queryRaw<Array<{ day: Date; total: Prisma.Decimal }>>(Prisma.sql`
      SELECT date_trunc('day', "${Prisma.raw(dateColumn)}") AS day, COALESCE(SUM("${Prisma.raw(sumColumn)}"), 0) AS total
      FROM "${Prisma.raw(table)}"
      WHERE "${Prisma.raw(dateColumn)}" >= ${range.gte} AND "${Prisma.raw(dateColumn)}" < ${range.lt}
      ${statusFilter}
      GROUP BY day ORDER BY day
    `);
  }

  private buildTrends(
    start: Date,
    end: Date,
    reservationDays: Array<{ day: Date; count: number }>,
    pickupDays: Array<{ day: Date; count: number }>,
    orderValueDays: Array<{ day: Date; total: Prisma.Decimal }>,
  ) {
    const reservations = new Map(reservationDays.map(({ day, count }) => [day.toISOString().slice(0, 10), count]));
    const pickups = new Map(pickupDays.map(({ day, count }) => [day.toISOString().slice(0, 10), count]));
    const value = new Map(orderValueDays.map(({ day, total }) => [day.toISOString().slice(0, 10), Number(total)]));
    const days = [];
    for (const cursor = new Date(start); cursor < end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
      const date = cursor.toISOString().slice(0, 10);
      days.push({
        date,
        reservations: reservations.get(date) ?? 0,
        completedPickups: pickups.get(date) ?? 0,
        estimatedOrderValue: value.get(date) ?? 0,
      });
    }
    return days;
  }

  verificationQueue() {
    return this.prisma.shop.findMany({
      where: { verificationStatus: ShopVerificationStatus.PENDING, deletedAt: null },
      include: {
        profile: { select: { logoUrl: true, openingHours: true } },
        user: { select: { email: true } },
      },
      orderBy: { createdAt: 'asc' },
    }).then((shops) => shops.map(({ profile, user, ...shop }) => ({
      ...shop,
      email: user.email,
      logoUrl: profile?.logoUrl ?? null,
      openingHours: profile?.openingHours ?? {},
    })));
  }

  async approveShop(adminId: string, shopId: string) {
    return this.decidePendingShop(adminId, shopId, ShopVerificationStatus.VERIFIED, null);
  }

  async rejectShop(adminId: string, shopId: string, reason: string) {
    const rejectionReason = reason.trim();
    if (!rejectionReason) throw new BadRequestException('A rejection reason is required.');
    if (rejectionReason.length > 500) throw new BadRequestException('Rejection reason must be 500 characters or fewer.');
    return this.decidePendingShop(adminId, shopId, ShopVerificationStatus.REJECTED, rejectionReason);
  }

  async setVerification(adminId: string, shopId: string, dto: ShopVerificationDto) {
    if (dto.status === ShopVerificationStatus.PENDING) {
      throw new BadRequestException('Verification status must be VERIFIED, REJECTED, or SUSPENDED.');
    }
    if (dto.status === ShopVerificationStatus.VERIFIED) return this.approveShop(adminId, shopId);
    if (dto.status === ShopVerificationStatus.REJECTED) {
      if (!dto.reason) throw new BadRequestException('A rejection reason is required.');
      return this.rejectShop(adminId, shopId, dto.reason);
    }
    if (dto.status !== ShopVerificationStatus.SUSPENDED) {
      throw new BadRequestException('This verification status cannot be set manually.');
    }
    const updated = await this.prisma.shop.update({
      where: { id: shopId, deletedAt: null },
      data: { verificationStatus: ShopVerificationStatus.SUSPENDED },
      select: { id: true, name: true, verificationStatus: true, rejectionReason: true },
    }).catch((error: unknown) => {
      if (this.isMissingRecord(error)) throw new NotFoundException('Shop was not found.');
      throw error;
    });
    await this.auditDecision(adminId, shopId, ShopVerificationStatus.SUSPENDED);
    return updated;
  }

  reports() {
    return this.prisma.report.findMany({
      include: {
        reporter: { select: { id: true, displayName: true, email: true } },
        listing: { select: { id: true, name: true, status: true } },
        reservation: { select: { id: true, publicId: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  users() {
    return this.prisma.user.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        email: true,
        displayName: true,
        phone: true,
        role: true,
        status: true,
        createdAt: true,
        shop: { select: { verificationStatus: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  private decidePendingShop(
    adminId: string,
    shopId: string,
    status: ShopVerificationStatus,
    rejectionReason: string | null,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.shop.updateMany({
        where: {
          id: shopId,
          deletedAt: null,
          verificationStatus: ShopVerificationStatus.PENDING,
        },
        data: { verificationStatus: status, rejectionReason },
      });
      if (result.count !== 1) {
        const shop = await tx.shop.findFirst({
          where: { id: shopId, deletedAt: null },
          select: { verificationStatus: true },
        });
        if (!shop) throw new NotFoundException('Shop was not found.');
        throw new ConflictException('Only a pending shop can be approved or rejected.');
      }
      await tx.auditLog.create({
        data: {
          actorId: adminId,
          action: status === ShopVerificationStatus.VERIFIED
            ? 'admin.shop_approved'
            : 'admin.shop_rejected',
          targetType: 'Shop',
          targetId: shopId,
          metadata: { status },
        },
      });
      return { id: shopId, verificationStatus: status, rejectionReason };
    });
  }

  private async auditDecision(adminId: string, shopId: string, status: ShopVerificationStatus) {
    await this.prisma.auditLog.create({
      data: {
        actorId: adminId,
        action: 'admin.shop_verification_updated',
        targetType: 'Shop',
        targetId: shopId,
        metadata: { status },
      },
    });
  }

  private isMissingRecord(error: unknown) {
    return typeof error === 'object'
      && error !== null
      && 'code' in error
      && (error as { code?: string }).code === 'P2025';
  }
}
