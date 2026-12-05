const db = require('../utils/db');
const crypto = require('crypto');

class Order {
  static create({orderNumber, customerName, customerPhone, customerEmail, totalAmount, paymentProvider}) {
    const stmt = db.prepare(`INSERT INTO orders 
      (order_number, customer_name, customer_phone, customer_email, total_amount, payment_provider, status) 
      VALUES (?,?,?,?,?,?,'PENDING')`);
    const info = stmt.run(orderNumber, customerName, customerPhone, customerEmail, totalAmount, paymentProvider);
    return this.findById(info.lastInsertRowid);
  }

  static findById(id) {
    return db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  }

  static findByOrderNumber(orderNumber) {
    return db.prepare('SELECT * FROM orders WHERE order_number = ?').get(orderNumber);
  }

  static setStatus(orderId, status) {
    const stmt = db.prepare('UPDATE orders SET status = ? WHERE id = ?');
    stmt.run(status, orderId);
  }

  static setPaymentSessionId(orderId, sessionId) {
    const stmt = db.prepare('UPDATE orders SET payment_session_id = ? WHERE id = ?');
    stmt.run(sessionId, orderId);
  }

  static all() {
    return db.prepare('SELECT * FROM orders').all();
  }
}

module.exports = Order;