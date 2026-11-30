import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import type { AuthenticatedUser } from '../shared/auth.types';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ImpactService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(user: AuthenticatedUser) {
    const where = await this.ownerFilter(user);
    const [aggregate, count] = await Promise.all([
      this.prisma.impactRecord.aggregate({
        where,
        _sum: { foodWeightKg: true, moneySaved: true, co2eAvoidedKg: true },
      }),
      this.prisma.impactRecord.count({ where }),
    ]);
    return {
      foodKg: Number(aggregate._sum.foodWeightKg ?? 0),
      moneySaved: Number(aggregate._sum.moneySaved ?? 0),
      co2Kg: Number(aggregate._sum.co2eAvoidedKg ?? 0),
      rescuedOrders: count,
      estimated: true,
      estimateDisclaimer: 'Environmental values are configurable estimates, not scientifically verified results.',
    };
  }

  async monthly(user: AuthenticatedUser, months = 6) {
    const since = new Date();
    since.setMonth(since.getMonth() - Math.min(24, Math.max(1, months)));
    const rows = user.role === UserRole.SHOPPER
      ? await this.prisma.$queryRaw<Array<{ month: Date; food: Prisma.Decimal; savings: Prisma.Decimal; co2: Prisma.Decimal }>>`
          SELECT date_trunc('month', "createdAt") AS month,
            SUM("foodWeightKg") AS food,
            SUM("moneySaved") AS savings,
            SUM("co2eAvoidedKg") AS co2
          FROM "ImpactRecord"
          WHERE "userId" = ${user.id}::uuid AND "createdAt" >= ${since}
          GROUP BY date_trunc('month', "createdAt")
          ORDER BY month ASC
        `
      : await this.prisma.$queryRaw<Array<{ month: Date; food: Prisma.Decimal; savings: Prisma.Decimal; co2: Prisma.Decimal }>>`
          SELECT date_trunc('month', "createdAt") AS month,
            SUM("foodWeightKg") AS food,
            SUM("moneySaved") AS savings,
            SUM("co2eAvoidedKg") AS co2
          FROM "ImpactRecord"
          WHERE "shopId" = (SELECT id FROM "Shop" WHERE "userId" = ${user.id}::uuid) AND "createdAt" >= ${since}
          GROUP BY date_trunc('month', "createdAt")
          ORDER BY month ASC
        `;
    return rows.map((row) => ({
      month: row.month.toISOString().slice(0, 7),
      food: Number(row.food),
      savings: Number(row.savings),
      co2: Number(row.co2),
      estimated: true,
    }));
  }

  async recent(user: AuthenticatedUser, limit = 10) {
    const where = await this.ownerFilter(user);
    const records = await this.prisma.impactRecord.findMany({
      where,
      include: {
        reservation: {
          include: {
            shop: { select: { name: true } },
            items: { select: { listingName: true, quantity: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(50, Math.max(1, limit)),
    });
    return records.map((record) => ({
      id: record.id,
      reservationId: record.reservation.publicId,
      itemName: record.reservation.items.map((item) => item.listingName).join(', '),
      shopName: record.reservation.shop.name,
      quantity: record.reservation.items.reduce((sum, item) => sum + item.quantity, 0),
      foodKg: Number(record.foodWeightKg),
      moneySaved: Number(record.moneySaved),
      co2Kg: Number(record.co2eAvoidedKg),
      createdAt: record.createdAt,
      estimated: true,
    }));
  }

  async categoryBreakdown(user: AuthenticatedUser) {
    const where = await this.ownerFilter(user);
    const records = await this.prisma.impactRecord.findMany({
      where,
      include: {
        reservation: {
          include: {
            items: { include: { listing: { include: { category: true } } } },
          },
        },
      },
    });
    const totals = new Map<string, number>();
    for (const record of records) {
      for (const item of record.reservation.items) {
        const category = item.listing.category.name;
        const weight = Number(item.estimatedWeightKg) * item.quantity;
        totals.set(category, (totals.get(category) ?? 0) + weight);
      }
    }
    return [...totals.entries()].map(([category, foodKg]) => ({ category, foodKg, estimated: true }));
  }

  exportPlaceholder() {
    return {
      status: 'planned',
      message: 'Impact exports are not generated yet.',
    };
  }

  private async ownerFilter(user: AuthenticatedUser): Promise<Prisma.ImpactRecordWhereInput> {
    if (user.role === UserRole.SHOPPER) return { userId: user.id };
    if (user.role === UserRole.SHOP_OWNER) {
      const shop = await this.prisma.shop.findUnique({ where: { userId: user.id }, select: { id: true } });
      if (!shop) throw new NotFoundException('Shop profile was not found.');
      return { shopId: shop.id };
    }
    return {};
  }
}
