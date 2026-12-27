// A thin wrapper around IndexedDB. Everything the user types lives here, on the phone.

const NAME = 'momentum';
const VERSION = 1;
export const STORES = ['tasks', 'sessions', 'parked_thoughts'];

let opening = null;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION);
    request.onupgradeneeded = () => {
      for (const name of STORES) request.result.createObjectStore(name, { keyPath: 'id' });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => { opening = null; };
      db.onversionchange = () => { db.close(); opening = null; };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });
  return opening;
}

async function run(stores, mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(stores, mode);
    const request = work(transaction);
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}

// iPhones sometimes drop the database connection while the app is in the background.
// Reconnecting once fixes that.
async function runWithRetry(...args) {
  try {
    return await run(...args);
  } catch {
    opening = null;
    return run(...args);
  }
}

export const getAll = (store) => runWithRetry([store], 'readonly', (t) => t.objectStore(store).getAll());
export const put = (store, record) => runWithRetry([store], 'readwrite', (t) => t.objectStore(store).put(record));
export const clearAll = () => runWithRetry(STORES, 'readwrite', (t) => {
  for (const name of STORES) t.objectStore(name).clear();
});
