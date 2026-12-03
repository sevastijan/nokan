import 'dotenv/config';
import { defineConfig } from 'prisma/config';

/**
 * Prisma CLI configuration: schema location, migrations folder and the database URL.
 */
export default defineConfig({
     schema: 'prisma/schema.prisma',
     migrations: { path: 'prisma/migrations' },
     // `prisma generate` runs in the Docker build without a database, so the URL may be absent there
     datasource: { url: process.env.DATABASE_URL ?? '' },
});
