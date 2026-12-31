import config from "@/appconfig.js";
import { clearSession, readToken, saveToken } from "@/session.js";

/** The one-time code the chat's buttons ("Top up", "Buy a package") add to the link. */
const CODE_PARAM = "chat_code";
const TIMEOUT_MS = 8000;

/** Takes the code out of the address before the router, analytics or the history see it. */
function takeCode() {
  const url = new URL(location.href);
  const code = url.searchParams.get(CODE_PARAM);
  if (code === null) return null;

  url.searchParams.delete(CODE_PARAM);
  history.replaceState(history.state, "", url);
  return code;
}

const code = takeCode();

function accountOf(token) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).account;
  } catch {
    return undefined;
  }
}

/**
 * Signs in as the chat's user when a chat button opened this page. The chat's account replaces
 * another one signed in here: the user came to pay for the chat. A code that does not work leaves
 * everything as it was.
 */
export async function signInFromChat() {
  if (!code) return;

  try {
    const response = await fetch(
      `${config.aiChatUrl.replace(/\/+$/, "")}/api/nocloud/portal-session`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    const { token } = response.ok ? await response.json() : {};
    if (!token) return;

    const current = readToken();
    if (current && accountOf(current) !== accountOf(token)) clearSession();
    saveToken(token);
  } catch (error) {
    console.error(error);
  }
}
