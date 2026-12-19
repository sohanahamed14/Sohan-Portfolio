// ============================================================
//  Contact Form → Lazy-Loaded Supabase Integration
//  Defers @supabase/supabase-js (~120 KB) until form interaction
// ============================================================

const form = document.querySelector('.contact-form')
const submitBtn = form?.querySelector('.form-submit-btn')
const btnText = submitBtn?.querySelector('span')

let supabasePromise = null

function getSupabase() {
  if (!supabasePromise) {
    supabasePromise = import('./supabase.js').then((mod) => mod.supabase)
  }
  return supabasePromise
}

if (form) {
  // Pre-warm Supabase chunk only when visitor actually focuses the contact form
  form.addEventListener(
    'focusin',
    () => {
      getSupabase()
    },
    { once: true }
  )

  form.addEventListener('submit', async (e) => {
    e.preventDefault()

    // Honeypot anti-spam check
    const trap = form.querySelector('#website')
    if (trap && trap.value.trim() !== '') {
      form.reset()
      showStatus('Message sent successfully!', 'success')
      return
    }

    const name = form.querySelector('#name').value.trim()
    const email = form.querySelector('#email').value.trim()
    const subject = form.querySelector('#subject').value.trim()
    const message = form.querySelector('#message').value.trim()

    if (!name || !email || !subject || !message) {
      showStatus('Please fill in all fields.', 'error')
      return
    }

    submitBtn.disabled = true
    const originalText = btnText.textContent
    btnText.textContent = 'Sending...'
    submitBtn.style.opacity = '0.7'

    try {
      const supabase = await getSupabase()
      const { error } = await supabase
        .from('messages')
        .insert([{ name, email, subject, message }])

      if (error) throw error

      showStatus("Message sent successfully! I'll get back to you soon.", 'success')
      form.reset()
    } catch (err) {
      console.error('Supabase Error:', err)
      showStatus('Failed to send message. Please try again or email Sohanahamed12@icloud.com directly.', 'error')
    } finally {
      submitBtn.disabled = false
      btnText.textContent = originalText
      submitBtn.style.opacity = '1'
    }
  })
}

function showStatus(message, type) {
  const existing = document.querySelector('.form-status-msg')
  if (existing) existing.remove()

  const statusEl = document.createElement('div')
  statusEl.className = `form-status-msg form-status-${type}`
  statusEl.setAttribute('role', 'status')
  statusEl.setAttribute('aria-live', 'polite')
  statusEl.textContent = message

  form.appendChild(statusEl)

  setTimeout(() => {
    statusEl.style.opacity = '0'
    setTimeout(() => statusEl.remove(), 300)
  }, 5000)
}
