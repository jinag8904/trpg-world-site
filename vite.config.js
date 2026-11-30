import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// GitHub Pages에서도 열리도록 상대 경로로 빌드한다. 페이지 이동은 HashRouter(#/...)가 맡는다.
export default defineConfig({
  base: './',
  plugins: [react()],
})
