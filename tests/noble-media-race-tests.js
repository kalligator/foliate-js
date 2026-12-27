// Real EPUB SMIL parser and media lifecycle; deterministic silent media transport
// makes delayed loading and queued media events reproducible without a sound device.
import { EPUB } from '../epub.js'
import '../view.js'
const tick = () => new Promise(resolve => setTimeout(resolve, 0))
const deferred = () => {
    let resolve
    const promise = new Promise(r => resolve = r)
    return { resolve, promise }
}
const smil = (chapter, clips) => '<smil xmlns="http://www.w3.org/ns/SMIL"><body><seq>'
    + clips.map(([id, src]) => '<par><text src="' + chapter + '#' + id
        + '"/><audio src="' + src + '" clipBegin="0s" clipEnd="1s"/></par>').join('')
    + '</seq></body></smil>'
let created = []
class SilentAudio extends EventTarget {
    paused = true
    currentTime = 0
    plays = 0
    constructor(src) { super(); this.src = src; created.push(this) }
    play() { this.paused = false; this.plays++; this.dispatchEvent(new Event('playing')); return Promise.resolve() }
    pause() { this.paused = true }
    ready() { this.dispatchEvent(new Event('canplaythrough')) }
}
const originalAudio = globalThis.Audio
globalThis.Audio = SilentAudio
const fixture = ({ text, blob } = {}) => {
    const texts = {
        'one.smil': smil('one.xhtml', [['a', 'one.wav'], ['b', 'two.wav']]),
        'two.smil': smil('two.xhtml', [['c', 'three.wav']]),
    }
    const requests = [], highlights = []
    const book = new EPUB({
        loadText: path => text?.(path) ?? texts[path],
        loadBlob: path => {
            requests.push(path)
            return blob?.(path) ?? new Blob([], { type: 'audio/wav' })
        },
    })
    book.sections = [{ id: 'one.xhtml', mediaOverlay: { href: 'one.smil' } },
        { id: 'two.xhtml', mediaOverlay: { href: 'two.smil' } }]
    book.media = { activeClass: 'active' }
    const media = book.getMediaOverlay()
    media.addEventListener('highlight', e => highlights.push(e.detail?.text))
    return { book, media, requests, highlights, texts }
}
let pass = 0, fail = 0
const check = (v, msg) => { if (!v) throw new Error(msg) }
const test = async (label, fn) => {
    const before = created.length
    try { await fn(); pass++; console.log('MEDIA_RACE_PASS', label) }
    catch (e) { fail++; console.error('MEDIA_RACE_FAIL', label, e.message) }
    finally { for (const a of created.slice(before)) { a.pause(); URL.revokeObjectURL(a.src) } }
}
try {
    await test('stop during delayed SMIL parse', async () => {
        const d = deferred(), f = fixture({ text: () => d.promise })
        const p = f.media.start(0)
        f.media.stop()
        d.resolve(f.texts['one.smil']); await p; await tick()
        check(!f.requests.length, 'cancelled SMIL loaded audio')
    })
    await test('stop during delayed blob load', async () => {
        const d = deferred(), f = fixture({ blob: () => d.promise }), n = created.length
        const p = f.media.start(0); await tick()
        check(f.requests.length === 1, 'blob not requested')
        f.media.stop(); d.resolve(new Blob()); await p; await tick()
        check(created.length === n, 'cancelled blob created an audio player')
    })
    await test('stop before canplaythrough ignores queued readiness', async () => {
        const f = fixture(); await f.media.start(0); const a = created.at(-1)
        f.media.stop(); a.ready()
        check(!a.plays && !f.highlights.length, 'stopped audio restarted or highlighted')
    })
    await test('stale ended event cannot replace newer cue', async () => {
        const f = fixture(); await f.media.start(0); const a = created.at(-1); a.ready()
        await f.media.start(1); const b = created.at(-1); b.ready()
        const n = created.length
        a.dispatchEvent(new Event('ended')); await tick()
        check(created.length === n && !b.paused && f.highlights.at(-1) === 'two.xhtml#c',
            'queued old event replaced new playback')
        f.media.stop()
        check(b.paused, 'queued old event orphaned newer audio from stop')
    })
    await test('next cue crosses audio files within same section', async () => {
        const f = fixture(); await f.media.start(0); created.at(-1).ready()
        await f.media.next(); await tick(); created.at(-1).ready()
        check(f.requests.at(-1) === 'two.wav' && f.highlights.at(-1) === 'one.xhtml#b',
            'skipped cue: ' + f.requests.join(',') + ' ' + f.highlights.join(','))
        f.media.stop()
    })
    await test('paused during loading remains paused and resumes correct cue', async () => {
        const d = deferred(), f = fixture({ blob: () => d.promise })
        const p = f.media.start(0); await tick(); f.media.pause()
        d.resolve(new Blob()); await p; const a = created.at(-1); a.ready()
        check(!a.plays && a.paused && f.highlights.at(-1) === 'one.xhtml#a', 'pause not retained')
        f.media.resume(); check(a.plays === 1 && !a.paused, 'resume did not play selected cue')
        f.media.stop()
    })
    await test('latest start wins out-of-order SMIL completion', async () => {
        const d = deferred(), f = fixture({ text: path => path === 'one.smil' ? d.promise : undefined })
        const old = f.media.start(0); await tick()
        await f.media.start(1); const a = created.at(-1); a.ready()
        d.resolve(f.texts['one.smil']); await old; await tick()
        check(f.requests.join(',') === 'three.wav' && !a.paused && f.highlights.at(-1) === 'two.xhtml#c',
            'older SMIL overwrote latest selection')
        f.media.stop()
    })
    await test('resume before readiness does not play prematurely or twice', async () => {
        const f = fixture(); await f.media.start(0); const a = created.at(-1)
        f.media.pause(); f.media.resume()
        check(a.plays === 0, 'resume raced before the initial seek')
        a.ready(); check(a.plays === 1 && !a.paused, 'ready cue did not play exactly once')
        f.media.stop()
    })
    await test('queued timeupdate and ended after stop are inert', async () => {
        const f = fixture(); await f.media.start(0); const a = created.at(-1); a.ready()
        f.media.stop(); const count = created.length, n = f.highlights.length
        a.currentTime = 2
        a.dispatchEvent(new Event('timeupdate'))
        a.dispatchEvent(new Event('ended'))
        a.dispatchEvent(new Event('playing'))
        await tick()
        check(created.length === count && f.highlights.length === n && a.paused,
            'stale event escaped stop')
    })
    await test('rapid next while first audio is loading keeps latest cue', async () => {
        const d = deferred(), f = fixture({ blob: path => path === 'one.wav' ? d.promise : undefined })
        const p = f.media.start(0); await tick()
        await f.media.next(); const a = created.at(-1); a.ready()
        const count = created.length
        d.resolve(new Blob()); await p; await tick()
        check(created.length === count && !a.paused && f.highlights.at(-1) === 'one.xhtml#b',
            'late first audio replaced selected cue')
        f.media.stop()
    })
    await test('stop and restart while first blob is pending keeps new section', async () => {
        const d = deferred(), f = fixture({ blob: path => path === 'one.wav' ? d.promise : undefined })
        const p = f.media.start(0); await tick(); f.media.stop()
        await f.media.start(1); const a = created.at(-1); a.ready()
        const count = created.length
        d.resolve(new Blob()); await p; await tick()
        check(created.length === count && !a.paused && f.highlights.at(-1) === 'two.xhtml#c',
            'cancelled blob replaced restarted selection')
        f.media.stop()
    })
    await test('normal cue completion and final boundary', async () => {
        const f = fixture(); await f.media.start(0); let a = created.at(-1); a.ready()
        a.dispatchEvent(new Event('ended')); await tick()
        a = created.at(-1); a.ready()
        check(f.highlights.at(-1) === 'one.xhtml#b', 'automatic second cue missing')
        a.dispatchEvent(new Event('ended')); await tick(); await tick()
        a = created.at(-1); a.ready()
        check(f.highlights.at(-1) === 'two.xhtml#c', 'automatic section transition missing')
        const count = created.length
        a.dispatchEvent(new Event('ended')); await tick()
        check(created.length === count && a.paused, 'end of book created another player')
        f.media.stop()
    })
    await test('paused previous cue and first boundary remain silent', async () => {
        const f = fixture(); await f.media.start(0); created.at(-1).ready()
        await f.media.next(); created.at(-1).ready()
        f.media.pause(); await f.media.prev(); const a = created.at(-1); a.ready()
        check(a.paused && a.plays === 0 && f.highlights.at(-1) === 'one.xhtml#a',
            'paused previous selected wrong cue or played')
        const count = created.length; await f.media.prev(); await tick()
        check(created.length === count, 'first cue boundary replaced player')
        f.media.resume(); check(a.plays === 1, 'first cue lost resume')
        f.media.stop()
    })
    await test('previous section selects its last cue, not first audio file', async () => {
        const f = fixture(); await f.media.start(1); created.at(-1).ready()
        await f.media.prev(); await tick(); created.at(-1).ready()
        check(f.requests.at(-1) === 'two.wav' && f.highlights.at(-1) === 'one.xhtml#b',
            'wrong last cue of previous section')
        f.media.stop()
    })
    await test('closing view stops current overlay and ignores queued readiness', async () => {
        const f = fixture(), v = document.body.appendChild(document.createElement('foliate-view'))
        // Exercise real View lifecycle with the exact overlay object.
        f.book.metadata = { language: 'en' }; f.book.dir = 'ltr'
        for (const section of f.book.sections) section.load = () => null
        f.book.getMediaOverlay = () => f.media
        await v.open(f.book)
        v.renderer.destroy = () => {}
        await f.media.start(0); const a = created.at(-1)
        v.close(); a.ready(); v.remove()
        check(!a.plays && !f.highlights.length, 'closed book restarted audio')
    })
} finally { globalThis.Audio = originalAudio }
console.log('MEDIA_RACE_COMPLETE', pass, fail)
