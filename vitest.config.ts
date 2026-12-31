import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['packages/{game,backend,infra,web}', '.github/{review,prod}'],
  },
});
