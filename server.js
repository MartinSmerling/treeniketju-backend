// server.js — Treeniketju API
// Kaikki data tallentuu data.json-tiedostoon (ks. db.js), joka pysyy tallessa
// palvelimen käynnistyskertojen ja laitteiden yli.

const express = require('express');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { load, persist } = require('./db');

const app = express();

// Kuvat lähetetään base64-merkkijonoina, joten sallitaan isompi payload
app.use(express.json({ limit: '10mb' }));

// Tarjoillaan frontend public-kansiosta
app.use(express.static(path.join(__dirname, 'public')));

function genToken() {
  return crypto.randomBytes(24).toString('hex');
}

// Tunnistautumisen välikerros: lukee "Authorization: Bearer <token>" -otsakkeen
function authMiddleware(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Ei kirjautunut' });
  const data = load();
  const profileId = data.sessions[token];
  if (!profileId) return res.status(401).json({ error: 'Istunto vanhentunut, kirjaudu uudelleen' });
  req.profileId = profileId;
  req.token = token;
  next();
}

// ---------- Julkinen tila (ei sisällä PIN-hasheja eikä yksityisiä muistiinpanoja) ----------
app.get('/api/state', (req, res) => {
  const data = load();
  const profiles = ['A', 'B'].map((id) => {
    const p = data.profiles[id];
    return { id: p.id, name: p.name, avatar: p.avatar, bio: p.bio, hasPin: !!p.pinHash };
  });
  res.json({ profiles, entries: data.entries });
});

// ---------- Kirjautuminen / PIN:in asettaminen ensimmäisellä kerralla ----------
app.post('/api/login', (req, res) => {
  const { profileId, pin } = req.body || {};
  if (!['A', 'B'].includes(profileId)) return res.status(400).json({ error: 'Virheellinen profiili' });
  if (!/^\d{4}$/.test(pin || '')) return res.status(400).json({ error: 'PIN on neljä numeroa' });

  const data = load();
  const profile = data.profiles[profileId];
  if (!profile.pinHash) {
    profile.pinHash = bcrypt.hashSync(pin, 10);
  } else {
    const ok = bcrypt.compareSync(pin, profile.pinHash);
    if (!ok) return res.status(401).json({ error: 'Väärä PIN' });
  }

  const token = genToken();
  data.sessions[token] = profileId;
  persist();

  res.json({
    token,
    profile: { id: profile.id, name: profile.name, avatar: profile.avatar, bio: profile.bio, note: profile.note },
  });
});

app.post('/api/logout', authMiddleware, (req, res) => {
  const data = load();
  delete data.sessions[req.token];
  persist();
  res.json({ ok: true });
});

app.post('/api/change-pin', authMiddleware, (req, res) => {
  const { currentPin, newPin } = req.body || {};
  if (!/^\d{4}$/.test(newPin || '')) return res.status(400).json({ error: 'Uusi PIN täytyy olla neljä numeroa' });
  const data = load();
  const profile = data.profiles[req.profileId];
  if (profile.pinHash) {
    const ok = bcrypt.compareSync(currentPin || '', profile.pinHash);
    if (!ok) return res.status(401).json({ error: 'Nykyinen PIN ei täsmää' });
  }
  profile.pinHash = bcrypt.hashSync(newPin, 10);
  persist();
  res.json({ ok: true });
});

// ---------- Oma profiili (nimi, avatar, bio, yksityinen muistiinpano) ----------
app.get('/api/profile/me', authMiddleware, (req, res) => {
  const data = load();
  const p = data.profiles[req.profileId];
  res.json({ id: p.id, name: p.name, avatar: p.avatar, bio: p.bio, note: p.note });
});

app.put('/api/profile/me', authMiddleware, (req, res) => {
  const data = load();
  const p = data.profiles[req.profileId];
  const { name, bio, note, avatar } = req.body || {};
  if (name !== undefined) p.name = name;
  if (bio !== undefined) p.bio = bio;
  if (note !== undefined) p.note = note;
  if (avatar !== undefined) p.avatar = avatar;
  persist();
  res.json({ ok: true });
});

// ---------- Treenimerkinnät ----------
app.post('/api/entries', authMiddleware, (req, res) => {
  const { date, person, type, duration, intensity, notes, photo } = req.body || {};
  if (!date || !person || !type) return res.status(400).json({ error: 'Puuttuvia kenttiä' });
  const data = load();
  const entry = {
    id: Date.now() + '-' + crypto.randomBytes(4).toString('hex'),
    date,
    createdAt: new Date().toISOString(),
    person,
    type,
    duration: duration || null,
    intensity: intensity || null,
    notes: notes || '',
    photo: photo || null,
  };
  data.entries.push(entry);
  persist();
  res.json(entry);
});

app.put('/api/entries/:id', authMiddleware, (req, res) => {
  const data = load();
  const existing = data.entries.find((e) => e.id === req.params.id);
  if (!existing) return res.status(404).json({ error: 'Merkintää ei löytynyt' });
  const { date, person, type, duration, intensity, notes, photo } = req.body || {};
  if (date !== undefined) existing.date = date;
  if (person !== undefined) existing.person = person;
  if (type !== undefined) existing.type = type;
  if (duration !== undefined) existing.duration = duration;
  if (intensity !== undefined) existing.intensity = intensity;
  if (notes !== undefined) existing.notes = notes;
  if (photo !== undefined) existing.photo = photo;
  persist();
  res.json({ ok: true });
});

app.delete('/api/entries/:id', authMiddleware, (req, res) => {
  const data = load();
  data.entries = data.entries.filter((e) => e.id !== req.params.id);
  persist();
  res.json({ ok: true });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Treeniketju backend käynnissä: http://localhost:${PORT}`));
