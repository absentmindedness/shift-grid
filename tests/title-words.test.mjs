import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { DAILY_MIN_ZIPF } from '../src/config.ts'
import { parseWordList } from '../src/utils/validation.ts'

for (const locale of ['en-GB', 'en-US']) {
  test(`${locale} title words meet the Zipf threshold and dictionary`, async () => {
    const [dictionaryText, definitionsText, titleWordsText] = await Promise.all([
      readFile(new URL(`../src/data/${locale}_5_letters.dic`, import.meta.url), 'utf8'),
      readFile(new URL(`../src/data/${locale}_defs.json`, import.meta.url), 'utf8'),
      readFile(new URL(`../src/data/${locale}_title_words.json`, import.meta.url), 'utf8'),
    ])
    const dictionary = parseWordList(dictionaryText)
    const definitions = JSON.parse(definitionsText)
    const titleWords = JSON.parse(titleWordsText)
    const expected = Object.entries(definitions)
      .filter(([word, entry]) =>
        /^[A-Za-z]{5}$/.test(word) &&
        dictionary.has(word.toUpperCase()) &&
        typeof entry.zipf === 'number' &&
        entry.zipf >= DAILY_MIN_ZIPF,
      )
      .map(([word]) => word.toUpperCase())
      .sort()

    assert.deepEqual(titleWords, expected)
  })
}
