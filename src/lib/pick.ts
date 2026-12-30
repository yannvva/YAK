/** Note à ouvrir en arrivant sur la page Notes, demandée depuis une autre page */
export const wanted = { note: '' }
export const openNote = (id: string) => { wanted.note = id; dispatchEvent(new Event('yak-note')) }
/** Fenêtre « Lancer une procédure », ouverte depuis n'importe où */
export type Lance = { projectId?: string; proc?: string; name?: string }
export const openLaunch = (o: Lance = {}) => { dispatchEvent(new CustomEvent('yak-lance', { detail: o })) }
export const openGoal = (projectId?: string) => { dispatchEvent(new CustomEvent('yak-objectif', { detail: projectId ?? '' })) }
