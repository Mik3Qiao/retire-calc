import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // 相对路径：放在 GitHub Pages 的 /<仓库名>/ 下也能正常加载
  base: './',
})
