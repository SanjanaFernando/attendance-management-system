/** Escapes user input for use inside a RegExp / MongoDB $regex, so it is matched literally. */
export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
