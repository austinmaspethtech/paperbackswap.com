// Series names as the book sources write them.
/** "Harry Potter ; 2", "Discworld #7", "Outlander (Book 3)" → { name, no }. Null when there's no name. */
export function parseSeries(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!s) return null;
  const m = s.match(/^(.*?)[\s,;:#(-]*(?:#|no\.?|number|book|bk\.?|vol\.?|volume|v\.)?\s*(\d{1,3})\)?\s*$/i);
  const name = (m ? m[1] : s).replace(/[\s,;:#(-]+$/, '').replace(/^\(|\)$/g, '').trim();
  if (!name || /^\d+$/.test(name)) return null;
  const no = m ? Number(m[2]) : null;
  return { name, no: no && no < 500 ? no : null };
}
