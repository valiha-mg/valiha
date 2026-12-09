// Audio takes of the drafts, in IndexedDB: database 'valiha', object store 'takes', key the draft uid,
// value { wav: Blob, startBeat, bpm }. The learner app writes a take ("Garder ce que je viens de jouer"); the studio
// plays it with the draft ("Prise audio"). Each function rejects when IndexedDB fails (private mode, no space).
function open() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('valiha', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('takes');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function run(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('takes', mode), req = fn(tx.objectStore('takes'));
    tx.oncomplete = () => { db.close(); resolve(req.result); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
  });
}

export const getTake = (uid) => run('readonly', (s) => s.get(uid)); // The take, or undefined.
export const putTake = (uid, take) => run('readwrite', (s) => s.put(take, uid));
export const deleteTake = (uid) => run('readwrite', (s) => s.delete(uid));
