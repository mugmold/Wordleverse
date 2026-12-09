const suggestionLimit = 6

export function findPrefixMatches(words: readonly string[], prefix: string) {
  const matches: string[] = []
  for (const word of words) {
    if (word.startsWith(prefix)) matches.push(word)
    if (matches.length === suggestionLimit) break
  }
  return matches
}
