import 'dotenv/config';
import { defineConfig } from 'prisma/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

const connectionString =
  process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/radiant';

const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);

export default defineConfig({
  schema: './prisma/schema.prisma',
  adapter,
  family: 'relational',
  target: 'wasm',
  url: connectionString,
});
