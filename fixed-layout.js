const parseViewport = str => str
    ?.split(/[,;\s]/) // NOTE: technically, only the comma is valid
    ?.filter(x => x)
    ?.map(x => x.split('=').map(x => x.trim()))

const getViewport = (doc, viewport) => {
    // use `viewBox` for SVG
    if (doc.documentElement.localName === 'svg') {
        const [, , width, height] = doc.documentElement
            .getAttribute('viewBox')?.split(/\s/) ?? []
        return { width, height }
    }

    // get `viewport` `meta` element
    const meta = parseViewport(doc.querySelector('meta[name="viewport"]')
        ?.getAttribute('content'))
    if (meta) return Object.fromEntries(meta)

    // fallback to book's viewport
    if (typeof viewport === 'string') return parseViewport(viewport)
    if (viewport?.width && viewport.height) return viewport

    // if no viewport (possibly with image directly in spine), get image size
    const img = doc.querySelector('img')
    if (img) return { width: img.naturalWidth, height: img.naturalHeight }

    // just show *something*, i guess...
    console.warn(new Error('Missing viewport properties'))
    return { width: 1000, height: 2000 }
}

export class FixedLayout extends HTMLElement {
    static observedAttributes = ['zoom', 'fit-zoom', 'max-column-count', 'spread', 'odd-pages']
    #root = this.attachShadow({ mode: 'closed' })
    #observer = new ResizeObserver(() => this.#render())
    #spreads
    #index = -1
    #shownIndex = -1 // differs from `#index` while a spread is loading
    defaultViewport
    spread
    #oddPages
    #portrait = false
    #left
    #right
    #center
    #side
    #zoom
    #fitZoom = 1
    #gen = 0
    #pinchScale = globalThis.visualViewport?.scale ?? 1
    #pinchTimer = null
    #onPinchResize = () => {
        const scale = globalThis.visualViewport?.scale ?? 1
        if (scale === this.#pinchScale) return
        this.#pinchScale = scale
        if (this.#pinchTimer !== null) clearTimeout(this.#pinchTimer)
        this.#pinchTimer = setTimeout(() => {
            this.#pinchTimer = null
            if ([this.#left, this.#right, this.#center].some(f => f?.onZoom))
                this.#render().catch(console.error)
        }, 140)
    }
    constructor() {
        super()

        const sheet = new CSSStyleSheet()
        this.#root.adoptedStyleSheets = [sheet]
        sheet.replaceSync(`:host {
            width: 100%;
            height: 100%;
            display: flex;
            justify-content: safe center;
            align-items: center;
            overflow: auto;
            scrollbar-gutter: stable both-edges;
        }`)

        this.#oddPages = this.getAttribute('odd-pages')

        this.#observer.observe(this)
        globalThis.visualViewport?.addEventListener('resize', this.#onPinchResize)
    }
    attributeChangedCallback(name, _, value) {
        switch (name) {
            case 'zoom':
                this.#zoom = value !== 'fit-width' && value !== 'fit-page'
                    ? parseFloat(value) : value
                this.#render()
                break
            case 'fit-zoom': {
                const ratio = parseFloat(value)
                const zoom = Number.isFinite(ratio) ? Math.min(4, Math.max(0.2, ratio)) : 1
                if (zoom !== this.#fitZoom) {
                    this.#fitZoom = zoom
                    this.#render()
                }
                break
            }
            case 'max-column-count':
                this.#render()
                break
            case 'spread':
            case 'odd-pages':
                if (this.book) this.respread().catch(console.error)
                break
        }
    }
    async #createFrame({ index, src: srcOption }) {
        const srcOptionIsString = typeof srcOption === 'string'
        const src = srcOptionIsString ? srcOption : srcOption?.src
        const onZoom = srcOptionIsString ? null : srcOption?.onZoom
        const element = document.createElement('div')
        element.setAttribute('dir', 'ltr')
        element.style.position = 'relative'
        element.style.display = 'none'
        const iframe = document.createElement('iframe')
        element.append(iframe)
        Object.assign(iframe.style, {
            border: '0',
            display: 'none',
            overflow: 'hidden',
        })
        // `allow-scripts` is needed for events because of WebKit bug
        // https://bugs.webkit.org/show_bug.cgi?id=218086
        iframe.setAttribute('sandbox', 'allow-same-origin allow-scripts')
        iframe.setAttribute('scrolling', 'no')
        iframe.setAttribute('part', 'filter')
        this.#root.append(element)
        if (!src) return { index, blank: true, element, iframe, ensureReady: async () => {} }
        return new Promise(resolve => {
            iframe.addEventListener('load', async () => {
                const doc = iframe.contentDocument
                const comic = this.book?.sections[index]?.generatedComicPage === true
                // A generated comic image can be loaded but not yet decoded.
                // Scope the extra readiness step to our own comic wrappers.
                if (comic) {
                    const img = doc.querySelector('img')
                    if (img?.decode) await Promise.race([img.decode().catch(() => {}),
                        new Promise(resolve => setTimeout(resolve, 300))])
                    iframe.style.colorScheme = 'light'
                    iframe.style.opacity = '0.001'
                }
                this.dispatchEvent(new CustomEvent('load', { detail: { doc, index } }))
                const { width, height } = getViewport(doc, this.defaultViewport)
                const observer = new ResizeObserver(() => requestAnimationFrame(() => {
                    if (![this.#left, this.#right, this.#center]
                        .some(f => f?.observer === observer)) return
                    this.#render()
                }))
                const ensureReady = async frame => {
                    // fonts deferred loading can change the position
                    // of text without resizing the frame
                    await doc.fonts?.ready
                    if (![this.#left, this.#right, this.#center].includes(frame) ||
                        frame._overlayerRequested) return false
                    observer.observe(doc.body ?? doc.documentElement)
                    this.dispatchEvent(new CustomEvent('create-overlayer', {
                        detail: {
                            doc, index,
                            attach: overlayer => {
                                frame.overlayer = overlayer
                                element.append(overlayer.element)
                            },
                        },
                    }))
                    frame._overlayerRequested = true
                    return true
                }
                resolve({
                    index, element, iframe, overlayer: null,
                    width: parseFloat(width),
                    height: parseFloat(height),
                    onZoom, ensureReady,
                    observer, comic,
                })
            }, { once: true })
            iframe.src = src
        })
    }
    async #render(side = this.#side) {
        if (!side) return
        const left = this.#left ?? {}
        const right = this.#center ?? this.#right ?? {}
        const target = side === 'left' ? left : right
        const width = this.clientWidth
        const height = this.clientHeight
        const maxCols = parseInt(this.getAttribute('max-column-count'))
        const portrait = maxCols === 1
            || (this.spread !== 'both' && this.spread !== 'portrait' && height > width)
        this.#portrait = portrait
        const blankWidth = left.width ?? right.width ?? 0
        const blankHeight = left.height ?? right.height ?? 0

        const fitScale = (this.#zoom === 'fit-width'
                ? (portrait || this.#center
                    ? width / (target.width ?? blankWidth)
                    : width / ((left.width ?? blankWidth) + (right.width ?? blankWidth)))
                : (portrait || this.#center
                    ? Math.min(
                        width / (target.width ?? blankWidth),
                        height / (target.height ?? blankHeight))
                    : Math.min(
                        width / ((left.width ?? blankWidth) + (right.width ?? blankWidth)),
                        height / Math.max(
                            left.height ?? blankHeight,
                            right.height ?? blankHeight)))
            ) || 1
        // The fit ratio is independent from explicit numeric zoom, making it
        // usable when the embedding reader changes its WebView zoom/viewport.
        const scale = typeof this.#zoom === 'number' && !isNaN(this.#zoom)
            ? this.#zoom : fitScale * this.#fitZoom

        const transform = async frame => {
            let { element, iframe, overlayer, width, height, blank, onZoom } = frame
            if (!iframe) return
            const iframeScale = onZoom ? scale : 1
            Object.assign(iframe.style, {
                width: `${width * iframeScale}px`,
                height: `${height * iframeScale}px`,
                transform: onZoom ? 'none' : `scale(${scale})`,
                transformOrigin: 'top left',
                display: blank ? 'none' : 'block',
            })
            Object.assign(element.style, {
                width: `${(width ?? blankWidth) * scale}px`,
                height: `${(height ?? blankHeight) * scale}px`,
                overflow: 'hidden',
                display: 'block',
                flexShrink: '0',
                marginBlock: 'auto',
            })
            if (portrait && frame !== target) {
                element.style.display = 'none'
            }
            if (onZoom) await Promise.resolve(onZoom({ doc: frame.iframe.contentDocument, scale })).catch(console.error)
            if (frame.comic && !frame.comicPainted && element.style.display !== 'none') {
                // WebKit can present an opaque white first compositor frame
                // even after the comic iframe's load event. Give the now-sized
                // frame two paint opportunities at near-zero opacity, then reveal.
                frame.comicPaintReady ??= new Promise(resolve => requestAnimationFrame(() =>
                    requestAnimationFrame(resolve))).then(() => {
                    if (element.isConnected && [this.#left, this.#right, this.#center].includes(frame)) {
                        frame.comicPainted = true
                        iframe.style.opacity = '1'
                    }
                })
                // A background/hidden webview can throttle animation frames;
                // never block navigation indefinitely waiting for visibility.
                await Promise.race([frame.comicPaintReady, new Promise(resolve => setTimeout(resolve, 200))])
            }
            if (overlayer && frame.element.isConnected) this.#styleOverlayer(frame)
        }
        if (this.#center) {
            await transform(this.#center)
        } else {
            await Promise.all([transform(left), transform(right)])
        }
    }
    #styleOverlayer(frame) {
        const { overlayer, iframe, element } = frame
        if (!overlayer || !iframe) return
        const el = overlayer.element
        Object.assign(el.style, {
            margin: '0',
            width: iframe.style.width,
            height: iframe.style.height,
            transform: iframe.style.transform,
            transformOrigin: iframe.style.transformOrigin,
            display: iframe.style.display,
        })
        if (![element.style.display, el.style.display].includes('none')) overlayer.redraw()
    }
    async #renderPages(...pages) {
        await this.#render()
        await Promise.all(
            pages.filter(Boolean).map(async p => {
                if (await p.ensureReady(p)) this.#styleOverlayer(p)
            }))
    }
    async #showSpread({ left, right, center, side, gen, index }) {
        const old = [this.#left, this.#right, this.#center]
        const [l, r, c] = await Promise.all([
            left && this.#createFrame(left), right && this.#createFrame(right),
            center && this.#createFrame(center),
        ])
        if (gen !== this.#gen) {
            for (const f of [l, r, c]) f?.element.remove()
            return false
        }
        for (const f of old) {
            f?.observer?.disconnect()
            f?.element.remove()
        }
        this.#left = l ?? null
        this.#right = r ?? null
        this.#center = c ?? null
        this.#side = c ? 'center' : l?.blank ? 'right' : r?.blank ? 'left' : side
        this.#shownIndex = index
        await this.#renderPages(l, r, c)
        return gen === this.#gen
    }
    async #goLeft() {
        if (this.#center || this.#left?.blank) return
        if (this.#portrait && this.#left?.element?.style?.display === 'none') {
            const gen = ++this.#gen
            this.#side = 'left'
            await this.#renderPages(this.#left)
            if (gen === this.#gen) this.#reportLocation('page')
            return true
        }
    }
    async #goRight() {
        if (this.#center || this.#right?.blank) return
        if (this.#portrait && this.#right?.element?.style?.display === 'none') {
            const gen = ++this.#gen
            this.#side = 'right'
            await this.#renderPages(this.#right)
            if (gen === this.#gen) this.#reportLocation('page')
            return true
        }
    }
    #determineOddPages() {
        if (this.#oddPages !== 'recto' && this.#oddPages !== 'verso') {
            this.#oddPages = 'recto'
            const firstPageSpread = this.book.sections[0]?.pageSpread
            if (this.rtl && firstPageSpread === 'right' || !this.rtl && firstPageSpread === 'left') {
                this.#oddPages = 'verso'
            }
        }
    }
    #respread() {
        if (this.spread === 'none')
            this.#spreads = this.book.sections.map(section => ({ center: section }))
        else {
            const rtl = this.rtl
            const ltr = !this.rtl
            const oddPagesVerso = this.#oddPages === 'verso'

            //Work out first page position based on settings and epub standard assumptions
            let firstPageSpread = this.book.sections[0]?.pageSpread
                    || (ltr && oddPagesVerso || rtl && !oddPagesVerso ? 'left' : 'right')

            //Determine if the spread must be flipped (never flip based on just embedded pagination direction)
            const flipSpreads = this.#oddPages === 'recto' && (ltr && firstPageSpread === 'left' || rtl && firstPageSpread === 'right')
                    || this.#oddPages === 'verso' && (ltr && firstPageSpread === 'right' || rtl && firstPageSpread === 'left')

            this.#spreads = this.book.sections.reduce((arr, section, i) => {
                const last = arr[arr.length - 1]
                const isFirstPage = !i

                let { pageSpread } = section
                if (!pageSpread && isFirstPage) pageSpread = firstPageSpread
                if (flipSpreads) {
                    if (pageSpread === 'left') pageSpread = 'right'
                    else if (pageSpread === 'right') pageSpread = 'left'
                }

                const newSpread = () => {
                    const spread = {}
                    arr.push(spread)
                    return spread
                }

                if (pageSpread === 'center') {
                    const spread = newSpread()
                    spread.center = section
                }
                else if (pageSpread === 'left') {
                    const spread = !last || last.center || last.left || ltr ? newSpread() : last
                    spread.left = section
                }
                else if (pageSpread === 'right') {
                    const spread = !last || last.center || last.right || rtl ? newSpread() : last
                    spread.right = section
                }
                else if (ltr) {
                    if (!last || last.center || last.right) newSpread().left = section
                    else last.right = section
                }
                else {
                    if (!last || last.center || last.left) newSpread().right = section
                    else last.left = section
                }
                return arr
            }, [])
        }
    }
    open(book) {
        this.book = book
        const { rendition } = book
        this.spread = this.getAttribute('spread')
        if (!this.spread || this.spread === 'auto') this.spread = rendition?.spread
        this.defaultViewport = rendition?.viewport
        this.rtl = book.dir === 'rtl'
        this.#oddPages = this.getAttribute('odd-pages')
        this.#determineOddPages()
        this.#respread()
    }
    async respread() {
        if (!this.book) return
        const section = this.book.sections[this.index]
        const previous = { spreads: this.#spreads, shownIndex: this.#shownIndex,
            spread: this.spread, viewport: this.defaultViewport, rtl: this.rtl, oddPages: this.#oddPages }
        this.open(this.book)
        if (!section) return
        const target = this.getSpreadOf(section)
        this.#index = -1
        this.#shownIndex = -1
        if (target && await this.goToSpread(target.index, target.side, 'page')) return
        // Do not undo a later successful navigation.
        if (this.#shownIndex !== -1) return
        this.#spreads = previous.spreads
        this.#index = this.#shownIndex = previous.shownIndex
        this.spread = previous.spread
        this.defaultViewport = previous.viewport
        this.rtl = previous.rtl
        this.#oddPages = previous.oddPages
    }
    get index() {
        return (this.#center ?? (this.#side === 'left' ? this.#left : this.#right))?.index ?? -1
    }
    #reportLocation(reason) {
        this.dispatchEvent(new CustomEvent('relocate', { detail:
            { reason, range: null, index: this.index, fraction: 0, size: 1 } }))
    }
    getSpreadOf(section) {
        const spreads = this.#spreads
        for (let index = 0; index < spreads.length; index++) {
            const { left, right, center } = spreads[index]
            if (left === section) return { index, side: 'left' }
            if (right === section) return { index, side: 'right' }
            if (center === section) return { index, side: 'center' }
        }
    }
    async goToSpread(index, side, reason) {
        if (index < 0 || index > this.#spreads.length - 1) return
        if (index === this.#index) {
            const newSide = this.#center ? 'center' : this.#left?.blank ? 'right'
                : this.#right?.blank ? 'left' : side ?? this.#side
            if (index !== this.#shownIndex) return
            const changed = newSide !== this.#side
            this.#side = newSide
            const gen = ++this.#gen
            await this.#renderPages(...[this.#left, this.#right, this.#center].filter(Boolean))
            if (changed && gen === this.#gen) this.#reportLocation(reason ?? 'page')
            return
        }
        this.#index = index
        const spread = this.#spreads[index]
        const gen = ++this.#gen
        let frames, loadedLeft
        try {
            if (spread.center) {
                const index = this.book.sections.indexOf(spread.center)
                const src = await spread.center.load()
                frames = { center: { index, src } }
            } else {
                const indexL = this.book.sections.indexOf(spread.left)
                const indexR = this.book.sections.indexOf(spread.right)
                const srcL = await spread.left?.load?.()
                loadedLeft = spread.left
                const srcR = await spread.right?.load?.()
                frames = { left: { index: indexL, src: srcL }, right: { index: indexR, src: srcR }, side }
            }
        } catch (e) {
            console.warn(e)
            console.warn(new Error(`Failed to load spread ${index}`))
            if (gen === this.#gen) {
                if (index !== this.#shownIndex) loadedLeft?.unload?.()
                this.#index = this.#shownIndex
            }
            return false
        }
        if (gen !== this.#gen) return false
        if (!await this.#showSpread({ ...frames, gen, index })) return false
        if (gen === this.#gen) this.#reportLocation(reason)
        return true
    }
    async select(target) {
        await this.goTo(target)
        // TODO
    }
    async goTo(target) {
        const { book } = this
        const resolved = await target
        const section = book.sections[resolved.index]
        if (!section) return
        const { index, side } = this.getSpreadOf(section)
        await this.goToSpread(index, side, resolved.reason)
    }
    get atStart() {
        return this.#index === this.#shownIndex && this.#shownIndex === 0
            && (!this.#portrait || this.index === 0)
    }
    get atEnd() {
        return this.#index === this.#shownIndex && this.#shownIndex >= 0
            && this.#shownIndex === this.#spreads.length - 1
            && (!this.#portrait || this.index === this.book.sections.length - 1)
    }
    async next() {
        const s = await (this.rtl ? this.#goLeft() : this.#goRight())
        if (!s && this.atEnd) this.dispatchEvent(new Event("reached-end"))
        else if (!s) return await this.goToSpread(this.#index + 1, this.rtl ? 'right' : 'left', 'page')
    }
    async prev() {
        const s = await (this.rtl ? this.#goRight() : this.#goLeft())
        if (!s && this.atStart) this.dispatchEvent(new Event("reached-start"))
        else if (!s) return await this.goToSpread(this.#index - 1, this.rtl ? 'left' : 'right', 'page')
    }
    firstSection() {
        if (this.book.sections.length) return this.goTo({ index: 0 })
    }
    lastSection() {
        const index = this.book.sections.length - 1
        if (index >= 0) return this.goTo({ index })
    }
    prevSection() {
        const index = this.index - 1
        if (index >= 0 && index < this.book.sections.length) return this.goTo({ index })
    }
    nextSection() {
        const index = this.index + 1
        if (index >= 0 && index < this.book.sections.length) return this.goTo({ index })
    }
    getContents({ onlyVisible = true } = {}) {
        const pages = this.rtl ? [this.#right, this.#left, this.#center]
            : [this.#left, this.#right, this.#center]
        return pages.filter(frame => frame?.iframe && !frame.blank
            && (!onlyVisible || frame.element.style.display !== 'none'))
            .map(frame => ({ doc: frame.iframe.contentDocument, index: frame.index,
                overlayer: frame.overlayer }))
    }
    getRenderDetails() {
        return {
            leftWidth: this.#left?.element.clientWidth,
            rightWidth: this.#right?.element.clientWidth,
            centerWidth: this.#center?.element.clientWidth,
            height: this.#left?.element.clientHeight
                    || this.#right?.element.clientHeight
                    || this.#center?.element.clientHeight,
            side: this.#side
        }
    }
    destroy() {
        globalThis.visualViewport?.removeEventListener('resize', this.#onPinchResize)
        if (this.#pinchTimer !== null) clearTimeout(this.#pinchTimer)
        this.#pinchTimer = null
        for (const f of [this.#left, this.#right, this.#center]) f?.observer?.disconnect()
        ++this.#gen
        this.#observer.unobserve(this)
    }
}

customElements.define('foliate-fxl', FixedLayout)
