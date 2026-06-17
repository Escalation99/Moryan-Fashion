const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const bcrypt = require('bcryptjs');

// Tentukan path file database SQLite (dapat dikonfigurasi melalui env DB_PATH untuk production persistent disk)
const dbPath = process.env.DB_PATH 
  ? path.resolve(process.env.DB_PATH) 
  : path.resolve(__dirname, 'moryan.db');

const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Gagal menghubungkan ke database SQLite:', err.message);
  } else {
    console.log('Terhubung ke database SQLite di:', dbPath);
  }
});

// Helper untuk menjalankan query SQL menggunakan async/await
const dbRun = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
};

const dbAll = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
};

const dbGet = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
};

// Inisialisasi Tabel Database
async function initDatabase() {
  try {
    // 1. Tabel Users (Sistem Multi-User)
    await dbRun(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('owner', 'employee')),
        fullname TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 2. Tabel Products (Modul Stok)
    await dbRun(`
      CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sku TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL CHECK(category IN ('atasan', 'celana', 'dress', 'oneset', 'lainnya')),
        cost_price REAL NOT NULL,
        sell_price REAL NOT NULL,
        stock INTEGER NOT NULL DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 3. Tabel Sales (Modul Input Penjualan)
    await dbRun(`
      CREATE TABLE IF NOT EXISTS sales (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL,
        quantity INTEGER NOT NULL,
        sell_price REAL NOT NULL,
        sale_date TEXT NOT NULL, -- format 'YYYY-MM-DD'
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
      )
    `);

    // 4. Tabel Stock Transactions (Untuk mencatat riwayat restock / stok masuk untuk pengeluaran bulanan)
    await dbRun(`
      CREATE TABLE IF NOT EXISTS stock_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('IN', 'OUT')),
        quantity INTEGER NOT NULL,
        price REAL NOT NULL, -- Harga modal untuk IN, harga jual untuk OUT
        notes TEXT,
        transaction_date TEXT NOT NULL, -- format 'YYYY-MM-DD'
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
      )
    `);

    console.log('Skema database berhasil diverifikasi/dibuat.');

    // Seed data default jika data kosong
    await seedDefaultData();

  } catch (error) {
    console.error('Error saat inisialisasi database:', error);
  }
}

// Seed Data Default
async function seedDefaultData() {
  // 1. Seed Users
  const userCount = await dbGet('SELECT COUNT(*) as count FROM users');
  if (userCount.count === 0) {
    console.log('Menyemai data user default...');
    const ownerHash = await bcrypt.hash('owner123', 10);
    const employeeHash = await bcrypt.hash('karyawan123', 10);

    await dbRun(
      'INSERT INTO users (username, password_hash, role, fullname) VALUES (?, ?, ?, ?)',
      ['owner', ownerHash, 'owner', 'Owner Moryan']
    );
    await dbRun(
      'INSERT INTO users (username, password_hash, role, fullname) VALUES (?, ?, ?, ?)',
      ['karyawan', employeeHash, 'employee', 'Karyawan Moryan']
    );
    console.log('User default (owner & karyawan) berhasil dibuat.');
  }

  // 2. Seed Products (jika kosong)
  const productCount = await dbGet('SELECT COUNT(*) as count FROM products');
  if (productCount.count === 0) {
    console.log('Menyemai data produk default...');
    
    const sampleProducts = [
      { sku: 'MRY-0001', name: 'Zia Blouse Soft Rose', category: 'atasan', cost_price: 65000, sell_price: 110000, stock: 24 },
      { sku: 'MRY-0002', name: 'Linen Wide Pants Beige', category: 'celana', cost_price: 85000, sell_price: 145000, stock: 15 },
      { sku: 'MRY-0003', name: 'Aeryn Floral Midi Dress', category: 'dress', cost_price: 120000, sell_price: 210000, stock: 10 },
      { sku: 'MRY-0004', name: 'Kala Knit One-set Oatmeal', category: 'oneset', cost_price: 110000, sell_price: 189000, stock: 8 },
      { sku: 'MRY-0005', name: 'Moryan Pleated Skirt Charcoal', category: 'celana', cost_price: 75000, sell_price: 130000, stock: 18 }
    ];

    const todayStr = new Date().toISOString().split('T')[0]; // Format YYYY-MM-DD
    // Dapatkan awal bulan berjalan untuk simulasi pengeluaran bulan ini
    const dateParts = todayStr.split('-');
    const baseMonthDate = `${dateParts[0]}-${dateParts[1]}-02`; // Contoh: 2026-06-02

    for (const prod of sampleProducts) {
      // Masukkan ke tabel products
      const result = await dbRun(
        'INSERT INTO products (sku, name, category, cost_price, sell_price, stock) VALUES (?, ?, ?, ?, ?, ?)',
        [prod.sku, prod.name, prod.category, prod.cost_price, prod.sell_price, prod.stock]
      );
      
      const productId = result.lastID;

      // Catat sebagai transaksi masuk (IN) untuk mensimulasikan Pengeluaran Bulanan
      // Jumlah total stok awal dimasukkan sebagai transaksi masuk di bulan berjalan
      await dbRun(
        'INSERT INTO stock_transactions (product_id, type, quantity, price, notes, transaction_date) VALUES (?, ?, ?, ?, ?, ?)',
        [productId, 'IN', prod.stock, prod.cost_price, 'Stok Awal Seeder', baseMonthDate]
      );
    }
    console.log('Produk default berhasil dibuat.');

    // 3. Seed Sales (Mensimulasikan penjualan di bulan berjalan)
    const salesCount = await dbGet('SELECT COUNT(*) as count FROM sales');
    if (salesCount.count === 0) {
      console.log('Menyemai data penjualan default untuk simulasi dashboard...');
      
      // Ambil produk yang baru dibuat
      const dbProducts = await dbAll('SELECT id, sell_price, stock FROM products');
      
      // Simulasi penjualan 1: Zia Blouse (2 pcs terjual)
      const p1 = dbProducts[0];
      const qty1 = 2;
      const saleDate1 = baseMonthDate; // Tanggal awal bulan berjalan
      await dbRun(
        'INSERT INTO sales (product_id, quantity, sell_price, sale_date) VALUES (?, ?, ?, ?)',
        [p1.id, qty1, p1.sell_price, saleDate1]
      );
      // Catat juga di stock_transactions
      await dbRun(
        'INSERT INTO stock_transactions (product_id, type, quantity, price, notes, transaction_date) VALUES (?, ?, ?, ?, ?, ?)',
        [p1.id, 'OUT', qty1, p1.sell_price, 'Penjualan Seeder', saleDate1]
      );
      // Kurangi stok di produk
      await dbRun('UPDATE products SET stock = stock - ? WHERE id = ?', [qty1, p1.id]);

      // Simulasi penjualan 2: Linen Wide Pants (1 pcs terjual)
      const p2 = dbProducts[1];
      const qty2 = 1;
      const saleDate2 = todayStr; // Hari ini
      await dbRun(
        'INSERT INTO sales (product_id, quantity, sell_price, sale_date) VALUES (?, ?, ?, ?)',
        [p2.id, qty2, p2.sell_price, saleDate2]
      );
      await dbRun(
        'INSERT INTO stock_transactions (product_id, type, quantity, price, notes, transaction_date) VALUES (?, ?, ?, ?, ?, ?)',
        [p2.id, 'OUT', qty2, p2.sell_price, 'Penjualan Seeder', saleDate2]
      );
      await dbRun('UPDATE products SET stock = stock - ? WHERE id = ?', [qty2, p2.id]);

      console.log('Data penjualan default berhasil disemai.');
    }
  }
}

// Inisialisasi basis data ketika modul dipanggil
initDatabase();

module.exports = {
  db,
  dbRun,
  dbAll,
  dbGet,
  dbPath
};
