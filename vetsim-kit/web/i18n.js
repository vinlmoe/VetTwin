// Traduction de l'interface pour les captures et la diffusion hors de France : `?lang=en`.
// Le français reste la langue par défaut. La traduction se fait sur le DOM rendu (nœuds de texte
// et attributs visibles) : aucun gabarit n'est modifié, et une chaîne absente du dictionnaire
// reste en français. `DICT` : chaînes exactes ; `RULES` : motifs avec valeurs interpolées.
export const LANG = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'fr';

const DICT = {};
const RULES = [];
const SUBS = [];

/** Traduit une chaîne de texte visible ; rend `null` si rien ne s'applique. */
function one(raw) {
  const s = raw.trim();
  if (!s || !/[A-Za-zÀ-ÿ]/.test(s)) return null;
  if (DICT[s] !== undefined) return DICT[s];
  for (const [re, to] of RULES) {
    if (re.test(s)) return s.replace(re, to);
  }
  // substitutions de fragments, appliquées en série : traitent les textes composites
  let out = s;
  for (const [re, to] of SUBS) out = out.replace(re, to);
  return out === s ? null : out;
}

const ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];

/** Traduit en place le sous-arbre `root` (idempotent : une chaîne traduite n'est plus reconnue). */
export function trDom(root) {
  if (LANG !== 'en' || !root) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const todo = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = one(n.nodeValue);
    if (t !== null) todo.push([n, n.nodeValue.replace(n.nodeValue.trim(), t)]);
  }
  for (const [n, t] of todo) n.nodeValue = t;
  const els = root.querySelectorAll ? root.querySelectorAll('*') : [];
  for (const el of els) {
    for (const a of ATTRS) {
      const v = el.getAttribute && el.getAttribute(a);
      if (v) { const t = one(v); if (t !== null) el.setAttribute(a, t); }
    }
    if (el.tagName === 'OPTION' && el.label) { const t = one(el.label); if (t !== null) el.label = t; }
  }
}

/** Chaînes du dictionnaire (français → anglais) ; appelé par `lang-en.js`. */
export function addDict(d) { Object.assign(DICT, d); }
export function addRules(r) { RULES.push(...r); }
/** Substitutions de fragments, appliquées dans l'ordre à toute chaîne non reconnue. */
export function addSubs(r) { SUBS.push(...r); }
