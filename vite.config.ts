import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: { license: { fileName: 'third-party-licenses.txt' } },
  plugins: [{
    name: 'fernweh-code-license',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'LICENSE.txt',
        source: readFileSync(new URL('./LICENSE', import.meta.url)),
      })
    },
  }],
})
