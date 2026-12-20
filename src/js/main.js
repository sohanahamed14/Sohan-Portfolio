// ============================================================
//  100-Frame Progressive WebP Scroll-Driven Background Canvas
//  + Mobile Nav, Scroll-Spy, Scroll Progress, Reveal & UX
// ============================================================

const TOTAL_FRAMES = 100
const FRAME_PATH = (index) => `/frames/frame_${String(index).padStart(3, '0')}.webp`

const canvas = document.getElementById('hero-canvas')
const ctx = canvas?.getContext('2d', { alpha: false })

const images = new Array(TOTAL_FRAMES).fill(null)
let currentFrame = 0
let targetFrame = 0
let rafId = null
let lastRenderedIdx = -1

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection
const saveData = Boolean(conn?.saveData) || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g'
const isConstrainedDevice =
  window.innerWidth <= 768 ||
  (navigator.deviceMemory && navigator.deviceMemory <= 4) ||
  conn?.effectiveType === '3g'

// ── Canvas Resize ──────────────────────────────────────────

function resizeCanvas() {
  if (!canvas || !ctx) return
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
  const nextW = Math.round(canvas.clientWidth * dpr)
  const nextH = Math.round(canvas.clientHeight * dpr)
  if (canvas.width === nextW && canvas.height === nextH) return
  canvas.width = nextW
  canvas.height = nextH
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  lastRenderedIdx = -1
  render(true)
}

function getBestFrame(index) {
  const safe = Math.min(TOTAL_FRAMES - 1, Math.max(0, index))
  if (images[safe]?.complete && images[safe].naturalWidth > 0) return { img: images[safe], idx: safe }

  for (let offset = 1; offset < TOTAL_FRAMES; offset++) {
    const prev = safe - offset
    if (prev >= 0 && images[prev]?.complete && images[prev].naturalWidth > 0) {
      return { img: images[prev], idx: prev }
    }
    const next = safe + offset
    if (next < TOTAL_FRAMES && images[next]?.complete && images[next].naturalWidth > 0) {
      return { img: images[next], idx: next }
    }
  }
  return null
}

function render(force = false) {
  if (!canvas || !ctx) return
  const wanted = Math.min(TOTAL_FRAMES - 1, Math.max(0, Math.round(currentFrame)))
  const best = getBestFrame(wanted)
  if (!best) return
  if (!force && best.idx === lastRenderedIdx) return
  lastRenderedIdx = best.idx

  const { img } = best
  const cw = canvas.width
  const ch = canvas.height
  const iw = img.naturalWidth
  const ih = img.naturalHeight

  const scale = Math.max(cw / iw, ch / ih)
  const dw = iw * scale
  const dh = ih * scale
  const dx = (cw - dw) / 2
  const dy = (ch - dh) / 2

  ctx.drawImage(img, 0, 0, iw, ih, dx, dy, dw, dh)
}

// ── On-demand animation loop (0% CPU when idle) ────────────

function startLoop() {
  if (rafId !== null) return
  rafId = requestAnimationFrame(stepAnimation)
}

function stepAnimation() {
  const diff = targetFrame - currentFrame
  if (Math.abs(diff) > 0.03) {
    currentFrame += diff * 0.14
    render()
    rafId = requestAnimationFrame(stepAnimation)
  } else {
    currentFrame = targetFrame
    render()
    rafId = null
  }
}

// ── Scroll Tracking (Frame + Progress Bar + Back-to-Top) ───

const scrollProgressEl = document.getElementById('scroll-progress')
const backToTopBtn = document.getElementById('back-to-top')

function onScroll() {
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight
  const scrollY = window.scrollY
  const fraction = maxScroll > 0 ? Math.min(1, Math.max(0, scrollY / maxScroll)) : 0

  if (scrollProgressEl) {
    scrollProgressEl.style.transform = `scaleX(${fraction})`
  }
  if (backToTopBtn) {
    backToTopBtn.classList.toggle('visible', scrollY > 500)
  }

  if (!prefersReducedMotion && !saveData) {
    targetFrame = fraction * (TOTAL_FRAMES - 1)
    startLoop()
  }
}

// ── Progressive Wave Frame Loader ──────────────────────────

function loadSingleFrame(idx, highPriority = false) {
  return new Promise((resolve) => {
    if (images[idx]) {
      resolve()
      return
    }
    const img = new Image()
    img.decoding = 'async'
    if (highPriority && 'fetchPriority' in img) {
      img.fetchPriority = 'high'
    }
    img.onload = () => {
      images[idx] = img
      const currentIdx = Math.round(currentFrame)
      if (idx === 0 || Math.abs(idx - currentIdx) <= 2) {
        render(true)
      }
      resolve()
    }
    img.onerror = () => resolve()
    img.src = FRAME_PATH(idx + 1)
  })
}

function buildWaveQueue() {
  const seen = new Set([0])
  const queue = []
  const addStride = (stride) => {
    for (let i = 0; i < TOTAL_FRAMES; i += stride) {
      if (!seen.has(i)) {
        seen.add(i)
        queue.push(i)
      }
    }
    if (!seen.has(TOTAL_FRAMES - 1)) {
      seen.add(TOTAL_FRAMES - 1)
      queue.push(TOTAL_FRAMES - 1)
    }
  }

  // Coarse keyframes first so scrubbing works smoothly almost immediately
  addStride(10)
  addStride(4)
  addStride(2)
  // On mobile/low-memory/3G, 50 frames saves half the RAM & bandwidth while staying smooth
  if (!isConstrainedDevice) {
    addStride(1)
  }
  return queue
}

async function runProgressivePreload() {
  // Always load frame 0 first at highest priority for instant hero paint
  await loadSingleFrame(0, true)

  // Honor reduced motion or Save-Data: keep hero crisp with just 1 frame (~29 KB)
  if (prefersReducedMotion || saveData) return

  const startWaves = () => {
    const queue = buildWaveQueue()
    const concurrency = isConstrainedDevice ? 3 : 4
    let cursor = 0

    const worker = async () => {
      while (cursor < queue.length) {
        const idx = queue[cursor++]
        await loadSingleFrame(idx)
      }
    }

    for (let w = 0; w < concurrency; w++) {
      worker()
    }
  }

  const scheduleWaves = () => {
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(startWaves, { timeout: 600 })
    } else {
      setTimeout(startWaves, 200)
    }
  }

  if (document.readyState === 'complete') {
    scheduleWaves()
  } else {
    window.addEventListener('load', scheduleWaves, { once: true })
  }
}

// ── Mobile Navigation Drawer ───────────────────────────────

function initMobileMenu() {
  const menuBtn = document.getElementById('mobile-menu-btn')
  const drawer = document.getElementById('mobile-drawer')
  if (!menuBtn || !drawer) return

  const setOpen = (open) => {
    menuBtn.setAttribute('aria-expanded', String(open))
    drawer.classList.toggle('open', open)
    drawer.setAttribute('aria-hidden', String(!open))
    document.body.classList.toggle('nav-open', open)
  }

  menuBtn.addEventListener('click', () => {
    const isOpen = menuBtn.getAttribute('aria-expanded') === 'true'
    setOpen(!isOpen)
  })

  drawer.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => setOpen(false))
  })

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawer.classList.contains('open')) {
      setOpen(false)
      menuBtn.focus()
    }
  })
}

// ── Active Nav Scroll-Spy & Reveal Animations ──────────────

function initObservers() {
  const sections = document.querySelectorAll('section[id]')
  const navLinks = document.querySelectorAll('.nav-links a[href^="#"]')

  if (sections.length && navLinks.length && 'IntersectionObserver' in window) {
    const spyObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return
          const id = entry.target.id
          navLinks.forEach((link) => {
            link.classList.toggle('active', link.getAttribute('href') === `#${id}`)
          })
        })
      },
      { rootMargin: '-40% 0px -50% 0px' }
    )
    sections.forEach((sec) => spyObserver.observe(sec))
  }

  const revealEls = document.querySelectorAll('.reveal')
  if (!revealEls.length) return

  if (prefersReducedMotion || !('IntersectionObserver' in window)) {
    revealEls.forEach((el) => el.classList.add('is-visible'))
    return
  }

  const revealObserver = new IntersectionObserver(
    (entries, obs) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return
        entry.target.classList.add('is-visible')
        obs.unobserve(entry.target)
      })
    },
    { threshold: 0.08, rootMargin: '0px 0px -40px 0px' }
  )
  revealEls.forEach((el) => revealObserver.observe(el))
}

// ── Copy Email Helper & Back-to-Top ────────────────────────

function initUtilities() {
  document.querySelectorAll('[data-copy], #copy-email-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const value = btn.dataset.copy || btn.dataset.email
      if (!value) return
      try {
        await navigator.clipboard.writeText(value)
        const label = btn.querySelector('.copy-label')
        if (label) {
          label.textContent = 'Copied!'
          clearTimeout(btn._copyTimer)
          btn._copyTimer = setTimeout(() => {
            label.textContent = 'Copy'
          }, 2000)
        }
      } catch {
        if (value.includes('@')) {
          window.location.href = `mailto:${value}`
        } else if (value.startsWith('+')) {
          window.location.href = `tel:${value.replace(/\s+/g, '')}`
        }
      }
    })
  })

  if (backToTopBtn) {
    backToTopBtn.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' })
    })
  }
}

// ── Boot ───────────────────────────────────────────────────

if (canvas && ctx) {
  resizeCanvas()
  let resizeTimer = null
  const scheduleResize = () => {
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(resizeCanvas, 80)
  }
  window.addEventListener('resize', scheduleResize, { passive: true })
  window.addEventListener('orientationchange', scheduleResize, { passive: true })
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', scheduleResize, { passive: true })
  }

  onScroll()
  currentFrame = targetFrame
  runProgressivePreload()
}

window.addEventListener('scroll', onScroll, { passive: true })
initMobileMenu()
initObservers()
initUtilities()
