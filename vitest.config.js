import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => {
  const migraciones = await readD1Migrations('./migrations');
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migraciones,
            JWT_SECRET: 'secreto-de-pruebas-con-al-menos-32-caracteres',
          },
        },
      }),
    ],
    test: {
      setupFiles: ['./test/aplicar-migraciones.js'],
    },
  };
});
