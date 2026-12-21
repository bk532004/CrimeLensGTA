// After Wrangler creates the database with --binding ANALYTICS --update-config,
// validate the actual private D1 binding and add the daily cleanup schedule.
import {readFileSync,writeFileSync} from 'node:fs'
const path='worker/wrangler.toml'
let config=readFileSync(path,'utf8').replace(/\r\n/g,'\n')
const sections=config.split(/(?=^\s*\[)/m)
const analytics=sections.find(s=>/^\s*\[\[d1_databases\]\]/.test(s) &&
  /^\s*binding\s*=\s*["']ANALYTICS["']/m.test(s))
if (!analytics || !/^\s*database_name\s*=\s*["']crimelens-analytics["']/m.test(analytics) ||
    !/^\s*database_id\s*=\s*["'][a-f0-9-]{36}["']/im.test(analytics)) {
  throw Error('Missing correct ANALYTICS D1 binding in worker/wrangler.toml. Do not deploy yet.')
}
if (/^\s*\[triggers\]\s*$/m.test(config)) {
  if (!sections.some(s=>/^\s*\[triggers\]/.test(s) && /"0 3 \* \* \*"/.test(s))) throw Error('Existing cron triggers require manual review. No configuration changes made.')
} else {
  config=config.trimEnd()+'\n\n[triggers]\ncrons = ["0 3 * * *"]\n'
  writeFileSync(path,config)
}
console.log('Verified ANALYTICS binding and daily 03:00 UTC retention cleanup.')
