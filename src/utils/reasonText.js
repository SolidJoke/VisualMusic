/**
 * The French reasons theory.js's getNextChordSuggestions gives, mapped to the
 * page's own words (theory.js is read, not changed).
 *
 * @param {Record<string, any>} T
 * @param {string} reason
 */
export function reasonText(T, reason) {
  const R = T.chordReasons || {};
  if (reason.startsWith("Enchaînement diatonique")) return R.diatonic ?? reason;
  const aim = /^Transformation en dominante pour viser (.+)$/.exec(reason);
  if (aim) return (R.dominantFor ?? reason).replace("{target}", aim[1]);
  if (reason.startsWith("Mouvement vers la dominante")) return R.toDominant ?? reason;
  if (reason.startsWith("Mouvement vers la relative mineure")) return R.toRelative ?? reason;
  if (reason.startsWith("Résolution naturelle")) return R.secondary ?? reason;
  return reason;
}
