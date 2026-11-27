import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { formatDailyDate } from '../src/utils/date.ts'

test('Daily dates show the weekday and use the configured locale', () => {
  assert.equal(formatDailyDate('2026-03-05', 'en-GB'), 'Thursday, 5 March 2026')
  assert.equal(formatDailyDate('2026-03-05', 'en-US'), 'Thursday, March 5, 2026')
})

test('the displayed Daily date does not shift with the local timezone', () => {
  const moduleUrl = new URL('../src/utils/date.ts', import.meta.url).href
  const code = `import { formatDailyDate } from ${JSON.stringify(moduleUrl)}; console.log(formatDailyDate('2026-03-05', 'en-GB'))`
  for (const timezone of ['America/Los_Angeles', 'Pacific/Kiritimati']) {
    const output = execFileSync(
      process.execPath,
      ['--experimental-strip-types', '--input-type=module', '-e', code],
      { encoding: 'utf8', env: { ...process.env, TZ: timezone } },
    )
    assert.equal(output.trim(), 'Thursday, 5 March 2026')
  }
})
