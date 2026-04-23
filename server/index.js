const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const { Sequelize, DataTypes } = require('sequelize');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });
const SECRET_KEY = "enterprise_secret";

const sequelize = new Sequelize('tracker_db', 'user', 'password', { host: 'db', dialect: 'postgres', logging: false });

// Models
const User = sequelize.define('User', {
    name: DataTypes.STRING,
    email: { type: DataTypes.STRING, unique: true },
    password: { type: DataTypes.STRING },
    role: { type: DataTypes.STRING, defaultValue: 'employee' },
    status: { type: DataTypes.STRING, defaultValue: 'pending' },
    employeeId: { type: DataTypes.STRING, defaultValue: 'TBD' },
    department: { type: DataTypes.STRING, defaultValue: 'General' },
    hourlyRate: { type: DataTypes.FLOAT, defaultValue: 0 },
    photo: DataTypes.TEXT
});

const WorkLog = sequelize.define('WorkLog', {
    date: DataTypes.STRING, clock_in: DataTypes.STRING, clock_out: DataTypes.STRING,
    is_clocked_in: { type: DataTypes.BOOLEAN, defaultValue: false },
    summary: DataTypes.TEXT, active_seconds: { type: DataTypes.INTEGER, defaultValue: 0 }
});

User.hasMany(WorkLog, { onDelete: 'CASCADE' });
WorkLog.belongsTo(User);

// Auth Middleware
const authenticate = (req, res, next) => {
    const token = req.headers['authorization'];
    if (!token) return res.status(401).json({ error: 'No token' });
    try { req.user = jwt.verify(token, SECRET_KEY); next(); } 
    catch (e) { res.status(403).json({ error: 'Invalid token' }); }
};

// Routes
app.post('/api/register', async (req, res) => {
    try {
        const { name, email, password } = req.body;
        await User.create({ name, email, password: bcrypt.hashSync(password, 10), status: 'pending' });
        res.json({ success: true, message: "Request sent to Admin." });
    } catch (e) { res.status(500).json({ error: "Email exists" }); }
});

app.post('/api/login', async (req, res) => {
    const { email, password } = req.body;
    const user = await User.findOne({ where: { email } });
    if (!user || !bcrypt.compareSync(password, user.password)) return res.status(400).json({ error: "Invalid credentials" });
    if (user.role !== 'admin' && user.status !== 'active') return res.status(403).json({ error: "Pending approval" });
    const token = jwt.sign({ id: user.id, role: user.role, name: user.name }, SECRET_KEY);
    res.json({ token, ...user.toJSON() });
});

app.get('/api/admin/users', authenticate, async (req, res) => res.json(await User.findAll()));

app.post('/api/admin/approve', authenticate, async (req, res) => {
    const user = await User.findByPk(req.body.userId);
    Object.assign(user, { status: 'active', employeeId: req.body.employeeId, department: req.body.department, hourlyRate: req.body.hourlyRate });
    await user.save(); res.json({ success: true });
});

app.get('/api/admin/user/:id', authenticate, async (req, res) => {
    const user = await User.findByPk(req.params.id);
    const logs = await WorkLog.findAll({ where: { UserId: req.params.id }, order: [['date', 'DESC']] });
    res.json({ user, logs });
});

app.put('/api/admin/user/:id', authenticate, async (req, res) => {
    const user = await User.findByPk(req.params.id);
    Object.assign(user, req.body);
    if(req.body.password) user.password = bcrypt.hashSync(req.body.password, 10);
    await user.save(); res.json({ success: true });
});

app.delete('/api/admin/user/:id', authenticate, async (req, res) => {
    await User.destroy({ where: { id: req.params.id } }); res.json({ success: true });
});

app.post('/api/attendance', authenticate, async (req, res) => {
    const date = new Date().toISOString().split('T')[0];
    const time = new Date().toLocaleTimeString('en-US', { hour12: false });
    const [log] = await WorkLog.findOrCreate({ where: { UserId: req.user.id, date } });
    if (req.body.action === 'in') { log.clock_in = time; log.is_clocked_in = true; } 
    else { log.clock_out = time; log.is_clocked_in = false; }
    await log.save(); io.emit('status_update', { userId: req.user.id, status: req.body.action === 'in' ? 'WORKING' : 'OFFLINE' });
    res.json({ success: true });
});

app.get('/api/today', authenticate, async (req, res) => {
    const log = await WorkLog.findOne({ where: { UserId: req.user.id, date: new Date().toISOString().split('T')[0] } });
    res.json(log || { is_clocked_in: false, active_seconds: 0 });
});

app.get('/api/my-logs', authenticate, async (req, res) => res.json(await WorkLog.findAll({ where: { UserId: req.user.id }, order: [['date', 'DESC']] })));

app.post('/api/report', authenticate, async (req, res) => {
    const [log] = await WorkLog.findOrCreate({ where: { UserId: req.user.id, date: req.body.date } });
    log.summary = req.body.summary; await log.save(); res.json({ success: true });
});

// Sockets
io.on('connection', (socket) => {
    socket.on('join', (id) => io.emit('status_update', { userId: id, status: 'ONLINE' }));
    socket.on('heartbeat', async ({ userId, date }) => {
        const log = await WorkLog.findOne({ where: { UserId: userId, date } });
        if(log && log.is_clocked_in) {
            await log.increment('active_seconds', { by: 5 }); await log.reload();
            io.emit('timer_update', { userId, active_seconds: log.active_seconds });
        }
    });
});

sequelize.sync({ alter: true }).then(async () => {
    const admin = await User.findOne({ where: { role: 'admin' } });
    if (!admin) await User.create({ name: 'Super Admin', email: 'admin@company.com', password: bcrypt.hashSync('admin123', 10), role: 'admin', status: 'active', employeeId: 'ADMIN-01' });
    server.listen(5001, () => console.log('Server on 5001'));
});