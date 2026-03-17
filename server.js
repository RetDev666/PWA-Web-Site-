const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const multer = require('multer');
const fs = require('fs');
const http = require('http');
const { Server } = require('socket.io');
const webPush = require('web-push');

const db = require('./database');
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

// --- Web Push Setup ---
// Persistent VAPID keys: save once, reuse forever
const VAPID_FILE = path.join(__dirname, 'vapid-keys.json');
let vapidKeys;
if (fs.existsSync(VAPID_FILE)) {
    vapidKeys = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8'));
    console.log('🔑 VAPID ключі завантажено з файлу');
} else {
    vapidKeys = webPush.generateVAPIDKeys();
    fs.writeFileSync(VAPID_FILE, JSON.stringify(vapidKeys, null, 2));
    console.log('🔑 Нові VAPID ключі згенеровано та збережено');
}
webPush.setVapidDetails('mailto:admin@lapa.ua', vapidKeys.publicKey, vapidKeys.privateKey);

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'lapa_secret_key_2024_super_secure';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'lapa_refresh_secret_2024';

// Multer setup for file uploads
const uploadDir = path.join(__dirname, 'public', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => cb(null, `${uuidv4()}${path.extname(file.originalname)}`)
});
const upload = multer({
    storage, limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith('image/')) cb(null, true);
        else cb(new Error('Тільки зображення дозволені'));
    }
});

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Rate limiting
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: { error: 'Забагато спроб. Спробуйте пізніше.' } });
const apiLimiter = rateLimit({ windowMs: 1 * 60 * 1000, max: 100 });
app.use('/api/auth', authLimiter);
app.use('/api/', apiLimiter);

// ─── Auth Helpers ─────────────────────────────────────────────────────────────
function generateTokens(user) {
    const payload = { id: user.id, role: user.role, email: user.email };
    const access = jwt.sign(payload, JWT_SECRET, { expiresIn: '15m' });
    const refresh = jwt.sign({ id: user.id }, JWT_REFRESH_SECRET, { expiresIn: '7d' });
    return { access, refresh };
}

function authMiddleware(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'Необхідна авторизація' });
    try {
        req.user = jwt.verify(token, JWT_SECRET);
        next();
    } catch {
        return res.status(401).json({ error: 'Токен недійсний або прострочений' });
    }
}

function requireRole(...roles) {
    return (req, res, next) => {
        if (!roles.includes(req.user?.role)) return res.status(403).json({ error: 'Недостатньо прав доступу' });
        next();
    };
}

function logAction(userId, action, detail, ip) {
    try { db.prepare('INSERT INTO logs (id, user_id, action, detail, ip) VALUES (?,?,?,?,?)').run(uuidv4(), userId, action, detail, ip); } catch { }
}

// ─── AUTH ROUTES ──────────────────────────────────────────────────────────────
app.post('/api/auth/register', async (req, res) => {
    try {
        const { name, email, password, role, phone } = req.body;
        if (!name || !email || !password) return res.status(400).json({ error: 'Усі поля обов\'язкові' });
        if (!['user', 'volunteer'].includes(role)) return res.status(400).json({ error: 'Неприпустима роль' });
        if (password.length < 8) return res.status(400).json({ error: 'Пароль повинен містити мінімум 8 символів' });
        if (!/(?=.*[A-Z])(?=.*[0-9])/.test(password)) return res.status(400).json({ error: 'Пароль повинен містити велику літеру та цифру' });
        const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
        if (exists) return res.status(409).json({ error: 'Користувач з таким email вже існує' });
        const hash = await bcrypt.hash(password, 12);
        const id = uuidv4();
        db.prepare('INSERT INTO users (id, name, email, password, role, phone) VALUES (?,?,?,?,?,?)').run(id, name, email, hash, role, phone || null);
        const user = db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(id);
        const { access, refresh } = generateTokens(user);
        db.prepare('UPDATE users SET refresh_token = ? WHERE id = ?').run(refresh, id);
        logAction(id, 'register', `role:${role}`, req.ip);
        res.status(201).json({ user, access, refresh });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/auth/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) return res.status(400).json({ error: 'Email та пароль обов\'язкові' });
        const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
        if (!user || !user.is_active) return res.status(401).json({ error: 'Невірний email або пароль' });
        const valid = await bcrypt.compare(password, user.password);
        if (!valid) return res.status(401).json({ error: 'Невірний email або пароль' });
        const { access, refresh } = generateTokens(user);
        db.prepare('UPDATE users SET refresh_token = ?, last_login = datetime(\'now\') WHERE id = ?').run(refresh, user.id);
        logAction(user.id, 'login', null, req.ip);
        const { password: _, refresh_token: __, ...safeUser } = user;
        res.json({ user: safeUser, access, refresh });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/auth/refresh', (req, res) => {
    const { refresh } = req.body;
    if (!refresh) return res.status(401).json({ error: 'Токен оновлення відсутній' });
    try {
        const payload = jwt.verify(refresh, JWT_REFRESH_SECRET);
        const user = db.prepare('SELECT * FROM users WHERE id = ? AND refresh_token = ?').get(payload.id, refresh);
        if (!user) return res.status(401).json({ error: 'Невірний токен оновлення' });
        const tokens = generateTokens(user);
        db.prepare('UPDATE users SET refresh_token = ? WHERE id = ?').run(tokens.refresh, user.id);
        res.json(tokens);
    } catch { res.status(401).json({ error: 'Токен оновлення недійсний' }); }
});

app.post('/api/auth/logout', authMiddleware, (req, res) => {
    db.prepare('UPDATE users SET refresh_token = NULL WHERE id = ?').run(req.user.id);
    res.json({ message: 'Вихід виконано' });
});

app.get('/api/auth/me', authMiddleware, (req, res) => {
    const user = db.prepare('SELECT id, name, email, role, phone, avatar, bio, created_at, last_login FROM users WHERE id = ?').get(req.user.id);
    res.json(user);
});

// --- Web Push Subscription ---
app.get('/api/push/vapid-public-key', (req, res) => {
    res.type('text/plain');
    res.send(vapidKeys.publicKey);
});

app.post('/api/push/subscribe', authMiddleware, (req, res) => {
    const subscription = req.body;
    db.prepare('UPDATE users SET push_sub = ? WHERE id = ?').run(JSON.stringify(subscription), req.user.id);
    res.status(201).json({});
});

function sendPushToAllAdminsAndVolunteers(payload) {
    const users = db.prepare('SELECT push_sub FROM users WHERE role IN ("admin", "volunteer") AND push_sub IS NOT NULL').all();
    users.forEach(u => {
        try {
            const sub = JSON.parse(u.push_sub);
            webPush.sendNotification(sub, JSON.stringify(payload)).catch(e => {
                if (e.statusCode === 410 || e.statusCode === 404) {
                    db.prepare('UPDATE users SET push_sub = NULL WHERE push_sub = ?').run(u.push_sub);
                }
            });
        } catch (e) { }
    });
}

function sendPushToUser(userId, payload) {
    const user = db.prepare('SELECT push_sub FROM users WHERE id = ? AND push_sub IS NOT NULL').get(userId);
    if (!user || !user.push_sub) return;
    try {
        const sub = JSON.parse(user.push_sub);
        webPush.sendNotification(sub, JSON.stringify(payload)).catch(e => {
            if (e.statusCode === 410 || e.statusCode === 404) {
                db.prepare('UPDATE users SET push_sub = NULL WHERE id = ?').run(userId);
            }
        });
    } catch (e) { }
}

// ─── USERS (Admin) ────────────────────────────────────────────────────────────
app.get('/api/users', authMiddleware, requireRole('admin'), (req, res) => {
    const users = db.prepare('SELECT id, name, email, role, phone, is_active, created_at, last_login FROM users ORDER BY created_at DESC').all();
    res.json(users);
});

app.patch('/api/users/:id', authMiddleware, requireRole('admin'), (req, res) => {
    const { role, is_active } = req.body;
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
    if (!user) return res.status(404).json({ error: 'Користувача не знайдено' });
    if (role) db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, req.params.id);
    if (is_active !== undefined) db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(is_active ? 1 : 0, req.params.id);
    logAction(req.user.id, 'update_user', `target:${req.params.id}`, req.ip);
    res.json({ message: 'Оновлено' });
});

app.delete('/api/users/:id', authMiddleware, requireRole('admin'), (req, res) => {
    if (req.params.id === req.user.id) return res.status(400).json({ error: 'Не можна видалити себе' });
    db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
    logAction(req.user.id, 'delete_user', `target:${req.params.id}`, req.ip);
    res.json({ message: 'Видалено' });
});

// ─── ANIMALS ─────────────────────────────────────────────────────────────────
app.get('/api/animals', (req, res) => {
    const { species, status, search } = req.query;
    let q = 'SELECT * FROM animals WHERE 1=1';
    const params = [];
    if (species) { q += ' AND species = ?'; params.push(species); }
    if (status) { q += ' AND status = ?'; params.push(status); }
    if (search) { q += ' AND (name LIKE ? OR description LIKE ? OR location LIKE ?)'; params.push(`%${search}%`, `%${search}%`, `%${search}%`); }
    q += ' ORDER BY created_at DESC';
    res.json(db.prepare(q).all(...params));
});

app.get('/api/animals/:id', (req, res) => {
    const animal = db.prepare('SELECT * FROM animals WHERE id = ?').get(req.params.id);
    if (!animal) return res.status(404).json({ error: 'Тварину не знайдено' });
    res.json(animal);
});

app.post('/api/animals', authMiddleware, upload.single('photo'), (req, res) => {
    try {
        const { name, species, breed, age, gender, color, description, location, latitude, longitude, status } = req.body;
        if (!species) return res.status(400).json({ error: 'Вид тварини обов\'язковий' });
        const id = uuidv4();
        const photo = req.file ? `/uploads/${req.file.filename}` : null;
        const finalStatus = req.user.role === 'admin' ? (status || 'found') : 'found';
        db.prepare(`INSERT INTO animals (id,name,species,breed,age,gender,color,description,status,location,latitude,longitude,photo,reporter_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, name || null, species, breed || null, age || null, gender || null, color || null, description || null, finalStatus, location || null, latitude || null, longitude || null, photo, req.user.id);
        logAction(req.user.id, 'add_animal', `id:${id}`, req.ip);

        const animalData = db.prepare('SELECT * FROM animals WHERE id=?').get(id);
        io.emit('new_animal', animalData);

        if (finalStatus === 'sos') {
            io.emit('sos_alert', animalData);
            sendPushToAllAdminsAndVolunteers({
                title: '🚨 Новий SOS випадок!',
                body: `${species === 'dog' ? '🐶 Собака' : '🐱 Тварина'} в небезпеці: ${location || 'Невідомо'}.`,
                url: '/sos.html'
            });
        }

        res.status(201).json({ id, message: 'Тварину додано' });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.patch('/api/animals/:id', authMiddleware, requireRole('admin', 'volunteer'), upload.single('photo'), (req, res) => {
    const animal = db.prepare('SELECT * FROM animals WHERE id = ?').get(req.params.id);
    if (!animal) return res.status(404).json({ error: 'Тварину не знайдено' });
    const fields = ['name', 'species', 'breed', 'age', 'gender', 'color', 'description', 'status', 'location', 'latitude', 'longitude', 'volunteer_id'];
    const updates = [];
    const vals = [];
    for (const f of fields) {
        if (req.body[f] !== undefined) { updates.push(`${f}=?`); vals.push(req.body[f]); }
    }
    if (req.file) { updates.push('photo=?'); vals.push(`/uploads/${req.file.filename}`); }
    if (updates.length === 0) return res.status(400).json({ error: 'Немає даних для оновлення' });
    updates.push('updated_at=datetime(\'now\')');
    vals.push(req.params.id);
    db.prepare(`UPDATE animals SET ${updates.join(',')} WHERE id=?`).run(...vals);
    logAction(req.user.id, 'update_animal', `id:${req.params.id}`, req.ip);

    const updatedAnimal = db.prepare('SELECT * FROM animals WHERE id=?').get(req.params.id);
    io.emit('animal_updated', updatedAnimal);

    // Check if status newly set to SOS
    if (req.body.status === 'sos' && animal.status !== 'sos') {
        io.emit('sos_alert', updatedAnimal);
        sendPushToAllAdminsAndVolunteers({
            title: '🚨 Тварина потребує SOS!',
            body: `${updatedAnimal.name || 'Тварина'} в небезпеці (${updatedAnimal.location || 'Невідомо'}).`,
            url: '/sos.html'
        });
    }

    res.json({ message: 'Оновлено' });
});

app.delete('/api/animals/:id', authMiddleware, requireRole('admin'), (req, res) => {
    db.prepare('DELETE FROM animals WHERE id = ?').run(req.params.id);
    res.json({ message: 'Видалено' });
});

// ─── PET TINDER (MATCH) ───────────────────────────────────────────────────────
app.get('/api/match/animals', authMiddleware, (req, res) => {
    // Get animals the user hasn't liked or passed yet
    const q = `
        SELECT a.* FROM animals a 
        LEFT JOIN user_likes ul ON a.id = ul.animal_id AND ul.user_id = ?
        WHERE ul.animal_id IS NULL AND a.status IN ('found', 'in_care')
        ORDER BY RANDOM() LIMIT 10
    `;
    const animals = db.prepare(q).all(req.user.id);
    res.json(animals);
});

app.post('/api/match/swipe', authMiddleware, (req, res) => {
    const { animal_id, action } = req.body;
    if (!animal_id || !['like', 'pass'].includes(action)) return res.status(400).json({ error: 'Невірні дані' });

    try {
        db.prepare('INSERT INTO user_likes (user_id, animal_id, action) VALUES (?, ?, ?) ON CONFLICT(user_id, animal_id) DO UPDATE SET action = excluded.action')
            .run(req.user.id, animal_id, action);
        res.json({ message: 'Збережено' });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.get('/api/match/likes', authMiddleware, (req, res) => {
    const q = `
        SELECT a.* FROM animals a 
        JOIN user_likes ul ON a.id = ul.animal_id
        WHERE ul.user_id = ? AND ul.action = 'like'
        ORDER BY ul.created_at DESC
    `;
    const animals = db.prepare(q).all(req.user.id);
    res.json(animals);
});

// ─── REQUESTS ─────────────────────────────────────────────────────────────────
app.get('/api/requests', authMiddleware, (req, res) => {
    let q, rows;
    if (req.user.role === 'admin') {
        rows = db.prepare('SELECT r.*, u.name as user_name, u.email as user_email FROM requests r LEFT JOIN users u ON r.user_id=u.id ORDER BY r.created_at DESC').all();
    } else if (req.user.role === 'volunteer') {
        rows = db.prepare('SELECT r.*, u.name as user_name FROM requests r LEFT JOIN users u ON r.user_id=u.id WHERE r.status=\'pending\' OR r.volunteer_id=? ORDER BY r.created_at DESC').all(req.user.id);
    } else {
        rows = db.prepare('SELECT * FROM requests WHERE user_id = ? ORDER BY created_at DESC').all(req.user.id);
    }
    res.json(rows);
});

app.post('/api/requests', authMiddleware, (req, res) => {
    const { type, description, animal_id, contact, location } = req.body;
    if (!type || !description) return res.status(400).json({ error: 'Тип та опис обов\'язкові' });
    const id = uuidv4();
    db.prepare('INSERT INTO requests (id,type,description,user_id,animal_id,contact,location) VALUES (?,?,?,?,?,?,?)').run(id, type, description, req.user.id, animal_id || null, contact || null, location || null);
    logAction(req.user.id, 'create_request', `id:${id}`, req.ip);

    if (type === 'report') {
        sendPushToAllAdminsAndVolunteers({
            title: '📩 Нове повідомлення',
            body: 'Отримано нове повідомлення про тварину',
            url: '/dashboard-volunteer.html'
        });
    }

    res.status(201).json({ id, message: 'Запит створено' });
});

app.patch('/api/requests/:id', authMiddleware, requireRole('admin', 'volunteer'), (req, res) => {
    const { status, volunteer_id } = req.body;
    const request = db.prepare('SELECT * FROM requests WHERE id = ?').get(req.params.id);
    if (!request) return res.status(404).json({ error: 'Запит не знайдено' });
    const upd = [];
    const vals = [];
    if (status) { upd.push('status=?'); vals.push(status); }
    if (volunteer_id || req.user.role === 'volunteer') {
        upd.push('volunteer_id=?');
        vals.push(volunteer_id || req.user.id);
    }
    upd.push('updated_at=datetime(\'now\')');
    vals.push(req.params.id);
    db.prepare(`UPDATE requests SET ${upd.join(',')} WHERE id=?`).run(...vals);
    logAction(req.user.id, 'update_request', `id:${req.params.id} status:${status}`, req.ip);

    // Send notification to the user who created the request
    if (status && request.user_id) {
        const statusNames = { pending: 'Очікує', in_progress: 'Прийнято в роботу ✅', resolved: 'Вирішено ✔️', rejected: 'Відхилено ❌' };
        const notifTitle = '📋 Оновлення запиту';
        const notifMessage = `Ваш запит було оновлено: ${statusNames[status] || status}`;
        const notifType = status === 'rejected' ? 'warning' : status === 'resolved' ? 'success' : 'info';
        const notifId = uuidv4();
        db.prepare('INSERT INTO notifications (id, user_id, title, message, type) VALUES (?,?,?,?,?)')
            .run(notifId, request.user_id, notifTitle, notifMessage, notifType);
        // Emit real-time notification to the user
        io.to(`user_${request.user_id}`).emit('notification', {
            id: notifId, title: notifTitle, message: notifMessage, type: notifType, created_at: new Date().toISOString()
        });
        io.to(`user_${request.user_id}`).emit('request_updated', { id: req.params.id, status });
        // Send native Web Push notification to the user
        sendPushToUser(request.user_id, {
            title: notifTitle,
            body: notifMessage,
            url: '/dashboard-user.html'
        });
    }

    const updatedRequest = db.prepare('SELECT r.*, u.name as user_name, u.email as user_email FROM requests r LEFT JOIN users u ON r.user_id=u.id WHERE r.id=?').get(req.params.id);
    res.json({ message: 'Оновлено', request: updatedRequest });
});

// ─── STATS ────────────────────────────────────────────────────────────────────
app.get('/api/stats', (req, res) => {
    const total = db.prepare('SELECT COUNT(*) as c FROM animals').get().c;
    const adopted = db.prepare('SELECT COUNT(*) as c FROM animals WHERE status=\'adopted\'').get().c;
    const inCare = db.prepare('SELECT COUNT(*) as c FROM animals WHERE status=\'in_care\'').get().c;
    const volunteers = db.prepare('SELECT COUNT(*) as c FROM users WHERE role=\'volunteer\' AND is_active=1').get().c;
    const users = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
    const sos = db.prepare('SELECT COUNT(*) as c FROM animals WHERE status=\'sos\'').get().c;
    res.json({ total, adopted, inCare, volunteers, users, sos });
});

// ─── NOTIFICATIONS ────────────────────────────────────────────────────────────
app.get('/api/notifications', authMiddleware, (req, res) => {
    const notifs = db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 20').all(req.user.id);
    res.json(notifs);
});

app.patch('/api/notifications/:id/read', authMiddleware, (req, res) => {
    db.prepare('UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?').run(req.params.id, req.user.id);
    res.json({ message: 'ok' });
});

app.patch('/api/notifications/read-all', authMiddleware, (req, res) => {
    db.prepare('UPDATE notifications SET is_read=1 WHERE user_id=?').run(req.user.id);
    res.json({ message: 'ok' });
});

// ─── LOGS (Admin) ─────────────────────────────────────────────────────────────
app.get('/api/logs', authMiddleware, requireRole('admin'), (req, res) => {
    const logs = db.prepare('SELECT l.*, u.name as user_name FROM logs l LEFT JOIN users u ON l.user_id=u.id ORDER BY l.created_at DESC LIMIT 100').all();
    res.json(logs);
});

// ─── DONATIONS ────────────────────────────────────────────────────────────────
app.post('/api/donate', authMiddleware, (req, res) => {
    const { amount, message } = req.body;
    if (!amount || amount <= 0) return res.status(400).json({ error: 'Вкажіть суму' });
    const user = db.prepare('SELECT name, email FROM users WHERE id=?').get(req.user.id);
    db.prepare('INSERT INTO donations (id,amount,donor_name,donor_email,message,user_id) VALUES (?,?,?,?,?,?)').run(uuidv4(), amount, user.name, user.email, message || null, req.user.id);
    res.json({ message: `Дякуємо за пожертву ${amount} грн! 💙` });
});

// Fallback to index
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// WebSocket connection handling — user rooms for targeted notifications
io.on('connection', (socket) => {
    socket.on('join', (userId) => {
        if (userId) socket.join(`user_${userId}`);
    });
});

server.listen(PORT, () => {
    console.log(`\n🐾 Лапа Допомоги сервер запущено на http://localhost:${PORT}`);
    console.log(`👤 Admin: admin@lapa.ua | Admin1234!`);
});
