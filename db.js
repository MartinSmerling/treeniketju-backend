const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || __dirname;
const DATA_FILE = path.join(DATA_DIR, 'data.json');

function defaultData() {
  return {
    profiles: {
      A: { id: 'A', name: 'Sinä', pinHash: null, avatar: null, bio: '', note: '' },
      B: { id: 'B', name: 'Kaveri', pinHash: null, avatar: null, bio: '', note: '' },
    },
    entries: [],
    sessions: {},
  };
}

let cache = null;

function load() {
  if (cache) return cache;
  if (fs.existsSync(DATA_FILE)) {
    try {
      cache = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    } catch (e) {
      console.error('data.json vioittunut, aloitetaan tyhjästä:', e);
      cache = defaultData();
    }
  } else {
    cache = defaultData();
    persist();
  }
  return cache;
}

function persist() {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(cache, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}

module.exports = { load, persist };
