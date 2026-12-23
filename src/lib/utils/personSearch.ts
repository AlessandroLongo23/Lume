interface SearchablePerson {
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phonePrefix: string | null;
  phoneNumber: string | null;
}

/** Lowercase, without accents or apostrophes: "Nicolò D’Angelo" → "nicolo dangelo". */
const normalize = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '');

/**
 * True when every typed word appears in the text, in any order and whatever the
 * accents: "rossi mario" finds "Mario Rossi". An empty query matches everything.
 */
export function matchesWords(text: string, query: string): boolean {
  const haystack = normalize(text);
  return normalize(query).split(/\s+/).filter(Boolean).every((w) => haystack.includes(w));
}

/**
 * Search box filter for people (clients, operators). Every typed word must appear
 * in the name, surname, email or phone, in any order: "mario rossi" and
 * "rossi mario" find the same person. A phone number matches however it is spaced.
 */
export function filterPeople<T extends SearchablePerson>(people: T[], query: string): T[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return people;
  const digits = /^[+\d\s./()-]+$/.test(query) ? query.replace(/\D/g, '') : '';

  return people.filter((p) => {
    const phone = `${p.phonePrefix ?? ''}${p.phoneNumber ?? ''}`.replace(/\D/g, '');
    if (digits && phone.includes(digits)) return true;
    const text = normalize(
      [p.firstName, p.lastName, p.email, p.phonePrefix, p.phoneNumber].filter(Boolean).join(' '),
    );
    return words.every((w) => text.includes(w));
  });
}
