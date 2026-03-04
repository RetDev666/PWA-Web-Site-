const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');

const db = new Database(path.join(__dirname, 'lapa.db'));

// Enable WAL mode for better performance
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'volunteer', 'admin')),
    phone TEXT,
    avatar TEXT,
    bio TEXT,
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now')),
    last_login TEXT,
    refresh_token TEXT
  );

  CREATE TABLE IF NOT EXISTS animals (
    id TEXT PRIMARY KEY,
    name TEXT,
    species TEXT NOT NULL,
    breed TEXT,
    age TEXT,
    gender TEXT,
    color TEXT,
    description TEXT,
    status TEXT DEFAULT 'found' CHECK(status IN ('found', 'in_care', 'adopted', 'lost', 'sos')),
    location TEXT,
    latitude REAL,
    longitude REAL,
    photo TEXT,
    reporter_id TEXT REFERENCES users(id),
    volunteer_id TEXT REFERENCES users(id),
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS requests (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL CHECK(type IN ('report', 'adopt', 'foster', 'volunteer', 'donate')),
    description TEXT NOT NULL,
    status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'in_progress', 'resolved', 'rejected')),
    user_id TEXT REFERENCES users(id),
    animal_id TEXT REFERENCES animals(id),
    volunteer_id TEXT REFERENCES users(id),
    contact TEXT,
    location TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS donations (
    id TEXT PRIMARY KEY,
    amount REAL NOT NULL,
    currency TEXT DEFAULT 'UAH',
    donor_name TEXT,
    donor_email TEXT,
    message TEXT,
    user_id TEXT REFERENCES users(id),
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT DEFAULT 'info',
    is_read INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS logs (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    action TEXT NOT NULL,
    detail TEXT,
    ip TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS user_likes (
    user_id TEXT NOT NULL REFERENCES users(id),
    animal_id TEXT NOT NULL REFERENCES animals(id),
    action TEXT NOT NULL, -- 'like' or 'pass'
    created_at TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, animal_id)
  );

  CREATE TABLE IF NOT EXISTS user_achievements (
    user_id TEXT NOT NULL REFERENCES users(id),
    badge_id TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, badge_id)
  );
`);

// Add push_sub column safely (migration)
try { db.exec('ALTER TABLE users ADD COLUMN push_sub TEXT'); } catch (e) { }

// Seed admin account
const adminExists = db.prepare('SELECT id FROM users WHERE email = ?').get('admin@lapa.ua');
if (!adminExists) {
  const bcrypt2 = require('bcryptjs');
  const { v4: uuidv4 } = require('uuid');
  const hash = bcrypt2.hashSync('Admin1234!', 12);
  db.prepare(`INSERT INTO users (id, name, email, password, role) VALUES (?, ?, ?, ?, ?)`)
    .run(uuidv4(), 'Адміністратор', 'admin@lapa.ua', hash, 'admin');
  console.log('✅ Admin seeded: admin@lapa.ua / Admin1234!');
}

// Seed demo animals
const animalsCount = db.prepare('SELECT COUNT(*) as c FROM animals').get();
if (animalsCount.c === 0) {
  const { v4: uuidv4 } = require('uuid');
  const demoAnimals = [
    { name: 'Барсик', species: 'cat', breed: 'Дворовий', age: '2 роки', gender: 'male', color: 'рудий', status: 'in_care', location: 'Київ, Оболонь', lat: 50.5, lng: 30.5, desc: 'Ласкавий котик, знайдений під дощем. Повністю здоровий, вакцинований.' },
    { name: 'Рекс', species: 'dog', breed: 'Лабрадор', age: '1 рік', gender: 'male', color: 'чорний', status: 'found', location: 'Київ, Троєщина', lat: 50.52, lng: 30.62, desc: 'Молодий енергійний пес, знайдений без чіпа. Шукаємо господаря.' },
    { name: 'Сніжинка', species: 'cat', breed: 'Перська', age: '3 роки', gender: 'female', color: 'біла', status: 'adopted', location: 'Київ, Позняки', lat: 50.38, lng: 30.65, desc: 'Чудова кішечка знайшла нову родину! 🎉' },
    { name: 'Бублик', species: 'dog', breed: 'Такса', age: '5 років', gender: 'male', color: 'коричневий', status: 'sos', location: 'Київ, Борщагівка', lat: 50.43, lng: 30.39, desc: '⚠️ ТЕРМІНОВО! Пес потребує лікарської допомоги.' },
    { name: 'Мурка', species: 'cat', breed: 'Сіамська', age: '4 роки', gender: 'female', color: 'кремовий', status: 'in_care', location: 'Харків', lat: 49.99, lng: 36.23, desc: 'Вихована кішечка, знайдена на вулиці.' },
  ];
  const ins = db.prepare(`INSERT INTO animals (id, name, species, breed, age, gender, color, description, status, location, latitude, longitude) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const a of demoAnimals) {
    ins.run(uuidv4(), a.name, a.species, a.breed, a.age, a.gender, a.color, a.desc, a.status, a.location, a.lat, a.lng);
  }
  console.log('✅ Demo animals seeded');
}

module.exports = db;
