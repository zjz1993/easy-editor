import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react-swc';

export default defineConfig({
  plugins: [react()],
  resolve: {dedupe: ['react', 'react-dom', 'yjs', 'y-protocols']},
  server: {
    host: '127.0.0.1',
    port: 5188,
    strictPort: true,
    proxy: {
      '/api': 'http://127.0.0.1:8088',
      '/ws': {target: 'ws://127.0.0.1:8088', ws: true},
    },
  },
});
