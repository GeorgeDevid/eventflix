/**
 * Seed the three weddings and their functions (EF-003).
 * Run: npm run db:seed   (needs DATABASE_URL and OWNER_EMAIL)
 * Safe to re-run: everything is upserted.
 */
import "dotenv/config";
import { createHash, randomBytes } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

const events = [
  {
    slug: "george-and-tess-wedding",
    title: "George & Tess Wedding",
    startDate: new Date("2026-12-30"),
    endDate: new Date("2026-12-31"),
    isFeatured: true,
    functions: [
      { name: "Thale Divasam", date: new Date("2026-12-30") },
      { name: "Sangeeth Night" },
      { name: "Ceremony", date: new Date("2026-12-31") },
      { name: "Reception", date: new Date("2026-12-31") },
      { name: "Photo Shoot" },
    ],
  },
  {
    slug: "brothers-wedding",
    title: "Brother's Wedding",
    functions: [{ name: "Ceremony" }, { name: "Reception" }],
  },
  {
    slug: "sister-in-laws-wedding",
    title: "Sister-in-law's Wedding",
    functions: [{ name: "Ceremony" }, { name: "Reception" }],
  },
] as const;

async function main() {
  const ownerEmail = process.env.OWNER_EMAIL;
  if (!ownerEmail) throw new Error("Set OWNER_EMAIL to the owner's sign-in email before seeding.");

  const owner = await prisma.user.upsert({
    where: { email: ownerEmail },
    update: { role: "OWNER" },
    create: { email: ownerEmail, name: process.env.OWNER_NAME ?? "George", role: "OWNER" },
  });

  for (const e of events) {
    const event = await prisma.event.upsert({
      where: { slug: e.slug },
      update: { title: e.title },
      create: {
        slug: e.slug,
        title: e.title,
        startDate: "startDate" in e ? e.startDate : undefined,
        endDate: "endDate" in e ? e.endDate : undefined,
        isFeatured: "isFeatured" in e ? e.isFeatured : false,
        createdById: owner.id,
      },
    });

    for (const [i, f] of e.functions.entries()) {
      await prisma.function.upsert({
        where: { eventId_name: { eventId: event.id, name: f.name } },
        update: { sortOrder: i },
        create: { eventId: event.id, name: f.name, date: "date" in f ? f.date : undefined, sortOrder: i },
      });
    }
    console.log(`✓ ${e.title} (${e.functions.length} functions)`);
  }

  // First sign-in: a one-time link for the owner to set a password (no passwords in env files).
  if (!owner.passwordHash) {
    const token = randomBytes(32).toString("base64url");
    await prisma.invite.create({
      data: {
        email: owner.email,
        role: "OWNER",
        tokenHash: createHash("sha256").update(token).digest("hex"),
        invitedById: owner.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });
    const base = process.env.APP_URL ?? "http://localhost:3000";
    console.log(`\nSet your password (valid 7 days, works once):\n${base}/invite/${token}\n`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
