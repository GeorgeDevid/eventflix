import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const globalForDb = globalThis as unknown as { prisma?: PrismaClient };

/** One Prisma client per process, created on first use so builds don't need a database. */
export function db(): PrismaClient {
  if (!globalForDb.prisma) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("Missing environment variable DATABASE_URL. See .env.example.");
    globalForDb.prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  }
  return globalForDb.prisma;
}
