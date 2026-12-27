// Saves games and streams changes to every phone.
import { firebaseConfig } from './firebase-config.js';

const CDN = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-';

async function firebaseStore() {
  const [{ initializeApp }, auth, db] = await Promise.all(
    ['app', 'auth', 'database'].map((m) => import(`${CDN}${m}.js`)));
  const app = initializeApp(firebaseConfig);
  const { user } = await auth.signInAnonymously(auth.getAuth(app));
  const database = db.getDatabase(app);
  const at = (code) => db.ref(database, `games/${code}`);
  return {
    uid: user.uid,
    timestamp: db.serverTimestamp(),
    get: async (code) => (await db.get(at(code))).val(),
    create: (code, game) => db.set(at(code), game),
    update: (code, patch) => db.update(at(code), patch),
    watch: (code, onGame, onError) => db.onValue(at(code), (s) => onGame(s.val()), onError),
    onConnection: (cb) => db.onValue(db.ref(database, '.info/connected'), (s) => cb(s.val())),
  };
}

// Used only with `npm run dev`. Each browser tab counts as a separate player.
function devStore() {
  const uid = sessionStorage.uid ||= 'u' + Math.random().toString(36).slice(2, 10);
  let online = () => {};
  const call = async (action, body) => {
    const res = await fetch(`/__dev/${action}`, { method: 'POST', body: JSON.stringify({ uid, ...body }) });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  };
  return {
    uid,
    timestamp: { '.sv': 'timestamp' },
    get: (code) => call('get', { code }),
    create: (code, value) => call('set', { code, value }),
    update: (code, patch) => call('update', { code, patch }),
    watch(code, onGame) {
      const es = new EventSource(`/__dev/watch?code=${code}`);
      es.onmessage = (e) => onGame(JSON.parse(e.data));
      es.onopen = () => online(true);
      es.onerror = () => online(false);
      return () => es.close();
    },
    onConnection: (cb) => { online = cb; cb(true); },
  };
}

export async function openStore() {
  if (firebaseConfig.apiKey) return firebaseStore();
  const dev = await fetch('/__dev/ping').then((r) => r.ok && r.text(), () => '');
  if (dev === 'bank-dev') return devStore();
  throw new Error('NOT_CONFIGURED');
}
