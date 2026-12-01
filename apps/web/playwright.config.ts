import {defineConfig} from '@playwright/test'

const port = Number(process.env.SIQAYA_TEST_PORT ?? 3100)
const baseURL = 'http://127.0.0.1:'+port

export default defineConfig({
  testDir:'./tests',
  workers:1,
  timeout:60000,
  use:{baseURL, launchOptions:{
    executablePath:process.env.SIQAYA_BROWSER,
    args:process.env.SIQAYA_TEST_SOFTWARE_WEBGL==='true' ? ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] : [],
  }},
  webServer:{
    command:'npm run start -- --hostname 127.0.0.1 --port '+port,
    url:baseURL,
    timeout:45000,
    reuseExistingServer:process.env.SIQAYA_REUSE_TEST_SERVER==='true',
  },
})
