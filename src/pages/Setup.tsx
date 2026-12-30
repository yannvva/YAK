import { useState } from 'react'
import { ArrowRight, Check, X } from 'lucide-react'
import { newId, useApp } from '../ctx'
import { Card } from '../parts'
import { checklist } from '../lib/logic'
import { companyHint } from '../lib/hint'
import { findCompany } from '../lib/company'
import { KNOWN_COMPANY } from '../lib/known'
import type { Page, Project } from '../types'

/** Pourquoi chaque étape sert, et le mot du bouton */
const WHY: [RegExp, string, string][] = [[/adresse du site/, 'YAK le surveille et lit ses informations', 'Ajouter'], [/raccourcis/, 'Tout ouvrir depuis le bouton Lancer', 'Régler'], [/Drive/, 'Ses fichiers arrivent dans l’onglet Fichiers', 'Choisir'], [/société/, 'SIRET, TVA et Kbis prêts à copier, devis à son nom', 'Relier'], [/objectif/, 'Voir chaque mois où tu en es', 'Fixer'], [/GitHub/, 'Dernier push, tests et mises en ligne', 'Relier'], [/réseau social/, 'Abonnés gagnés et rythme de publication', 'Ajouter'], [/Stripe/, 'Tes ventes réelles, par produit', 'Relier'], [/accès/, 'Administration, hébergeur : ouverts en un clic', 'Ranger'], [/contact/, 'Clients et fournisseurs avec leur historique', 'Ajouter'], [/e-mail/, 'Trier et répondre depuis YAK', 'Relier'], [/document/, 'Contrats, factures et logos au même endroit', 'Ajouter'], [/Contrôler/, 'Légal, référencement et technique, point par point', 'Contrôler']]
export function useCompanyHint(p: Project) {
  const { data, patch, store, toast, demo } = useApp(), h = companyHint(p, data), [busy, setBusy] = useState(false)
  return { h, busy, async use() {
    if (!h) return; if (h.co) return patch('projects', p.id, { companyId: h.co.id }, `${h.co.name} reliée à ${p.name}`); if (demo) return toast('La lecture du registre marche dans ta version installée'); setBusy(true)
    // Le registre public d'abord ; à défaut, ce que le site écrit lui-même
    try { const f = await findCompany(h.siren!).then(l => l.find(x => x.siren === h.siren), () => undefined), id = newId(), known = KNOWN_COMPANY.siren === h.siren ? KNOWN_COMPANY : {}, { activity: _a, staff: _s, sites: _n, heads: _h, money: _m, marks: _k, hidden: _i, web: _w, ...co } = f ?? { name: h.name || 'Société', siren: h.siren! }; await store.save('companies', { ...known, ...Object.fromEntries(Object.entries(co).filter(x => x[1])), id, name: f?.name || h.name || 'Société', createdAt: new Date().toISOString() } as never); patch('projects', p.id, { companyId: id }, `${f?.name || h.name} ajoutée et reliée`) } catch (e) { toast((e as Error).message, true) } finally { setBusy(false) }
  } }
}
/** Ce qui manque au dossier : une seule liste, chaque ligne dit à quoi elle sert et se règle d'un clic */
export function Setup({ p, to }: { p: Project; to(x: Page | 'modifier'): void }) {
  const { data, patch } = useApp(), l = checklist(p, data), todo = l.filter(x => !x.done), n = l.length - todo.length, [all, setAll] = useState(false), c = useCompanyHint(p); if (!todo.length) return null
  // Une étape que YAK peut faire lui-même passe devant
  const rows = [...todo].sort((a, b) => +!!(c.h && /société/.test(b.text)) - +!!(c.h && /société/.test(a.text)))
  return <Card title={`Compléter ${p.name}`} span={12} action={<span className="quiet">{n} sur {l.length}</span>}><div className="meter" role="progressbar" aria-label="Dossier rempli" aria-valuemin={0} aria-valuemax={l.length} aria-valuenow={n}><i style={{ width: `${Math.max(3, n / l.length * 100)}%` }} /></div>
    <ul className="steps2">{rows.slice(0, all ? 99 : 6).map(x => { const w = WHY.find(y => y[0].test(x.text)), mine = !!c.h && /société/.test(x.text); return <li key={x.key}><span className="grow"><b>{mine ? c.h!.name || 'Relier la société' : x.text}</b><small>{mine ? c.h!.co ? 'Déjà dans tes sociétés, lue sur ce site' : `SIREN ${c.h!.siren!.replace(/(\d{3})(?=\d)/g, '$1 ')}, lu sur ce site` : w?.[1]}</small></span><button className={mine ? 'btn sm' : 'btn ghost sm'} disabled={mine && c.busy} onClick={() => mine ? void c.use() : to(x.page)}>{mine ? <><Check size={14} aria-hidden />{c.busy ? 'Lecture…' : 'C’est la bonne'}</> : <>{w?.[2] ?? 'Ouvrir'}<ArrowRight size={14} aria-hidden /></>}</button><button className="icon" aria-label={'Sans objet : ' + x.text} title="Sans objet pour ce projet" onClick={() => patch('projects', p.id, { skip: [...p.skip ?? [], x.key] }, 'Retiré de la liste')}><X size={15} /></button></li> })}</ul>{rows.length > 6 && <button className="link" onClick={() => setAll(!all)}>{all ? 'Réduire' : `Voir les ${rows.length - 6} autres`}</button>}</Card>
}
