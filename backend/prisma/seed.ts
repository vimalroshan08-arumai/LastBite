import {
  PrismaClient,
  ListingStatus,
  ShopVerificationStatus,
  UserRole,
} from "@prisma/client";
import { hash } from "bcryptjs";

const prisma = new PrismaClient();

async function seedDevelopmentAdmin() {
  if (process.env.SEED_ADMIN !== "true") return;
  if (process.env.NODE_ENV !== "development") {
    throw new Error("Admin seeding is available only in NODE_ENV=development.");
  }
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password || password.length < 16) {
    throw new Error("SEED_ADMIN requires ADMIN_EMAIL and an ADMIN_PASSWORD of at least 16 characters.");
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    if (existing.role !== UserRole.ADMIN) {
      throw new Error("The requested development admin email already belongs to a non-admin account.");
    }
    console.log(`Development admin already exists: ${email}`);
    return;
  }

  await prisma.user.create({
    data: {
      email,
      passwordHash: await hash(password, 12),
      role: UserRole.ADMIN,
      displayName: "LastBite Admin",
    },
  });
  console.log(`Created development admin: ${email}`);
}

async function main() {
  if (
    process.env.NODE_ENV === "production" ||
    process.env.SEED_DEMO_DATA !== "true"
  ) {
    throw new Error(
      "Demo seeding requires SEED_DEMO_DATA=true in a non-production environment.",
    );
  }

  const passwordHash = await hash("LocalOnlyPass123!", 12);
  const shopper = await prisma.user.upsert({
    where: { email: "demo-shopper@lastbite.local" },
    create: {
      email: "demo-shopper@lastbite.local",
      passwordHash,
      role: UserRole.SHOPPER,
      displayName: "Demo Shopper",
      shopperProfile: {
        create: { city: "Coimbatore", district: "Coimbatore" },
      },
    },
    update: {},
  });
  const shopUser = await prisma.user.upsert({
    where: { email: "demo-shop@lastbite.local" },
    create: {
      email: "demo-shop@lastbite.local",
      passwordHash,
      role: UserRole.SHOP_OWNER,
      displayName: "LastBite Demo Bakery",
      phone: "+910000000000",
      shop: {
        create: {
          name: "LastBite Demo Bakery",
          ownerName: "Demo Owner",
          phone: "+910000000000",
          address: "RS Puram, Coimbatore",
          city: "Coimbatore",
          district: "Coimbatore",
          category: "Bakery",
          verificationStatus: ShopVerificationStatus.VERIFIED,
          profile: { create: { foodCategories: ["Bakery"] } },
        },
      },
    },
    update: {},
  });
  const shop = await prisma.shop.findUniqueOrThrow({
    where: { userId: shopUser.id },
  });
  const category = await prisma.listingCategory.upsert({
    where: { name: "Bakery" },
    create: { name: "Bakery" },
    update: {},
  });
  const existing = await prisma.foodListing.findFirst({
    where: { shopId: shop.id, name: "Local bread rescue box", deletedAt: null },
  });

  if (!existing) {
    const now = new Date();
    const pickupStartAt = new Date(now.getTime() + 60 * 60_000);
    const pickupEndAt = new Date(now.getTime() + 3 * 60 * 60_000);
    const expiresAt = new Date(now.getTime() + 12 * 60 * 60_000);
    const listing = await prisma.foodListing.create({
      data: {
        shopId: shop.id,
        categoryId: category.id,
        name: "Local bread rescue box",
        description: "A mixed box of fresh bakery items from today.",
        originalPrice: 300,
        discountedPrice: 150,
        availableQuantity: 8,
        expiresAt,
        pickupDate: pickupStartAt,
        pickupStartAt,
        pickupEndAt,
        ingredients: "Wheat flour, yeast, salt",
        allergens: "Contains wheat",
        storageInstructions: "Store in a cool, dry place.",
        collectionInstructions: "Ask for the LastBite order at the counter.",
        estimatedWeightKg: 0.8,
        status: ListingStatus.ACTIVE,
      },
    });
    await prisma.pickupSlot.create({
      data: {
        shopId: shop.id,
        listingId: listing.id,
        startsAt: pickupStartAt,
        endsAt: pickupEndAt,
        capacity: 8,
      },
    });
  }

  const demoListing = await prisma.foodListing.findFirst({
    where: { shopId: shop.id, name: "Local bread rescue box", deletedAt: null },
  });
  if (demoListing) {
    await prisma.favorite.upsert({
      where: {
        userId_listingId: { userId: shopper.id, listingId: demoListing.id },
      },
      create: { userId: shopper.id, listingId: demoListing.id },
      update: {},
    });
  }

  await prisma.notification.createMany({
    data: [
      {
        userId: shopper.id,
        type: "SYSTEM",
        title: "Welcome to LastBite",
        message:
          "This is demonstration account data. Explore the rescue shelf and complete a pickup.",
        idempotencyKey: "seed-demo-welcome-shopper",
      },
      {
        userId: shopUser.id,
        type: "SYSTEM",
        title: "Demo shop ready",
        message:
          "This verified demonstration shop can create listings and manage reservations.",
        idempotencyKey: "seed-demo-welcome-shop",
      },
    ],
    skipDuplicates: true,
  });

  await seedDevelopmentAdmin();
  console.log(`Seeded local shopper: ${shopper.email}`);
  console.log(`Seeded local shop: ${shopUser.email}`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
