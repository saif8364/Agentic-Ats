import {defineConfig} from 'vitest/config';
export default defineConfig({test:{include:['backend/tests/**/*.test.js'],testTimeout:20000,fileParallelism:false}});
