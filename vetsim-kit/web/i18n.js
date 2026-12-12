// Langue de l'interface de VetTwins. Le français est la langue source : les chaînes du code restent
// en français et servent de clés ; l'anglais vient des dictionnaires i18n-en-*.js.
//   t('Débit cardiaque')            chaîne fixe
//   T`Poids ${bw} kg`               gabarit : clé « Poids {} kg », traduction « Weight {} kg »
//                                   ({0}, {1}… dans la traduction pour changer l'ordre)
//   tx(texte)                       texte fourni par le moteur ou les modules (nom, libellé, message) :
//                                   recherche exacte, puis règles [expression régulière, remplacement]
// Choix de la langue : ?lang=en ou ?lang=fr dans l'adresse, sinon le dernier choix mémorisé, sinon la
// langue du navigateur (anglais si elle n'est pas le français).
import app from './i18n-en-app.js';
import anesthesia from './i18n-en-anesthesia.js';
import echo from './i18n-en-echo.js';
import misc from './i18n-en-misc.js';
import data from './i18n-en-data.js';

function detect() {
  try {
    const q = new URLSearchParams(globalThis.location ? globalThis.location.search : '').get('lang');
    if (q === 'en' || q === 'fr') { try { localStorage.setItem('vettwins.lang', q); } catch (_) { /* stockage indisponible */ } return q; }
    try { const s = localStorage.getItem('vettwins.lang'); if (s === 'en' || s === 'fr') return s; } catch (_) { /* idem */ }
    const n = (globalThis.navigator && globalThis.navigator.language) || 'fr';
    return n.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  } catch (_) { return 'fr'; }
}

export const LANG = detect();
export const EN = LANG === 'en';
/** Séparateur décimal affiché : `x.toFixed(1).replace('.', DEC)`. */
export const DEC = EN ? '.' : ',';

const DICT = Object.create(null);
const RULES = [];
for (const part of [app, anesthesia, echo, misc, data]) {
  Object.assign(DICT, part.dict || {});
  RULES.push(...(part.rules || []));
}

/** Chaînes sans traduction rencontrées en anglais (contrôle : `window.__i18nMissing`). */
export const MISSING = new Set();
if (EN) globalThis.__i18nMissing = MISSING;

const fill = (tpl, vals) => { let i = 0; return tpl.replace(/\{(\d*)\}/g, (_, n) => String(vals[n === '' ? i++ : +n])); };

/** Chaîne fixe. */
export function t(s) {
  if (!EN || s === '' || s === null || s === undefined) return s;
  const e = DICT[s];
  if (e !== undefined) return e;
  MISSING.add(s);
  return s;
}

/** Gabarit étiqueté : T`Poids ${bw} kg`. */
export function T(strings, ...vals) {
  if (!EN) return strings.reduce((a, s, i) => a + s + (i < vals.length ? String(vals[i]) : ''), '');
  const key = strings.join('{}');
  const e = DICT[key];
  if (e !== undefined) return fill(e, vals);
  MISSING.add(key);
  return strings.reduce((a, s, i) => a + s + (i < vals.length ? String(vals[i]) : ''), '');
}

/** Texte venu du moteur ou des modules. */
export function tx(s) {
  if (!EN || typeof s !== 'string' || s === '') return s;
  const e = DICT[s];
  if (e !== undefined) return e;
  for (const [re, rep] of RULES) if (re.test(s)) return s.replace(re, rep);
  MISSING.add(s);
  return s;
}

/** Change de langue en rechargeant la page (le cas affiché est conservé par l'adresse). */
export function setLang(l) {
  try { localStorage.setItem('vettwins.lang', l); } catch (_) { /* stockage indisponible */ }
  const u = new URL(globalThis.location.href);
  u.searchParams.set('lang', l);
  globalThis.location.href = u.toString();
}
