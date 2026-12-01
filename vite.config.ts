import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@mediapipe/tasks-vision': fileURLToPath(
        new URL('./node_modules/@mediapipe/tasks-vision/vision_bundle.mjs', import.meta.url)
      ),
    },
  },
  optimizeDeps: {
    exclude: ['@mediapipe/tasks-vision']
  }
})
