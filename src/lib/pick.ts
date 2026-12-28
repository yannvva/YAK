/** Note à ouvrir en arrivant sur la page Notes, demandée depuis une autre page */
export const wanted = { note: '' }
export const openNote = (id: string) => { wanted.note = id; dispatchEvent(new Event('yak-note')) }
