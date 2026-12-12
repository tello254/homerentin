// Public usernames appear in share links like /u/<username>, so they must be
// readable words rather than phone-number-like strings. Letters and emojis are
// allowed; digits are not.
const USERNAME_ALLOWED = /^[\p{L}\p{M}\p{Extended_Pictographic}\s._'-]+$/u;
const USERNAME_HAS_LETTER = /\p{L}/u;

export function validateUsername(value: string): string | null {
  const username = (value || '').trim();

  if (!username) return 'Username is required.';
  if (username.length < 2) return 'Username must be at least 2 characters.';
  if (username.length > 30) return 'Username must be 30 characters or fewer.';
  if (/\d/.test(username)) {
    return 'Username cannot contain numbers. Use letters or emojis instead.';
  }
  if (!USERNAME_HAS_LETTER.test(username)) {
    return 'Username must include at least one letter.';
  }
  if (!USERNAME_ALLOWED.test(username)) {
    return 'Username can only contain letters, emojis, spaces, dots, hyphens and underscores.';
  }

  return null;
}

export function isValidUsername(value: string): boolean {
  return validateUsername(value) === null;
}
