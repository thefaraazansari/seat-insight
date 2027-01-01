import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { copyFile } from 'node:fs/promises'
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/seat-insight/',
  plugins: [
    react(),
    tailwindcss(),
    // GitHub Pages serves <name>.html at /<name>: this gives the ground its own address
    {
      name: 'stadium-pages',
      apply: 'build',
      closeBundle: () => copyFile('dist/index.html', 'dist/allianz-arena-munich.html'),
    },
  ],
})
