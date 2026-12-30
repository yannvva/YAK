import type { Project, Sync } from '../types.ts'
import { parseRepo } from './github.ts'
/** Dernière lecture GitHub et Stripe d'un projet ; une lecture d'un ancien dépôt ne compte plus */
export const ghOf = (list: Sync[], p: Project) => { const s = list.find(x => x.id === 'gh-' + p.id); return s?.github && s.github.repo.toLowerCase() === parseRepo(p.repo)?.toLowerCase() ? s : s?.error ? { ...s, github: undefined } : undefined }
export const salesOf = (l: Sync[], p: Project) => l.find(s => s.id === 'st-' + p.id)
