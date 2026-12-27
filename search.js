// length for context in excerpts
const CONTEXT_LENGTH = 50

const normalizeWhitespace = str => str.replace(/\s+/g, ' ')

const makeExcerpt = (strs, { startIndex, startOffset, endIndex, endOffset }) => {
    const start = strs[startIndex]
    const end = strs[endIndex]
    const match = startIndex === endIndex
        ? start.slice(startOffset, endOffset)
        : start.slice(startOffset)
            + strs.slice(startIndex + 1, endIndex).join('')
            + end.slice(0, endOffset)
    // Context may span inline markup, including ruby base/annotation nodes.
    // Collect only enough adjacent runs for the excerpt budget; do not join
    // the whole chapter for each match or change the search/range itself.
    let before = normalizeWhitespace(start.slice(0, startOffset))
    for (let i = startIndex - 1; i >= 0 && before.trimStart().length <= CONTEXT_LENGTH; i--)
        before = normalizeWhitespace(strs[i] + before)
    let after = normalizeWhitespace(end.slice(endOffset))
    for (let i = endIndex + 1; i < strs.length && after.trimEnd().length <= CONTEXT_LENGTH; i++)
        after = normalizeWhitespace(after + strs[i])
    const trimmedStart = before.trimStart()
    const trimmedEnd = after.trimEnd()
    const ellipsisPre = trimmedStart.length > CONTEXT_LENGTH ? '…' : ''
    const ellipsisPost = trimmedEnd.length > CONTEXT_LENGTH ? '…' : ''
    const pre = `${ellipsisPre}${trimmedStart.slice(-CONTEXT_LENGTH)}`
    const post = `${trimmedEnd.slice(0, CONTEXT_LENGTH)}${ellipsisPost}`
    return { pre, match, post }
}

// Fold only conventional typographic variants. Keep mathematical minus and
// modifier-letter apostrophe distinct; preserve original text and DOM offsets.
const normalizeTypography = str => str
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[“”„‟]/g, '"')
    .replace(/[‐‑‒–—―]/g, '-')

// A collapsed whitespace run occupies one search character, but range
// boundaries still need to refer to the unmodified original UTF-16 text.
const normalizeSearchText = source => {
    const changes = []
    let removed = 0
    const text = normalizeTypography(source).replace(/\s+/g, (run, index) => {
        if (run.length > 1) {
            const boundary = index - removed + 1
            removed += run.length - 1
            changes.push({ boundary, removed })
        }
        return ' '
    })
    const originalOffset = offset => {
        let lo = 0, hi = changes.length
        while (lo < hi) {
            const mid = (lo + hi) >>> 1
            if (changes[mid].boundary <= offset) lo = mid + 1
            else hi = mid
        }
        return offset + (changes[lo - 1]?.removed ?? 0)
    }
    return { text, originalOffset }
}

const simpleSearch = function* (strs, query, options = {}) {
    const { locales = 'en', sensitivity } = options
    const matchCase = sensitivity === 'variant'
    const { text, originalOffset } = normalizeSearchText(strs.join(''))
    const normalizedQuery = normalizeSearchText(query).text
    let lowerHaystack = matchCase ? text : text.toLocaleLowerCase(locales)
    let needle = matchCase ? normalizedQuery : normalizedQuery.toLocaleLowerCase(locales)
    let mapStart = originalOffset, mapEnd = originalOffset
    // Locale case folding can expand a scalar (e.g. İ -> i + combining dot).
    // Use collation over the original segments rather than indexing a longer
    // lowercase string as though it had the original text's length.
    if (!matchCase && lowerHaystack.length !== text.length) {
        if (Intl.Segmenter) {
            yield* segmenterSearch(strs, query, options)
            return
        }
        // Older embedders without Segmenter still get bounded source offsets.
        const parts = [], starts = [], ends = []
        let pos = 0
        for (const scalar of text) {
            const folded = scalar.toLocaleLowerCase(locales)
            parts.push(folded)
            for (let i = 0; i < folded.length; i++) {
                starts.push(pos)
                ends.push(pos + scalar.length)
            }
            pos += scalar.length
        }
        const joined = parts.join('')
        if (joined.length !== lowerHaystack.length) {
            lowerHaystack = joined
            needle = Array.from(normalizedQuery, x => x.toLocaleLowerCase(locales)).join('')
        }
        mapStart = offset => originalOffset(starts[offset] ?? text.length)
        mapEnd = offset => originalOffset(ends[offset - 1] ?? 0)
    }
    if (!needle.length) return
    let index = -1
    let strIndex = -1
    let sum = 0
    do {
        index = lowerHaystack.indexOf(needle, index + 1)
        if (index > -1) {
            const start = mapStart(index)
            const end = mapEnd(index + needle.length)
            while (sum <= start) sum += strs[++strIndex].length
            const startIndex = strIndex
            const offset = start - (sum - strs[strIndex].length)
            // walk to the end on a copy of the cursor, as the next match can
            // start before this one ends, and stop at the last run, as `end`
            // is exclusive and can sit right at the end of the text
            let endIndex = startIndex
            let endSum = sum
            while (endSum <= end && endIndex < strs.length - 1)
                endSum += strs[++endIndex].length
            const endOffset = end - (endSum - strs[endIndex].length)
            const range = { startIndex, startOffset: offset, endIndex, endOffset }
            yield { range, excerpt: makeExcerpt(strs, range) }
        }
    } while (index > -1)
}

// Normalize before segmentation so word/character boundaries agree for
// straight/smart quotes, hyphens, and Unicode spaces. A pending whitespace
// segment can span several runs; retain the full original start/end range.
const normalizedSegments = function* (strs, segmenter) {
    let space
    for (let strIndex = 0; strIndex < strs.length; strIndex++) {
        const normalized = normalizeTypography(strs[strIndex]).replace(/\s/g, ' ')
        for (const { index, segment } of segmenter.segment(normalized)) {
            if (!/[^\p{Format}]/u.test(segment)) continue
            const value = { strIndex, index, segment, endIndex: strIndex, endOffset: index + segment.length }
            if (/^\s+$/u.test(segment)) {
                if (space) {
                    space.endIndex = strIndex
                    space.endOffset = value.endOffset
                } else space = { ...value, segment: ' ' }
                continue
            }
            if (space) { yield space; space = null }
            yield value
        }
    }
    if (space) yield space
}

const segmenterSearch = function* (strs, query, options = {}) {
    const { locales = 'en', granularity = 'word', sensitivity = 'base' } = options
    let segmenter, collator
    try {
        segmenter = new Intl.Segmenter(locales, { usage: 'search', granularity })
        collator = new Intl.Collator(locales, { sensitivity })
    } catch (e) {
        console.warn(e)
        segmenter = new Intl.Segmenter('en', { usage: 'search', granularity })
        collator = new Intl.Collator('en', { sensitivity })
    }
    const querySegments = Array.from(normalizedSegments([query], segmenter))
    const queryLength = querySegments.length
    if (!queryLength) return
    const needle = querySegments.map(x => x.segment).join('')
    const substrArr = []
    for (const value of normalizedSegments(strs, segmenter)) {
        if (substrArr.length === queryLength) substrArr.shift()
        substrArr.push(value)
        if (substrArr.length < queryLength) continue
        const substr = substrArr.map(x => x.segment).join('')
        if (collator.compare(needle, substr) === 0) {
            const first = substrArr[0], last = substrArr[substrArr.length - 1]
            const range = { startIndex: first.strIndex, startOffset: first.index,
                endIndex: last.endIndex, endOffset: last.endOffset }
            yield { range, excerpt: makeExcerpt(strs, range) }
        }
    }
}

export const search = (strs, query, options = {}) => {
    if (!strs.length || !query.length) return []
    const { granularity = 'grapheme', sensitivity = 'base' } = options
    if (!Intl?.Segmenter || granularity === 'grapheme'
    && (sensitivity === 'variant' || sensitivity === 'accent'))
        return simpleSearch(strs, query, options)
    return segmenterSearch(strs, query, options)
}

export const searchMatcher = (textWalker, opts) => {
    const { defaultLocale, matchCase, matchDiacritics, matchWholeWords, acceptNode } = opts
    return function* (doc, query) {
        const iter = textWalker(doc, function* (strs, makeRange) {
            for (const result of search(strs, query, {
                locales: doc.body.lang || doc.documentElement.lang || defaultLocale || 'en',
                granularity: matchWholeWords ? 'word' : 'grapheme',
                sensitivity: matchDiacritics && matchCase ? 'variant'
                : matchDiacritics && !matchCase ? 'accent'
                : !matchDiacritics && matchCase ? 'case'
                : 'base',
            })) {
                const { startIndex, startOffset, endIndex, endOffset } = result.range
                result.range = makeRange(startIndex, startOffset, endIndex, endOffset)
                yield result
            }
        }, acceptNode)
        for (const result of iter) yield result
    }
}
