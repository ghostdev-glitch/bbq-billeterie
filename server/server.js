const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config();

const db = require('./utils/db');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static frontend files
app.use(express.static(path.join(__dirname, '..', 'public')));

// Routes
const tiersRouter = require('./routes/tiers');
const ordersRouter = require('./routes/orders');
const paymentRouter = require('./routes/payment');
const ticketsRouter = require('./routes/tickets');
const adminRouter = require('./routes/admin');

app.use('/api/tiers', tiersRouter);
app.use('/api/orders', ordersRouter);
app.use('/api/webhooks', paymentRouter);
app.use('/api/tickets', ticketsRouter);
app.use('/api/admin', adminRouter);

// Clean page routes without .html extension
app.get('/scanner', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'scanner.html'));
});
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'admin.html'));
});
app.get('/ticket', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'ticket.html'));
});

// Fallback for SPA routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

async function startServer() {
  try {
    await db.init();
    console.log(`Database initialized (${db.isPostgres ? 'PostgreSQL persistent' : 'SQLite local'})`);
    app.listen(PORT, () => {
      console.log(`Server listening on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('Failed to initialize database:', err);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = { app, startServer };
