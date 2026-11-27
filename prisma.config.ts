import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { defineConfig } from "prisma/config";

const base = {
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
};

// Default: the normal Prisma engines (CI, Vercel, your laptop).
// PRISMA_ENGINE=js: Prisma's WebAssembly schema engine via the pg adapter, for sandboxes that can't download engines.
export default process.env.PRISMA_ENGINE === "js"
  ? defineConfig({
      ...base,
      experimental: { adapter: true },
      engine: "js",
      async adapter() {
        const connectionString = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
        if (!connectionString) throw new Error("Set DATABASE_URL.");
        return new PrismaPg({ connectionString });
      },
    })
  : defineConfig(base);
