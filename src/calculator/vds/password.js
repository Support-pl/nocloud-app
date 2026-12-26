// A generated password that satisfies the rules of every provider (ione and the stricter keyweb): 14 characters,
// lower and upper case letters, a digit, a special character, the last character alphanumeric.
import { PASSWORD_SPECIALS, ionePassword, keywebPassword } from "./rules.js";

const LOWER = "abcdefghijklmnopqrstuvwxyz";
const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DIGITS = "0123456789";

export function generatePassword(random = Math.random, length = 14) {
  const pick = (chars) => chars[Math.floor(random() * chars.length)];
  const allowed = `${LOWER}${UPPER}${DIGITS}${PASSWORD_SPECIALS}`;
  let password = "";

  while (!password || ionePassword(password) || keywebPassword(password)) {
    const chars = [pick(LOWER), pick(UPPER), pick(DIGITS), pick(PASSWORD_SPECIALS)];

    while (chars.length < length - 1) chars.push(pick(allowed));
    for (let i = chars.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));

      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    password = `${chars.join("")}${pick(`${LOWER}${UPPER}${DIGITS}`)}`;
  }

  return password;
}
