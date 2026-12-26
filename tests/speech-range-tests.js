import { TTS } from '../tts.js'
import { textWalker } from '../text-walker.js'
const doc = new DOMParser().parseFromString('<html xmlns="http://www.w3.org/1999/xhtml" lang="en"><head><title/></head><body><p>Alpha beta gamma.</p><p>Delta epsilon.</p></body></html>', 'application/xhtml+xml')
const highlighted = []
const tts = new TTS(doc, textWalker, range => highlighted.push(range.toString()), 'word')
const first = tts.start()
console.assert(tts.getSpeechRange().toString().includes('Alpha beta gamma.'), 'initial unmarked block corresponds to source')
const marks = [...first.matchAll(/<mark name="([^"]+)"/g)].map(m=>m[1])
console.assert(marks.length >= 2, 'fixture contains actual word marks')
const word = tts.getSpeechRange(marks[1])
console.assert(word.toString().includes('beta'), 'word range comes from actual emitted index')
await tts.setMark(marks[1])
console.assert(highlighted.at(-1)===word.toString(), 'mark callback receives the real source range')
console.assert(tts.getSpeechRange().toString()===word.toString(), 'resume range retains the actual mark')
console.assert(tts.getSpeechRange('not-a-mark')===undefined, 'unknown mark has no fallback estimate')
tts.next()
console.assert(tts.getSpeechRange().toString().includes('Delta epsilon.'), 'next unmarked utterance tracks next source block')
console.log('SPEECH_RANGE_COMPLETE')
