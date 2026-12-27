async function getJpgDimensions(blob) {
    // Limit metadata scanning; unknown or malformed dimensions use normal spreading.
    const bytes = new Uint8Array(await blob.slice(0, 512 * 1024).arrayBuffer())
    const view = new DataView(bytes.buffer)
    if (bytes.length < 2 || view.getUint16(0) !== 0xFFD8) return null
    let offset = 2
    while (offset + 3 < bytes.length) {
        if (bytes[offset++] !== 0xFF) return null
        while (offset < bytes.length && bytes[offset] === 0xFF) offset++
        const marker = bytes[offset++]
        if (marker === 0xDA || marker === 0xD9) return null
        if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) continue
        if (offset + 2 > bytes.length) return null
        const length = view.getUint16(offset)
        if (length < 2 || offset + length > bytes.length) return null
        if ([0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9,
            0xCA, 0xCB, 0xCD, 0xCE, 0xCF].includes(marker)) {
            if (length < 8) return null
            return { height: view.getUint16(offset + 3), width: view.getUint16(offset + 5) }
        }
        offset += length
    }
    return null
}

function getUint24LittleEndian(dataView, offset) {
    return dataView.getUint8(offset)
        | (dataView.getUint8(offset + 1) << 8)
        | (dataView.getUint8(offset + 2) << 16)
}

async function getWebpDimensions(blob) {
    const header = await blob.slice(0, 30).arrayBuffer()
    const view = new DataView(header)

    if (header.byteLength < 16) return null
    const riff = String.fromCharCode(...new Uint8Array(header.slice(0, 4)))
    const webp = String.fromCharCode(...new Uint8Array(header.slice(8, 12)))
    if (riff !== 'RIFF' || webp !== 'WEBP') return null

    const chunkType = String.fromCharCode(...new Uint8Array(header.slice(12, 16)))

    if (chunkType === 'VP8 ' && header.byteLength >= 30 && view.getUint8(23) === 0x9d && view.getUint8(24) === 0x01 && view.getUint8(25) === 0x2a) {
        const width = view.getUint16(26, true) & 0x3FFF
        const height = view.getUint16(28, true) & 0x3FFF
        return { width, height }
    }

    if (chunkType === 'VP8L' && header.byteLength >= 25 && view.getUint8(20) === 0x2f) {
        const b0 = view.getUint8(21)
        const b1 = view.getUint8(22)
        const b2 = view.getUint8(23)
        const b3 = view.getUint8(24)

        const width = 1 + (((b1 & 0x3F) << 8) | b0)
        const height = 1 + (((b3 & 0xF) << 10) | (b2 << 2) | ((b1 & 0xC0) >> 6))
        return { width, height }
    }

    if (chunkType === 'VP8X' && header.byteLength >= 30) {
        const width = 1 + getUint24LittleEndian(view, 24)
        const height = 1 + getUint24LittleEndian(view, 27)
        return { width, height }
    }

    return null
}

const pageDimensions = {
    jpg: getJpgDimensions,
    jpeg: getJpgDimensions,
    png: async (blob) => {
        const header = await blob.slice(0, 24).arrayBuffer()
        const view = new DataView(header)
        if (header.byteLength < 24 || view.getUint32(0) !== 0x89504E47 || view.getUint32(4) !== 0x0d0a1a0a || view.getUint32(12) !== 0x49484452) return null
        const width = view.getUint32(16)
        const height = view.getUint32(20)
        return { width, height }
    },
    gif: async (blob) => {
        const header = await blob.slice(0, 10).arrayBuffer()
        const view = new DataView(header)
        if (header.byteLength < 10) return null
        const signature = String.fromCharCode(...new Uint8Array(header.slice(0, 6)))
        if (!/^GIF8[79]a$/.test(signature)) return null //GIF magic numbers
        const width = view.getUint16(6, true)
        const height = view.getUint16(8, true)
        return { width, height }
    },
    webp: getWebpDimensions,
}

export const makeComicBook = ({ entries, loadBlob, getSize }, file, smartSpreads) => {
    const cache = new Map()
    const urls = new Map()
    const load = async name => {
        if (cache.has(name)) return cache.get(name)
        const src = URL.createObjectURL(await loadBlob(name))
        const page = URL.createObjectURL(
            new Blob([`<!DOCTYPE html><html style="background: transparent; color-scheme: light"><head><meta charset="utf-8"></head><body style="margin: 0; background: transparent"><img src="${src}"></body></html>`], { type: 'text/html' }))
        urls.set(name, [src, page])
        cache.set(name, page)
        return page
    }
    const unload = name => {
        urls.get(name)?.forEach?.(url => URL.revokeObjectURL(url))
        urls.delete(name)
        cache.delete(name)
    }

    const exts = ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp', '.svg', '.jxl', '.avif']
    const files = entries
        .map(entry => entry.filename)
        .filter(name => {
            const lower = name.toLowerCase()
            return exts.some(ext => lower.endsWith(ext))
        })
        .sort(new Intl.Collator([], { numeric: true }).compare)
    if (!files.length) throw new Error('No supported image files in archive')

    const book = {}
    book.getCover = () => loadBlob(files[0])
    book.metadata = { title: file.name }
    book.sections = files.map(name => ({
        id: name,
        generatedComicPage: true,
        load: () => load(name),
        unload: () => unload(name),
        size: getSize(name),
    }))
    book.toc = files.map(name => ({ label: name, href: name }))
    book.rendition = { layout: 'pre-paginated' }
    book.resolveHref = href => ({ index: book.sections.findIndex(s => s.id === href) })
    book.splitTOCHref = href => [href, null]
    book.getTOCFragment = doc => doc.documentElement
    book.destroy = () => {
        for (const arr of urls.values())
            for (const url of arr) URL.revokeObjectURL(url)
    }
    if (!smartSpreads) return book
    // Opt-in inspection only: one page at a time, bounded by archive metadata.
    // Malformed or unsupported images remain in their normal spread.
    return (async () => {
        let total = 0, count = 0
        for (const section of book.sections) {
            const name = section.id
            const extension = name.split('.').at(-1).toLowerCase()
            const inspect = pageDimensions[extension]
            const size = getSize(name)
            if (!inspect || !Number.isSafeInteger(size) || size <= 0 || size > 32*1024*1024) continue
            if (count >= 2048 || total + size > 256*1024*1024) break
            count++;total += size
            try {
                const blob = await loadBlob(name)
                if (!blob || blob.size > 32*1024*1024) continue
                const dimensions = await inspect(blob)
                if (dimensions?.height > 0 && dimensions.width > dimensions.height * 1.05)
                    section.pageSpread = 'center'
            } catch (e) { console.warn('Skipping unreadable comic dimension metadata', e) }
        }
        return book
    })()
}

