const pdfjsPath = path => new URL(`vendor/pdfjs/${path}`, import.meta.url).toString()

import './vendor/pdfjs/pdf.mjs'
const pdfjsLib = globalThis.pdfjsLib
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsPath('pdf.worker.mjs')

const fetchText = async url => await (await fetch(url)).text()

// https://raw.githubusercontent.com/mozilla/pdf.js/refs/tags/v5.5.207/web/text_layer_builder.css
const textLayerBuilderCSS = await fetchText(pdfjsPath('text_layer_builder.css'))

// https://raw.githubusercontent.com/mozilla/pdf.js/refs/tags/v5.5.207/web/annotation_layer_builder.css
const annotationLayerBuilderCSS = await fetchText(pdfjsPath('annotation_layer_builder.css'))

const hideTextLayerCanvases = () => {
    // hide "offscreen" canvases appended to docuemnt when rendering text layer
    // https://github.com/mozilla/pdf.js/blob/642b9a5ae67ef642b9a8808fd9efd447e8c350e2/web/pdf_viewer.css#L51-L58
    for (const canvas of document.querySelectorAll('.hiddenCanvasElement'))
        Object.assign(canvas.style, {
            position: 'absolute',
            top: '0',
            left: '0',
            width: '0',
            height: '0',
            display: 'none',
        })
}

const render = async (page, doc, zoom) => {
    const scale = zoom * devicePixelRatio
    doc.documentElement.style.transform = `scale(${1 / devicePixelRatio})`
    doc.documentElement.style.transformOrigin = 'top left'
    doc.documentElement.style.setProperty('--scale-factor', scale)
    const viewport = page.getViewport({ scale })
    // Pinch changes visual zoom without reflowing the fixed-layout page.
    // Increase only raster resolution, not the logical text/annotation layer.
    const pinch = Math.max(1, globalThis.visualViewport?.scale || 1)
    // A real fixed reader zoom can itself exceed this raster budget on a
    // high-DPI display. Cap raster only, leaving the logical page and text
    // viewport at the requested zoom even when the boost must be below one.
    const boost = Math.min(pinch,
        Math.sqrt(16777216 / Math.max(1, viewport.width * viewport.height)),
        8192 / Math.max(1, viewport.width, viewport.height))
    const rasterViewport = boost === 1 ? viewport : page.getViewport({ scale: scale * boost })

    // the canvas must be in the `PDFDocument`'s `ownerDocument`
    // (`globalThis.document` by default); that's where the fonts are loaded
    const canvas = document.createElement('canvas')
    canvas.height = rasterViewport.height
    canvas.width = rasterViewport.width
    canvas.style.width = `${Math.floor(viewport.width)}px`
    canvas.style.height = `${Math.floor(viewport.height)}px`
    const canvasContext = canvas.getContext('2d')
    await page.render({ canvasContext, viewport: rasterViewport }).promise
    doc.querySelector('#canvas').replaceChildren(doc.adoptNode(canvas))

    if (doc._textLayer) doc._textLayer.update({ viewport })
    else {
        const container = doc.querySelector('.textLayer')
        container.replaceChildren()
        const textLayer = new pdfjsLib.TextLayer({
            textContentSource: await page.streamTextContent(),
            container, viewport,
        })
        await textLayer.render()
        doc._textLayer = textLayer

        // fix text selection
        // https://github.com/mozilla/pdf.js/blob/642b9a5ae67ef642b9a8808fd9efd447e8c350e2/web/text_layer_builder.js#L105-L107
        const endOfContent = document.createElement('div')
        endOfContent.className = 'endOfContent'
        container.append(endOfContent)
        // TODO: this only works in Firefox; see https://github.com/mozilla/pdf.js/pull/17923
        container.onpointerdown = () => container.classList.add('selecting')
        container.onpointerup = () => container.classList.remove('selecting')
    }

    hideTextLayerCanvases()

    if (doc._annotationLayer) doc._annotationLayer.update({ viewport })
    else {
        const div = doc.querySelector('.annotationLayer')
        const linkService = {
            goToDestination: () => {},
            getDestinationHash: dest => JSON.stringify(dest),
            addLinkAttributes: (link, url) => link.href = url,
        }
        const annotationLayer = new pdfjsLib.AnnotationLayer({ page, viewport, div, linkService })
        await annotationLayer.render({ annotations: await page.getAnnotations() })
        doc._annotationLayer = annotationLayer
    }
}

const pageHTML = viewport => `
        <!DOCTYPE html>
        <html>
        <meta charset="utf-8">
        <meta name="viewport" content="width=${viewport.width}, height=${viewport.height}">
        <style>
        html, body {
            margin: 0;
            padding: 0;
        }
        /*
        https://github.com/mozilla/pdf.js/commit/bd05b255fabfc313b194bfe9a17ccded4d90fb5a
        */
        :root {
          --user-unit: 1;
          --total-scale-factor: calc(var(--scale-factor) * var(--user-unit));
          --scale-round-x: 1px;
          --scale-round-y: 1px;
        }
        ${textLayerBuilderCSS}
        ${annotationLayerBuilderCSS}
        </style>
        <div id="canvas"></div>
        <div class="textLayer"></div>
        <div class="annotationLayer"></div>
    `

const renderPage = async (page, getImageBlob) => {
    const viewport = page.getViewport({ scale: 1 })
    if (getImageBlob) {
        const canvas = document.createElement('canvas')
        canvas.height = viewport.height
        canvas.width = viewport.width
        const canvasContext = canvas.getContext('2d')
        // A detached library-import WebView has no animation frames. PDF.js
        // display rendering waits for rAF; static thumbnail rendering may
        // instead use its non-rAF print intent while the document is hidden.
        // Visible covers and actual reading pages keep display intent.
        const intent = document.hidden ? 'print' : 'display'
        await page.render({ canvasContext, viewport, intent }).promise
        return new Promise(resolve => canvas.toBlob(resolve))
    }
    const src = URL.createObjectURL(new Blob([pageHTML(viewport)], { type: 'text/html' }))
    // Queue renders for a particular document, dropping stale pending zooms.
    // A concurrent first render must not create overlapping text layers.
    const requests = new WeakMap()
    const onZoom = ({ doc, scale }) => {
        const previous = requests.get(doc)
        const request = {}
        request.work = (previous?.work ?? Promise.resolve()).catch(() => {}).then(() => {
            if (requests.get(doc) === request) return render(page, doc, scale)
        })
        requests.set(doc, request)
        return request.work
    }
    return { src, onZoom }
}

export const makePDF = async file => {
    const transport = new pdfjsLib.PDFDataRangeTransport(file.size, [])
    transport.requestDataRange = (begin, end) => {
        file.slice(begin, end).arrayBuffer().then(chunk => {
            transport.onDataRange(begin, chunk)
        })
    }
    const pdf = await pdfjsLib.getDocument({
        range: transport,
        cMapUrl: pdfjsPath('cmaps/'),
        standardFontDataUrl: pdfjsPath('standard_fonts/'),
        isEvalSupported: false,
    }).promise

    const book = { rendition: { layout: 'pre-paginated' } }

    const { metadata, info } = await pdf.getMetadata() ?? {}
    // TODO: for better results, parse `metadata.getRaw()`
    const title = metadata?.get('dc:title') ?? info?.Title
    const filenameTitle = file.name?.replace(/\.pdf$/i, '') || file.name
    book.metadata = {
        title: typeof title === 'string' && !title.trim() ? filenameTitle : title || filenameTitle,
        author: metadata?.get('dc:creator') ?? info?.Author,
        contributor: metadata?.get('dc:contributor'),
        description: metadata?.get('dc:description') ?? info?.Subject,
        language: metadata?.get('dc:language'),
        publisher: metadata?.get('dc:publisher'),
        subject: metadata?.get('dc:subject'),
        identifier: metadata?.get('dc:identifier'),
        source: metadata?.get('dc:source'),
        rights: metadata?.get('dc:rights'),
    }

    // A readable PDF may contain stale or malformed outline destinations. Resolve
    // each outline once, retain its title/children, but make an unresolved row
    // non-actionable. The original null-destination guard still applies to links.
    const outlineIndices = new Map()
    const resolveDestination = async href => {
        if (typeof href !== 'string' || !href) return null
        if (outlineIndices.has(href)) return outlineIndices.get(href)
        try {
            const parsed = JSON.parse(href)
            const dest = typeof parsed === 'string' ? await pdf.getDestination(parsed) : parsed
            if (!Array.isArray(dest) || dest[0] == null) return null
            const target = dest[0]
            // PDF.js explicit destinations may identify a zero-based page index
            // or an indirect page reference. Invalid references must not abort open.
            const index = Number.isInteger(target) ? target : await pdf.getPageIndex(target)
            return Number.isInteger(index) && index >= 0 && index < pdf.numPages ? index : null
        } catch { return null }
    }
    const makeTOC = async items => {
        const toc = []
        for (const item of items) {
            const href = item.dest == null ? null : JSON.stringify(item.dest)
            const index = href ? await resolveDestination(href) : null
            if (href) outlineIndices.set(href, index)
            toc.push({
                label: item.title,
                href: index == null ? null : href,
                subitems: item.items?.length ? await makeTOC(item.items) : null,
            })
        }
        return toc
    }
    const outline = await pdf.getOutline()
    book.toc = outline ? await makeTOC(outline) : undefined

    const cache = new Map()
    book.sections = Array.from({ length: pdf.numPages }).map((_, i) => ({
        id: i,
        label: String(i + 1),
        createDocument: async () => {
            const page = await pdf.getPage(i + 1)
            const viewport = page.getViewport({ scale: 1 })
            const doc = new DOMParser().parseFromString(pageHTML(viewport), 'text/html')
            const textLayer = new pdfjsLib.TextLayer({
                textContentSource: await page.streamTextContent(),
                container: doc.querySelector('.textLayer'), viewport,
            })
            await textLayer.render()
            hideTextLayerCanvases()
            return doc
        },
        load: async () => {
            const cached = cache.get(i)
            if (cached) return cached
            const url = await renderPage(await pdf.getPage(i + 1))
            cache.set(i, url)
            return url
        },
        size: 1000,
    }))
    book.isExternal = uri => /^\w+:/i.test(uri)
    book.resolveHref = async href => {
        const index = await resolveDestination(href)
        return index == null ? null : { index }
    }
    book.splitTOCHref = async href => {
        const index = await resolveDestination(href)
        return index == null ? null : [index, null]
    }
    book.getTOCFragment = doc => doc.documentElement
    book.getCover = async () => renderPage(await pdf.getPage(1), true)
    book.destroy = () => pdf.destroy()
    return book
}
