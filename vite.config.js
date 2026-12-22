import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react-swc'
import path from 'path'

const REQUIRED_BUILD_ENV = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
]

// Without these values Vite still builds, but the deployed site cannot start.
const requireFirebaseEnv = () => ({
  name: 'require-firebase-env',
  apply: 'build',
  configResolved(config) {
    const env = loadEnv(config.mode, config.envDir || config.root, 'VITE_')
    const missing = REQUIRED_BUILD_ENV.filter(name => !env[name])
    if (missing.length > 0) {
      throw new Error(
        `Missing Firebase settings: ${missing.join(', ')}. Copy .env.example to .env and fill them in.`
      )
    }
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), requireFirebaseEnv()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    strictPort: false,
    proxy: {
      '/api/leetcode': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false,
      },
      '/api/support': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false,
      },
      '/api/interview': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false,
      },
      '/cf': {
        target: 'https://us-central1-algorithm-visualizer-b963c.cloudfunctions.net',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/cf/, ''),
      },
    },
  },
})
