// Match official offence labels and bracketed offence codes.
function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim()
}
export function matchOffences(offences: string[], query: string): string[] {
  const terms = normalize(query).split(/\s+/).filter(Boolean)
  if (!terms.length) return offences
  return offences.filter(offence => {
    const searchable = normalize(offence)
    const words = searchable.split(' ')
    return terms.every(term => /^\d+$/.test(term)
      ? words.includes(term)
      : searchable.includes(term))
  })
}
