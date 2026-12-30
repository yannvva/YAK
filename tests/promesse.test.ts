import test from 'node:test'
import assert from 'node:assert/strict'
import { projectAsk, promises } from '../src/lib/promesse.ts'
test('une action annoncée sans être donnée se voit', () => {
  for (const s of ['Oui, je crée le dossier Plele avec ce que la page donne.', 'Je lance la création de la fiche projet, type site.', '### Ce que je mets dans le dossier', 'J’ai compris. Je mets à jour la fiche.']) assert.ok(promises(s), s)
  for (const s of ['Tu as 3 tâches en retard.', 'Veux-tu que je crée le dossier ?', 'Je ne crée rien sans ton accord.', 'Je ne sais pas.', 'Si je lance la vente demain, le stock tient.', 'Le client ajoute 200 €.']) assert.ok(!promises(s), s)
})
test('créer un dossier depuis une phrase', () => {
  const a = projectAsk('tu serais créée un dossier plele  a partir des elkements que tu recupere pour preconfigurer ce projet ?', 'Site : [plele.fr](https://plele.fr/), 600+ musées'); assert.equal(a?.title, 'Plele'); assert.equal(a?.set, 'type=site; site=https://plele.fr')
  assert.equal(projectAsk('crée le projet bearpop.fr')?.set, 'type=site; site=https://bearpop.fr'); assert.equal(projectAsk('Crée un projet pour VanderK')?.title, 'VanderK'); assert.equal(projectAsk('Crée un projet pour VanderK')?.set, undefined)
  for (const s of ['crée une tâche dans le dossier Plele demain', 'où en est le projet RYTU ?', 'crée un nouveau projet', 'fais le point sur le dossier du client']) assert.equal(projectAsk(s), null, s)
})
