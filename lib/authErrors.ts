/** Turn Supabase / network errors into friendly messages. */
export function friendlyAuthError(error: unknown): string {
  const e = error as { code?: string; message?: string; status?: number } | null;
  const code = e?.code ?? '';
  const message = e?.message ?? '';

  switch (code) {
    case 'invalid_credentials':
      return "That email and password don't match. Please try again.";
    case 'email_not_confirmed':
      return 'Please confirm your email first. We sent you a code.';
    case 'user_already_exists':
    case 'email_exists':
      return 'An account with this email already exists. Try logging in instead.';
    case 'otp_expired':
      return 'That code is wrong or has expired. Please check it or ask for a new one.';
    case 'weak_password':
      return 'Please choose a stronger password: at least 8 characters, mixing letters and numbers.';
    case 'same_password':
      return 'Your new password must be different from your old one.';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'Too many attempts. Please wait a minute and try again.';
    case 'email_address_invalid':
      return 'Please enter a valid email address.';
    case 'signup_disabled':
      return 'New sign-ups are turned off right now.';
  }

  if (code === 'provider_disabled' || /provider is not enabled|unsupported provider/i.test(message)) {
    return "This sign-in option isn't switched on yet. Please use email for now.";
  }
  if (/unacceptable audience|audience/i.test(message)) {
    return "Sign in with Apple isn't fully set up yet (the app's ID isn't allowed). Please use email for now.";
  }
  if (/network request failed|fetch failed|failed to fetch/i.test(message)) {
    return "Can't reach the server. Please check your internet connection.";
  }
  if (/not set up yet/i.test(message)) return message;
  return 'Something went wrong. Please try again.';
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(raw: string): string | null {
  const email = raw.trim();
  if (!email) return 'Please enter your email.';
  if (!EMAIL_PATTERN.test(email)) return 'Please enter a valid email, like name@example.com.';
  return null;
}

export const MIN_PASSWORD_LENGTH = 8;

export function validateNewPassword(password: string): string | null {
  if (!password) return 'Please choose a password.';
  if (password.length < MIN_PASSWORD_LENGTH) return `Please use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Please mix letters and numbers.';
  return null;
}

export function validateCode(raw: string): string | null {
  const code = raw.trim();
  if (!code) return 'Please enter the code from the email.';
  if (!/^\d{6,10}$/.test(code)) return 'The code is the 6-digit number in the email.';
  return null;
}
