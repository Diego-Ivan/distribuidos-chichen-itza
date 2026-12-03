import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => {
  const migraciones = await readD1Migrations('./migrations');
  // Los datos de ejemplo se aplican después de todas las migraciones, igual que
  // `npm run db:seed:local`. No viven en migrations/ para que nunca lleguen a la base remota.
  const datosEjemplo = await readD1Migrations('./seed');
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: [...migraciones, ...datosEjemplo],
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
