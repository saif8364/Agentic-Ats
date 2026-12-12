import {defineConfig} from '@playwright/test';
import {loadEnvFile} from 'node:process';
try{loadEnvFile('.env');}catch{}
export default defineConfig({testDir:'tests/e2e',workers:1,timeout:60000,use:{baseURL:process.env.APP_ORIGIN??'http://127.0.0.1:3000',headless:true,trace:'retain-on-failure'},webServer:{command:'npm run start',url:'http://127.0.0.1:3000/api/health',reuseExistingServer:true,timeout:30000}});
