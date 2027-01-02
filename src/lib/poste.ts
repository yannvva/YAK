/** Sur Mac ou sur Windows : le bon fichier à ouvrir et la bonne touche à nommer */
export const MAC = /mac os|macintosh|iphone|ipad/i.test(globalThis.navigator?.userAgent ?? '')
export const LANCER = MAC ? 'lancer-yak.command' : 'lancer-yak.cmd'
export const SURVEILLER = MAC ? 'surveillance-en-ligne.command' : 'surveillance-en-ligne.cmd'
/** Touche des raccourcis : ils répondent à Ctrl comme à Commande */
export const TOUCHE = MAC ? '⌘' : 'Ctrl'
export const DOSSIER = MAC ? '/Users/moi/Sites/monprojet' : 'C:\\Sites\\monprojet'
