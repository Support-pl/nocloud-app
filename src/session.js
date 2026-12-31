import cookies from "js-cookie";

const COOKIES_NAME = "noCloudinApp-token";
/** Kept when the account changes: what belongs to the browser, not to the account. */
const BROWSER_KEYS = ["globalConfig", "lang", "theme", "consent_decision"];

export const readToken = () => cookies.get(COOKIES_NAME);

export function saveToken(token) {
  cookies.set(COOKIES_NAME, token, { expires: new Date(Date.now() + 7776e6) });
}

/** Forgets the account signed in here and all it left in the browser. `lang` is kept if none is saved. */
export function clearSession({ lang } = {}) {
  const keep = BROWSER_KEYS.map((key) => [key, localStorage.getItem(key)]);

  localStorage.clear();
  sessionStorage.clear();
  keep.forEach(([key, value]) => {
    if (value !== null) localStorage.setItem(key, value);
  });
  if (lang && !localStorage.getItem("lang")) localStorage.setItem("lang", lang);
  cookies.remove(COOKIES_NAME);
}
