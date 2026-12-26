// Field rules. Every rule returns null when the value is fine or { code, params } (codes, not texts:
// the page maps them to i18n keys).

export const VM_NAME_MIN = 2;
export const PASSWORD_SPECIALS = "+=._!*-";
const ALLOWED = /^[\w+=._!*-]*$/;

export function vmName(value = "") {
  if (String(value).length < VM_NAME_MIN) return { code: "vmName.min", params: { min: VM_NAME_MIN } };
  return null;
}

export function username(value = "") {
  if (String(value).length < 2) return { code: "username.required", params: {} };
  if (/[^a-zA-Z0-9]/.test(value)) return { code: "username.special", params: {} };
  return null;
}

export function hostname(value = "") {
  if (String(value).length < 3) return { code: "hostname.min", params: { min: 3 } };
  if (/[^a-zA-Z0-9]/.test(value)) return { code: "hostname.special", params: {} };
  return null;
}

// ione / proxmox: 9..32 chars of [A-Za-z0-9+=._!*-], at least one digit, the last char is alphanumeric
export function ionePassword(value = "") {
  return password(value, { digit: true });
}

// keyweb: the same plus at least one lower and one upper case letter
export function keywebPassword(value = "") {
  return password(value, { digit: true, lower: true, upper: true });
}

function password(value, { digit, lower, upper }) {
  if (value === "" || value === undefined || value === null) return { code: "password.required", params: {} };
  if (value.length < 9 || value.length > 32) return { code: "password.length", params: { min: 9, max: 32 } };
  if (!ALLOWED.test(value)) return { code: "password.chars", params: { allowed: PASSWORD_SPECIALS } };
  if (digit && !/\d/.test(value)) return { code: "password.digit", params: {} };
  if (lower && !/[a-z]/.test(value)) return { code: "password.lower", params: {} };
  if (upper && !/[A-Z]/.test(value)) return { code: "password.upper", params: {} };
  if (/[^a-zA-Z0-9]$/.test(value)) return { code: "password.lastSpecial", params: {} };
  return null;
}

// the meter score (0..4) is computed by the page; below 4 the password is weak (ione and keyweb only)
export function passwordStrength(score) {
  if (score === undefined || score === null) return null;
  return score < 4 ? { code: "password.weak", params: {} } : null;
}

export const isPasswordValid = (value, rule = ionePassword) => rule(value) === null;
