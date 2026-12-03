/**
 * Points the app at the test database. Imported first by the harness, before
 * anything that reads DATABASE_URL.
 *
 * @module tests/db/env
 */
export const TEST_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/nokan_test';
process.env.DATABASE_URL = TEST_URL;
