import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { nextTick, ref } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import AuthModal from '../../app/components/AuthModal.vue'
import { readDigifiEntry } from '~/utils/digifiEntry'

const signUp = vi.hoisted(() => vi.fn())
const signIn = vi.hoisted(() => vi.fn())
const resetPassword = vi.hoisted(() => vi.fn())
const resendSignupConfirmation = vi.hoisted(() => vi.fn())
const signInWithGoogle = vi.hoisted(() => vi.fn())
const completeDigifiSignIn = vi.hoisted(() => vi.fn())

vi.mock('~/utils/digifiSignIn', () => ({ completeDigifiSignIn }))

vi.mock('~/composables/useAuth', () => ({
  useAuth: () => ({
    signUp,
    signIn,
    signInWithGoogle,
    user: ref({ id: 'user-1' }),
    signInWithApple: vi.fn(),
    resetPassword,
    resendSignupConfirmation,
    isLoading: ref(false),
    error: ref<string | null>(null),
  }),
}))

vi.mock('~/composables/useCapacitorPlatform', () => ({
  isCapacitorIos: () => false,
  resetIosInputZoom: vi.fn(),
}))

vi.mock('~/utils/referralCapture', () => ({
  captureReferralFromSearch: () => null,
  clearStoredReferralCode: vi.fn(),
  readStoredReferralCode: () => null,
  storeReferralCode: vi.fn(),
}))

function mountModal(
  props?: Record<string, unknown>,
  options?: { attachTo?: HTMLElement }
) {
  return mount(AuthModal, {
    props: { initialTab: 'signup', ...props },
    attachTo: options?.attachTo ?? document.body,
    global: {
      stubs: {
        Icon: true,
        LogifiAppLogo: true,
        NuxtLink: {
          props: ['to'],
          template: '<a :href="to"><slot /></a>',
        },
      },
    },
  })
}

describe('AuthModal signup validation and focus', () => {
  beforeEach(() => {
    signUp.mockReset()
    signIn.mockReset()
    resetPassword.mockReset()
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('surfaces email and 8-character password errors on submit without calling signUp', async () => {
    const wrapper = mountModal()
    const email = wrapper.get('#email')
    const password = wrapper.get('#password')

    await email.setValue('not-an-email')
    await password.setValue('abc')
    await wrapper.get('button.w-full.py-4').trigger('click')
    await flushPromises()
    await nextTick()

    expect(wrapper.get('#auth-email-error').text()).toBe('Enter a valid email address')
    expect(wrapper.get('#auth-password-error').text()).toBe(
      'Password must be at least 8 characters'
    )
    expect(email.attributes('aria-describedby')).toBe('auth-email-error')
    expect(password.attributes('aria-describedby')).toBe('auth-password-error')
    expect(email.attributes('aria-invalid')).toBe('true')
    expect(password.attributes('aria-invalid')).toBe('true')
    expect(signUp).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('shows the password rule on blur before submit', async () => {
    const wrapper = mountModal()
    const password = wrapper.get('#password')
    await password.setValue('hey')
    await password.trigger('blur')
    await nextTick()

    expect(wrapper.get('#auth-password-error').text()).toBe(
      'Password must be at least 8 characters'
    )
    expect(signUp).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('uses new-password autocomplete on sign-up and current-password on sign-in', async () => {
    const wrapper = mountModal()
    expect(wrapper.get('#password').attributes('autocomplete')).toBe('new-password')

    const signInTab = wrapper.findAll('button').find((button) => button.text() === 'Sign In')
    expect(signInTab).toBeTruthy()
    await signInTab!.trigger('click')
    await nextTick()
    expect(wrapper.get('#password').attributes('autocomplete')).toBe('current-password')
    wrapper.unmount()
  })

  it('traps focus inside the dialog and restores it on close', async () => {
    const opener = document.createElement('button')
    opener.type = 'button'
    opener.textContent = 'Add entry'
    document.body.appendChild(opener)
    opener.focus()
    expect(document.activeElement).toBe(opener)

    const wrapper = mountModal()
    await nextTick()
    await nextTick()

    const dialog = wrapper.get('[role="dialog"]').element
    expect(dialog.contains(document.activeElement)).toBe(true)

    opener.focus()
    await nextTick()
    expect(dialog.contains(document.activeElement)).toBe(true)

    wrapper.unmount()
    await nextTick()
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })

  it('calls signUp when email and password are valid', async () => {
    signUp.mockResolvedValue({ success: true, requiresEmailConfirmation: true })
    const wrapper = mountModal()
    await wrapper.get('#email').setValue('you@example.com')
    await wrapper.get('#password').setValue('secret12')
    await wrapper.get('button.w-full.py-4').trigger('click')
    await flushPromises()
    await nextTick()

    expect(signUp).toHaveBeenCalledWith('you@example.com', 'secret12')
    expect(wrapper.find('[data-testid="auth-check-inbox"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('you@example.com')
    wrapper.unmount()
  })

  it('shows check-your-email panel after forgot password send', async () => {
    resetPassword.mockResolvedValue({ success: true })
    const wrapper = mountModal({ initialTab: 'signin' })
    await wrapper.get('#email').setValue('pilot@example.com')
    const forgot = wrapper
      .findAll('button')
      .find((button) => button.text().includes('Forgot password'))
    expect(forgot).toBeTruthy()
    await forgot!.trigger('click')
    await flushPromises()
    await nextTick()

    expect(resetPassword).toHaveBeenCalledWith('pilot@example.com')
    expect(wrapper.find('[data-testid="auth-check-reset-email"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('If an account exists for')
    expect(wrapper.text()).toContain('pilot@example.com')
    expect(wrapper.text()).toContain('Back to sign in')
    wrapper.unmount()
  })

  it('shows resend guidance when sign-in reports unconfirmed email', async () => {
    signIn.mockResolvedValue({ success: false, error: 'Email not confirmed' })
    const wrapper = mountModal({ initialTab: 'signin' })
    await wrapper.get('#email').setValue('you@example.com')
    await wrapper.get('#password').setValue('secret12')
    await wrapper.get('button.w-full.py-4').trigger('click')
    await flushPromises()
    await nextTick()

    expect(wrapper.text()).toContain('Resend confirmation email')
    wrapper.unmount()
  })
})

describe('AuthModal opened from Digifi', () => {
  const DIGIFI = { brand: 'digifi', digifiReturnPath: '/digifi-scan', initialTab: 'signin' }

  beforeEach(() => {
    localStorage.clear()
    signUp.mockReset()
    signIn.mockReset()
    signInWithGoogle.mockReset().mockResolvedValue({ success: true })
    completeDigifiSignIn.mockReset().mockResolvedValue('/digifi-scan')
  })

  function clickGoogle(wrapper: ReturnType<typeof mountModal>) {
    return wrapper
      .findAll('button')
      .find((button) => button.text() === 'Continue with Google')!
      .trigger('click')
  }

  async function submit(wrapper: ReturnType<typeof mountModal>) {
    await wrapper.get('#email').setValue('you@example.com')
    await wrapper.get('#password').setValue('secret12')
    await wrapper.get('button.w-full.py-4').trigger('click')
    await flushPromises()
  }

  it('shows the Digifi logo and no Logifi branding', () => {
    const wrapper = mountModal(DIGIFI)
    expect(wrapper.get('img').attributes('alt')).toBe('Digifi')
    expect(wrapper.text()).toContain('Sign In to Digifi')
    expect(wrapper.text()).not.toContain('Logifi')
    expect(wrapper.html()).not.toContain('blue-')
    wrapper.unmount()
  })

  it('remembers the Digifi page before Google, and Logifi clears it', async () => {
    const digifi = mountModal(DIGIFI)
    await clickGoogle(digifi)
    expect(readDigifiEntry()).toBe('/digifi-scan')
    digifi.unmount()

    const logifi = mountModal({ initialTab: 'signin' })
    await clickGoogle(logifi)
    expect(readDigifiEntry()).toBeNull()
    logifi.unmount()
  })

  it('records the source before reporting success', async () => {
    signIn.mockResolvedValue({ success: true })
    const wrapper = mountModal(DIGIFI)
    await submit(wrapper)
    expect(completeDigifiSignIn).toHaveBeenCalledWith({ id: 'user-1' })
    expect(wrapper.emitted('success')).toHaveLength(1)
    wrapper.unmount()
  })

  it('marks an email signup as Digifi', async () => {
    signUp.mockResolvedValue({ success: true, requiresEmailConfirmation: true })
    const wrapper = mountModal({ ...DIGIFI, initialTab: 'signup' })
    await submit(wrapper)
    expect(signUp).toHaveBeenCalledWith('you@example.com', 'secret12', { signupSource: 'digifi' })
    expect(readDigifiEntry()).toBe('/digifi-scan')
    wrapper.unmount()
  })
})
