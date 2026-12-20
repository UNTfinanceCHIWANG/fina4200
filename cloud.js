/* Firebase sync for the FINA4200 Trading Lab.
   Data model (per class code):
     classes/{CODE}/players/{uid}   public:  nickname and performance only (what the ranking shows)
     classes/{CODE}/accounts/{uid}  private: real name, nickname and the full account (positions, trades);
                                    readable only by the student and the instructor (see firestore.rules)
   Students sign in anonymously, so nobody needs a password. The instructor signs in with Google. */
const V = '13.4.0';
const CDN = `https://www.gstatic.com/firebasejs/${V}`;
let ready = null;

export function cloudEnabled() { return !!window.FINA_CONFIG?.firebase?.apiKey; }

export function init() {
  if (!cloudEnabled()) return Promise.resolve(null);
  if (ready) return ready;
  ready = (async () => {
    const [{initializeApp}, A, F] = await Promise.all([import(`${CDN}/firebase-app.js`), import(`${CDN}/firebase-auth.js`), import(`${CDN}/firebase-firestore.js`)]);
    const app = initializeApp(window.FINA_CONFIG.firebase);
    const auth = A.getAuth(app), db = F.getFirestore(app);
    await auth.authStateReady();
    return {A, F, auth, db};
  })().catch(e => { console.warn('Class sync unavailable:', e); return null; });
  return ready;
}

async function student() {
  const c = await init(); if (!c) return null;
  if (!c.auth.currentUser) await c.A.signInAnonymously(c.auth);
  return c;
}

const cleanCode = code => String(code || 'FINA4200').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24) || 'FINA4200';

/* Save one student's account. Called (debounced) after every change in the lab. */
export async function saveAccount(S) {
  const c = await student(); if (!c) return false;
  const {F, auth, db} = c, uid = auth.currentUser.uid, code = cleanCode(S.code), sm = S.summary || {};
  const now = F.serverTimestamp();
  await Promise.all([
    F.setDoc(F.doc(db, 'classes', code, 'players', uid), {
      nick: String(S.nick || 'Guest').slice(0, 24), ret: +sm.ret || 0,
      sharpe: sm.sharpe == null ? null : +sm.sharpe, mdd: +sm.mdd || 0, asof: String(sm.date || ''), updatedAt: now}),
    F.setDoc(F.doc(db, 'classes', code, 'accounts', uid), {
      name: String(S.name || '').slice(0, 60), nick: String(S.nick || 'Guest').slice(0, 24),
      market: String(S.src || ''), state: JSON.stringify(S), updatedAt: now}),
  ]);
  return true;
}

/* Bring back this browser's account from the cloud (if local storage was cleared). */
export async function loadAccount(code) {
  const c = await student(); if (!c) return null;
  const snap = await c.F.getDoc(c.F.doc(c.db, 'classes', cleanCode(code), 'accounts', c.auth.currentUser.uid));
  return snap.exists() ? JSON.parse(snap.data().state) : null;
}

/* Public ranking for a class: nickname and performance only. */
export async function loadRanking(code) {
  const c = await student(); if (!c) return null;
  const snap = await c.F.getDocs(c.F.collection(c.db, 'classes', cleanCode(code), 'players'));
  return snap.docs.map(d => d.data()).filter(r => r.nick);
}

/* Instructor: Google sign-in and the full export. */
export async function instructorSignIn() {
  const c = await init(); if (!c) throw new Error('Firebase is not configured');
  const p = new c.A.GoogleAuthProvider();
  await c.A.signInWithPopup(c.auth, p);
  return c.auth.currentUser;
}
export async function instructorUser() { const c = await init(); return c?.auth.currentUser && !c.auth.currentUser.isAnonymous ? c.auth.currentUser : null; }
export async function signOut() { const c = await init(); if (c) await c.A.signOut(c.auth); }
export async function loadAccounts(code) {
  const c = await init(); if (!c) return [];
  const snap = await c.F.getDocs(c.F.collection(c.db, 'classes', cleanCode(code), 'accounts'));
  return snap.docs.map(d => ({uid: d.id, ...d.data(), updatedAt: d.data().updatedAt?.toDate?.().toISOString() || null}));
}
