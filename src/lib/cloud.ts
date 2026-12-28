import { initializeApp } from 'firebase/app'
import { EmailAuthProvider, GoogleAuthProvider, linkWithCredential, linkWithPopup, reauthenticateWithPopup, sendPasswordResetEmail, signInWithEmailAndPassword, updatePassword, getAuth, isSignInWithEmailLink, onAuthStateChanged, sendSignInLinkToEmail, signInWithEmailLink, signInWithPopup, signOut, type User } from 'firebase/auth'
import { clearIndexedDbPersistence, collection, deleteDoc, deleteField, runTransaction, terminate, waitForPendingWrites, doc, updateDoc, initializeFirestore, onSnapshot, persistentLocalCache, persistentMultipleTabManager, setDoc, writeBatch } from 'firebase/firestore'
import { deleteObject, getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage'
import { getFunctions, httpsCallable } from 'firebase/functions'
import type { Store } from '../types.ts'

const env = import.meta.env
const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET, messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID, appId: env.VITE_FIREBASE_APP_ID,
})
const auth = getAuth(app)
const db = initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })

export const watchUser = (next: (u: User | null) => void) => onAuthStateChanged(auth, next)
export const login = () => signInWithPopup(auth, new GoogleAuthProvider())
/** Connexion par e-mail : un lien à usage unique, qui prouve que l'adresse est la tienne */
export const sendLink = (email: string) => sendSignInLinkToEmail(auth, email, { url: location.origin + '/', handleCodeInApp: true })
export const isLink = () => isSignInWithEmailLink(auth, location.href)
export async function finishLink(email: string) { await signInWithEmailLink(auth, email, location.href); history.replaceState(null, '', '/') }
export const passwordLogin = (email: string, password: string) => signInWithEmailAndPassword(auth, email, password)
export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email, { url: location.origin + '/' })
export const hasPassword = () => !!auth.currentUser?.providerData.some(p => p.providerId === 'password')
/** Ajoute ou change le mot de passe du compte déjà connecté : l'adresse reste donc vérifiée */
export async function setPassword(password: string) {
  const u = auth.currentUser!
  try { await linkWithCredential(u, EmailAuthProvider.credential(u.email!, password)) } catch (e) { if ((e as { code?: string }).code === 'auth/provider-already-linked') await updatePassword(u, password); else throw e }
  await u.reload(); await u.getIdToken(true)
}
const driveToken = (content?: boolean) => google([`https://www.googleapis.com/auth/drive.${content ? '' : 'metadata.'}readonly`])
async function google(scopes: string[]) {
  const u = auth.currentUser!, g = new GoogleAuthProvider()
  scopes.forEach(s => g.addScope(s))
  const r = await (u.providerData.some(p => p.providerId === 'google.com') ? reauthenticateWithPopup(u, g) : linkWithPopup(u, g)), t = GoogleAuthProvider.credentialFromResult(r)?.accessToken
  if (!t) throw new Error('aucun accès reçu')
  return t
}
/** Déconnecte et efface la copie locale ; refuse s'il reste des modifications non envoyées */
export async function logout() {
  const sent = await Promise.race([waitForPendingWrites(db).then(() => true), new Promise<boolean>(r => setTimeout(() => r(false), 5000))])
  if (!sent) throw new Error('Des modifications attendent encore le réseau. Reconnecte-toi à Internet avant de te déconnecter.')
  await signOut(auth); await terminate(db); await clearIndexedDbPersistence(db).catch(() => {})
  for (const k of ['yvpro-lanceur', 'yvpro-email', 'yvpro-tests']) localStorage.removeItem(k)
  location.replace('/')
}

export function cloudStore(uid: string): Store {
  const at = (c: string, id: string) => doc(db, 'users', uid, c, id)
  const store: Store = {
    driveToken, google,
    publish: (id, json) => json === null ? deleteDoc(doc(db, 'diffusion', id)) : setDoc(doc(db, 'diffusion', id), { json, uid, at: new Date().toISOString() }),
    subscribe: (c, next, fail) => onSnapshot(collection(db, 'users', uid, c), { includeMetadataChanges: c === 'meta' }, s => next(s.docs.map(d => ({ ...d.data(), id: d.id })) as any, !(s.empty && s.metadata.fromCache)), fail),
    // async : un refus immédiat de Firestore devient une erreur affichée, au lieu de se perdre
    save: async (c, item) => { await setDoc(at(c, item.id), item) },
    createVault: meta => runTransaction(db, async t => { if ((await t.get(at('meta', 'vault'))).exists()) throw new Error('Un coffre existe déjà. Recharge la page pour l’ouvrir.'); t.set(at('meta', 'vault'), meta) }),
    // Une transaction refuse de partir hors ligne, ou si un autre appareil a changé le coffre entre-temps
    rekey: (meta, secrets, was) => runTransaction(db, async t => { if ((await t.get(at('meta', 'vault'))).data()?.ct !== was) throw new Error('Le coffre a été changé sur un autre appareil. Recharge la page.'); t.set(at('meta', 'vault'), meta); secrets.forEach(s => t.set(at('secrets', s.id), s)) }).catch(e => { throw /offline|unavailable|failed-precondition/i.test(String(e?.code ?? e)) ? new Error('Il faut une connexion Internet pour changer le mot de passe maître. Rien n’a été modifié.') : e }),
    patch: async (c, id, part) => { await updateDoc(at(c, id), Object.fromEntries(Object.entries(part).map(([k, v]) => [k, v === undefined ? deleteField() : v]))) },
    async remove(items) {
      // Tous les lots partent d'un coup : hors ligne, ils sont tous mis en file
      const all: Promise<void>[] = []
      for (let i = 0; i < items.length; i += 400) { const b = writeBatch(db); items.slice(i, i + 400).forEach(([c, id]) => b.delete(at(c, id))); all.push(b.commit()) }
      await Promise.all(all)
    },
  }
  if (env.VITE_MAIL === '1') {
    const f = httpsCallable(getFunctions(app, 'europe-west1'), 'boite')
    store.mail = async q => (await f(JSON.parse(JSON.stringify(q)))).data as never // Firebase change « absent » en « null » : on retire les champs vides
  }
  if (env.VITE_FICHIERS === '1') {
    const st = getStorage(app)
    store.upload = async file => {
      const path = `users/${uid}/docs/${crypto.randomUUID()}/${file.name.replace(/[^\p{L}\p{N}._ -]/gu, '_')}`
      const r = ref(st, path)
      await uploadBytes(r, file)
      return { url: await getDownloadURL(r), path }
    }
    store.removeFile = path => deleteObject(ref(st, path))
  }
  return store
}
