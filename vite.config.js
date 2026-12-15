import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // 相对路径：放在 GitHub Pages 的 /<仓库名>/ 下也能正常加载
  base: './',
  build: {
    // 两个页面：退休计算器（index.html）和股票回测（backtest.html）
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        backtest: resolve(import.meta.dirname, 'backtest.html'),
      },
    },
  },
})
