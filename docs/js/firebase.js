// The real storage: Google sign-in and Cloud Firestore, under tracker/{uid}/{entries|categories|balances|boxes|moves|rules|settings}/{id}.
// The old app uses the same project, under users/. This app never touches that.
// Firestore keeps a copy on the device, so the app opens and saves without a connection and sends the changes later.
import { firebaseConfig } from '../firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';
export const configured = !!(firebaseConfig.apiKey && firebaseConfig.projectId);

export async function connect() {
  const [{ initializeApp }, A, F] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')]);
  // The name keeps the sign-in and the offline copy apart from the old app, which runs on the same site with another SDK version.
  const app = initializeApp(firebaseConfig, 'finance-tracker'), auth = A.getAuth(app);
  const db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  let uid = null;
  const ref = (col, id) => F.doc(db, 'tracker', uid, col, id);

  return {
    onUser: (cb) => A.onAuthStateChanged(auth, (user) => { uid = user?.uid ?? null; cb(user && { email: user.email }); }),
    async signIn() {
      const google = new A.GoogleAuthProvider();
      google.setCustomParameters({ prompt: 'select_account' });
      try { await A.signInWithPopup(auth, google); } catch (e) {
        if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') return A.signInWithRedirect(auth, google);
        if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') throw e;
      }
    },
    signOut: () => A.signOut(auth),
    // cb({ docs: [{id, data}], fromServer, pending }) now and after every change, here or on another device
    watch: (col, cb, onError) => F.onSnapshot(F.collection(db, 'tracker', uid, col), { includeMetadataChanges: true }, (snap) => cb({
      docs: snap.docs.map((d) => ({ id: d.id, data: d.data() })), fromServer: !snap.metadata.fromCache, pending: snap.metadata.hasPendingWrites,
    }), onError),
    // Resolves when the server has it. It is safe on the device at once. All or nothing, at most 500 writes.
    write(ops) {
      const batch = F.writeBatch(db);
      for (const o of ops) {
        if (o.do === 'set') batch.set(ref(o.col, o.id), o.data);
        else if (o.do === 'update') batch.update(ref(o.col, o.id), o.data);
        else batch.delete(ref(o.col, o.id));
      }
      return batch.commit();
    },
  };
}
