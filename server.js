require('dotenv').config();
const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const path = require('path');
const { db, dbRun, dbAll, dbGet } = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Konfigurasi Session
app.use(session({
  secret: process.env.SESSION_SECRET || 'moryan_default_secret_key',
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 1000 * 60 * 60 * 8, // Session kedaluwarsa dalam 8 jam
    secure: false, // Set ke true jika menggunakan HTTPS
    httpOnly: true
  }
}));

// Sajikan folder public secara statis
app.use(express.static(path.join(__dirname, 'public')));

// Middleware Autentikasi
function requireLogin(req, res, next) {
  if (req.session && req.session.user) {
    next();
  } else {
    res.status(401).json({ error: 'Sesi habis. Silakan login kembali.' });
  }
}

// Middleware Otorisasi (Hanya Owner)
function requireOwner(req, res, next) {
  if (req.session && req.session.user && req.session.user.role === 'owner') {
    next();
  } else {
    res.status(403).json({ error: 'Akses ditolak. Fitur ini hanya untuk Owner.' });
  }
}

// ==========================================
// 1. ENDPOINTS AUTENTIKASI
// ==========================================

// Login
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  
  if (!username || !password) {
    return res.status(400).json({ error: 'Username dan password wajib diisi.' });
  }

  try {
    const user = await dbGet('SELECT * FROM users WHERE username = ?', [username.toLowerCase().trim()]);
    if (!user) {
      return res.status(401).json({ error: 'Username atau password salah.' });
    }

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Username atau password salah.' });
    }

    // Set Session
    req.session.user = {
      id: user.id,
      username: user.username,
      role: user.role,
      fullname: user.fullname
    };

    res.json({ message: 'Login berhasil.', user: req.session.user });
  } catch (error) {
    console.error('Login Error:', error);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  }
});

// Logout
app.post('/api/auth/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({ error: 'Gagal melakukan logout.' });
    }
    res.clearCookie('connect.sid');
    res.json({ message: 'Logout berhasil.' });
  });
});

// Get Current User Info
app.get('/api/auth/me', (req, res) => {
  if (req.session && req.session.user) {
    res.json({ user: req.session.user });
  } else {
    res.status(401).json({ error: 'Belum login.' });
  }
});


// ==========================================
// 1B. MANAJEMEN PENGGUNA (Hanya Akses Owner)
// ==========================================

// Dapatkan Semua User
app.get('/api/users', requireLogin, requireOwner, async (req, res) => {
  try {
    const users = await dbAll('SELECT id, username, role, fullname, created_at FROM users ORDER BY id DESC');
    res.json({ users });
  } catch (error) {
    console.error('Error fetching users:', error);
    res.status(500).json({ error: 'Gagal mengambil data pengguna.' });
  }
});

// Tambah User Baru
app.post('/api/users', requireLogin, requireOwner, async (req, res) => {
  const { username, password, role, fullname } = req.body;

  if (!username || !password || !role || !fullname) {
    return res.status(400).json({ error: 'Semua bidang wajib diisi.' });
  }

  const validRoles = ['owner', 'employee'];
  if (!validRoles.includes(role)) {
    return res.status(400).json({ error: 'Role tidak valid.' });
  }

  try {
    // Cek duplikasi username
    const existingUser = await dbGet('SELECT id FROM users WHERE username = ?', [username.toLowerCase().trim()]);
    if (existingUser) {
      return res.status(400).json({ error: 'Username sudah digunakan oleh akun lain.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await dbRun(
      'INSERT INTO users (username, password_hash, role, fullname) VALUES (?, ?, ?, ?)',
      [username.toLowerCase().trim(), passwordHash, role, fullname.trim()]
    );

    res.status(201).json({ message: 'Pengguna baru berhasil ditambahkan.' });
  } catch (error) {
    console.error('Error adding user:', error);
    res.status(500).json({ error: 'Gagal menyimpan pengguna ke database.' });
  }
});

// Hapus User
app.delete('/api/users/:id', requireLogin, requireOwner, async (req, res) => {
  const { id } = req.params;

  try {
    // Cegah hapus diri sendiri
    if (req.session.user.id === parseInt(id, 10)) {
      return res.status(400).json({ error: 'Anda tidak diperbolehkan menghapus akun Anda sendiri yang sedang aktif.' });
    }

    const user = await dbGet('SELECT * FROM users WHERE id = ?', [id]);
    if (!user) {
      return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    }

    await dbRun('DELETE FROM users WHERE id = ?', [id]);
    res.json({ message: 'Pengguna berhasil dihapus.' });
  } catch (error) {
    console.error('Error deleting user:', error);
    res.status(500).json({ error: 'Gagal menghapus pengguna.' });
  }
});



// ==========================================
// 2. MODUL INPUT STOK (Hanya Akses Owner)
// ==========================================

// Dapatkan Semua Produk
app.get('/api/products', requireLogin, async (req, res) => {
  try {
    // Semuanya bisa membaca daftar produk (karyawan butuh untuk dropdown penjualan)
    const products = await dbAll('SELECT * FROM products ORDER BY id DESC');
    res.json({ products });
  } catch (error) {
    console.error('Error fetching products:', error);
    res.status(500).json({ error: 'Gagal mengambil data produk.' });
  }
});

// Tambah Produk Baru (Owner Only)
app.post('/api/products', requireLogin, requireOwner, async (req, res) => {
  const { name, category, cost_price, sell_price, stock } = req.body;

  // Validasi Input
  if (!name || !category || cost_price === undefined || sell_price === undefined || stock === undefined) {
    return res.status(400).json({ error: 'Semua bidang form wajib diisi.' });
  }

  const validCategories = ['atasan', 'celana', 'dress', 'oneset', 'lainnya'];
  if (!validCategories.includes(category)) {
    return res.status(400).json({ error: 'Kategori produk tidak valid.' });
  }

  const parsedCost = parseFloat(cost_price);
  const parsedSell = parseFloat(sell_price);
  const parsedStock = parseInt(stock, 10);

  if (isNaN(parsedCost) || parsedCost < 0 || isNaN(parsedSell) || parsedSell < 0) {
    return res.status(400).json({ error: 'Harga harus berupa angka positif.' });
  }

  if (parsedSell < parsedCost) {
    return res.status(400).json({ error: 'Harga Jual tidak boleh lebih kecil dari Harga Modal.' });
  }

  if (isNaN(parsedStock) || parsedStock < 0) {
    return res.status(400).json({ error: 'Stok (Quantity) harus berupa angka bulat positif atau nol.' });
  }

  try {
    // Generate SKU otomatis (MRY-0001, MRY-0002, dst)
    const lastProduct = await dbGet('SELECT sku FROM products ORDER BY id DESC LIMIT 1');
    let nextNum = 1;
    if (lastProduct && lastProduct.sku) {
      const match = lastProduct.sku.match(/MRY-(\d+)/);
      if (match) {
        nextNum = parseInt(match[1], 10) + 1;
      }
    }
    const generatedSku = `MRY-${String(nextNum).padStart(4, '0')}`;

    // Simpan ke database
    const result = await dbRun(
      'INSERT INTO products (sku, name, category, cost_price, sell_price, stock) VALUES (?, ?, ?, ?, ?, ?)',
      [generatedSku, name.trim(), category, parsedCost, parsedSell, parsedStock]
    );

    const productId = result.lastID;
    const todayStr = new Date().toISOString().split('T')[0];

    // Jika stok awal > 0, catat sebagai transaksi masuk (IN) untuk perhitungan pengeluaran bulanan berjalan
    if (parsedStock > 0) {
      await dbRun(
        'INSERT INTO stock_transactions (product_id, type, quantity, price, notes, transaction_date) VALUES (?, ?, ?, ?, ?, ?)',
        [productId, 'IN', parsedStock, parsedCost, 'Stok Awal Produk Baru', todayStr]
      );
    }

    const newProduct = await dbGet('SELECT * FROM products WHERE id = ?', [productId]);
    res.status(201).json({ message: 'Produk berhasil ditambahkan.', product: newProduct });
  } catch (error) {
    console.error('Error adding product:', error);
    res.status(500).json({ error: 'Gagal menambahkan produk ke database.' });
  }
});

// Edit Produk (Owner Only)
app.put('/api/products/:id', requireLogin, requireOwner, async (req, res) => {
  const { id } = req.params;
  const { name, category, cost_price, sell_price, stock } = req.body;

  if (!name || !category || cost_price === undefined || sell_price === undefined || stock === undefined) {
    return res.status(400).json({ error: 'Semua bidang form wajib diisi.' });
  }

  const parsedCost = parseFloat(cost_price);
  const parsedSell = parseFloat(sell_price);
  const parsedStock = parseInt(stock, 10);

  if (isNaN(parsedCost) || parsedCost < 0 || isNaN(parsedSell) || parsedSell < 0) {
    return res.status(400).json({ error: 'Harga harus berupa angka positif.' });
  }

  if (parsedSell < parsedCost) {
    return res.status(400).json({ error: 'Harga Jual tidak boleh lebih kecil dari Harga Modal.' });
  }

  if (isNaN(parsedStock) || parsedStock < 0) {
    return res.status(400).json({ error: 'Stok harus berupa angka bulat positif atau nol.' });
  }

  try {
    // Cari produk lama untuk membandingkan perbedaan stok
    const oldProduct = await dbGet('SELECT * FROM products WHERE id = ?', [id]);
    if (!oldProduct) {
      return res.status(404).json({ error: 'Produk tidak ditemukan.' });
    }

    // Update produk
    await dbRun(
      'UPDATE products SET name = ?, category = ?, cost_price = ?, sell_price = ?, stock = ? WHERE id = ?',
      [name.trim(), category, parsedCost, parsedSell, parsedStock, id]
    );

    // Hitung perbedaan stok untuk pencatatan di stock_transactions (Pengeluaran Bulanan)
    const stockDiff = parsedStock - oldProduct.stock;
    const todayStr = new Date().toISOString().split('T')[0];

    if (stockDiff > 0) {
      // Ada penambahan stok (Restock) -> Catat sebagai transaksi masuk (IN)
      await dbRun(
        'INSERT INTO stock_transactions (product_id, type, quantity, price, notes, transaction_date) VALUES (?, ?, ?, ?, ?, ?)',
        [id, 'IN', stockDiff, parsedCost, 'Restok Produk (Edit)', todayStr]
      );
    } else if (stockDiff < 0) {
      // Ada pengurangan stok secara manual -> Catat sebagai transaksi keluar (OUT)
      await dbRun(
        'INSERT INTO stock_transactions (product_id, type, quantity, price, notes, transaction_date) VALUES (?, ?, ?, ?, ?, ?)',
        [id, 'OUT', Math.abs(stockDiff), parsedSell, 'Penyesuaian Stok Manual (Edit)', todayStr]
      );
    }

    const updatedProduct = await dbGet('SELECT * FROM products WHERE id = ?', [id]);
    res.json({ message: 'Produk berhasil diperbarui.', product: updatedProduct });
  } catch (error) {
    console.error('Error updating product:', error);
    res.status(500).json({ error: 'Gagal memperbarui data produk.' });
  }
});

// Hapus Produk (Owner Only)
app.delete('/api/products/:id', requireLogin, requireOwner, async (req, res) => {
  const { id } = req.params;

  try {
    const product = await dbGet('SELECT * FROM products WHERE id = ?', [id]);
    if (!product) {
      return res.status(404).json({ error: 'Produk tidak ditemukan.' });
    }

    await dbRun('DELETE FROM products WHERE id = ?', [id]);
    res.json({ message: 'Produk berhasil dihapus.' });
  } catch (error) {
    console.error('Error deleting product:', error);
    res.status(500).json({ error: 'Gagal menghapus produk.' });
  }
});


// ==========================================
// 3. MODUL INPUT PENJUALAN (Akses Owner & Karyawan)
// ==========================================

// Catat Penjualan Baru (Mendukung Multiple Products)
app.post('/api/sales', requireLogin, async (req, res) => {
  let { items, product_id, quantity, sale_date } = req.body;

  // Jika berupa single product request, bungkus menjadi array items
  if (!items && product_id && quantity) {
    items = [{ product_id, quantity }];
  }

  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Keranjang transaksi penjualan kosong.' });
  }

  const finalSaleDate = sale_date || new Date().toISOString().split('T')[0];

  try {
    // 1. Validasi semua item & cek kecukupan stok terlebih dahulu
    const validatedItems = [];
    for (const item of items) {
      const pid = item.product_id;
      const qty = parseInt(item.quantity, 10);

      if (!pid || isNaN(qty) || qty <= 0) {
        return res.status(400).json({ error: 'Data produk atau kuantitas transaksi tidak valid.' });
      }

      const product = await dbGet('SELECT * FROM products WHERE id = ?', [pid]);
      if (!product) {
        return res.status(404).json({ error: `Produk tidak ditemukan.` });
      }

      if (product.stock < qty) {
        return res.status(400).json({ 
          error: `Stok tidak mencukupi. Sisa stok "${product.name}" hanya ${product.stock} pcs, Anda meminta ${qty} pcs.` 
        });
      }

      validatedItems.push({ product, quantity: qty });
    }

    // 2. Jalankan transaksi SQLite untuk memperbarui database secara atomik
    await dbRun('BEGIN TRANSACTION');
    try {
      for (const item of validatedItems) {
        const { product, quantity } = item;

        // Kurangi stok di produk
        await dbRun('UPDATE products SET stock = stock - ? WHERE id = ?', [quantity, product.id]);

        // Catat penjualan
        await dbRun(
          'INSERT INTO sales (product_id, quantity, sell_price, sale_date) VALUES (?, ?, ?, ?)',
          [product.id, quantity, product.sell_price, finalSaleDate]
        );

        // Catat transaksi keluar (OUT)
        await dbRun(
          'INSERT INTO stock_transactions (product_id, type, quantity, price, notes, transaction_date) VALUES (?, ?, ?, ?, ?, ?)',
          [product.id, 'OUT', quantity, product.sell_price, 'Penjualan Barang', finalSaleDate]
        );
      }
      await dbRun('COMMIT');
      res.status(201).json({ message: 'Semua transaksi penjualan berhasil dicatat dan stok telah dipotong.' });
    } catch (txErr) {
      await dbRun('ROLLBACK');
      throw txErr;
    }
  } catch (error) {
    console.error('Error recording sales list:', error);
    res.status(500).json({ error: 'Gagal memproses pencatatan penjualan.' });
  }
});

// Dapatkan Daftar Penjualan Terbaru
app.get('/api/sales', requireLogin, async (req, res) => {
  try {
    // Dapatkan history penjualan digabung dengan data nama & sku produk
    const sales = await dbAll(`
      SELECT s.id, s.product_id, p.name as product_name, p.sku as product_sku, 
             s.quantity, s.sell_price, s.sale_date, (s.quantity * s.sell_price) as total_amount
      FROM sales s
      JOIN products p ON s.product_id = p.id
      ORDER BY s.id DESC LIMIT 100
    `);
    res.json({ sales });
  } catch (error) {
    console.error('Error fetching sales history:', error);
    res.status(500).json({ error: 'Gagal mengambil riwayat penjualan.' });
  }
});

// Edit Kuantitas Transaksi Penjualan (Hanya Owner)
app.put('/api/sales/:id', requireLogin, requireOwner, async (req, res) => {
  const { id } = req.params;
  const { quantity } = req.body;

  const parsedQty = parseInt(quantity, 10);
  if (isNaN(parsedQty) || parsedQty <= 0) {
    return res.status(400).json({ error: 'Kuantitas transaksi tidak valid.' });
  }

  try {
    // 1. Ambil detail transaksi penjualan lama
    const oldSale = await dbGet('SELECT * FROM sales WHERE id = ?', [id]);
    if (!oldSale) {
      return res.status(404).json({ error: 'Transaksi penjualan tidak ditemukan.' });
    }

    // 2. Ambil info produk terkait
    const product = await dbGet('SELECT * FROM products WHERE id = ?', [oldSale.product_id]);
    if (!product) {
      return res.status(404).json({ error: 'Produk terkait transaksi ini tidak ditemukan.' });
    }

    // Hitung perbedaan kuantitas (Kuantitas Baru - Kuantitas Lama)
    const qtyDiff = parsedQty - oldSale.quantity;

    // Jika membutuhkan tambahan barang (qtyDiff > 0), cek ketersediaan stok
    if (qtyDiff > 0 && product.stock < qtyDiff) {
      return res.status(400).json({
        error: `Stok tidak mencukupi. Sisa stok "${product.name}" hanya ${product.stock} pcs, Anda meminta penambahan ${qtyDiff} pcs.`
      });
    }

    // 3. Jalankan transaksi SQLite
    await dbRun('BEGIN TRANSACTION');
    try {
      // Sesuaikan stok produk
      await dbRun('UPDATE products SET stock = stock - ? WHERE id = ?', [qtyDiff, product.id]);

      // Perbarui kuantitas penjualan
      await dbRun('UPDATE sales SET quantity = ? WHERE id = ?', [parsedQty, id]);

      // Perbarui data audit log di stock_transactions (tipe OUT)
      await dbRun(`
        UPDATE stock_transactions 
        SET quantity = ?
        WHERE id = (
          SELECT id 
          FROM stock_transactions 
          WHERE product_id = ? 
            AND type = 'OUT' 
            AND quantity = ? 
            AND price = ? 
            AND transaction_date = ? 
            AND notes = 'Penjualan Barang' 
          LIMIT 1
        )
      `, [parsedQty, product.id, oldSale.quantity, oldSale.sell_price, oldSale.sale_date]);

      await dbRun('COMMIT');
      res.json({ message: 'Transaksi penjualan berhasil diperbarui dan stok telah disesuaikan.' });
    } catch (txErr) {
      await dbRun('ROLLBACK');
      throw txErr;
    }
  } catch (error) {
    console.error('Error updating sale:', error);
    res.status(500).json({ error: 'Gagal memperbarui transaksi penjualan.' });
  }
});

// Hapus Transaksi Penjualan (Hanya Owner)
app.delete('/api/sales/:id', requireLogin, requireOwner, async (req, res) => {
  const { id } = req.params;

  try {
    // 1. Ambil detail transaksi penjualan lama
    const oldSale = await dbGet('SELECT * FROM sales WHERE id = ?', [id]);
    if (!oldSale) {
      return res.status(404).json({ error: 'Transaksi penjualan tidak ditemukan.' });
    }

    // 2. Jalankan transaksi SQLite
    await dbRun('BEGIN TRANSACTION');
    try {
      // Kembalikan stok produk
      await dbRun('UPDATE products SET stock = stock + ? WHERE id = ?', [oldSale.quantity, oldSale.product_id]);

      // Hapus transaksi penjualan
      await dbRun('DELETE FROM sales WHERE id = ?', [id]);

      // Hapus log audit di stock_transactions (tipe OUT)
      await dbRun(`
        DELETE FROM stock_transactions 
        WHERE id = (
          SELECT id 
          FROM stock_transactions 
          WHERE product_id = ? 
            AND type = 'OUT' 
            AND quantity = ? 
            AND price = ? 
            AND transaction_date = ? 
            AND notes = 'Penjualan Barang' 
          LIMIT 1
        )
      `, [oldSale.product_id, oldSale.quantity, oldSale.sell_price, oldSale.sale_date]);

      await dbRun('COMMIT');
      res.json({ message: 'Transaksi penjualan berhasil dihapus dan stok telah dikembalikan.' });
    } catch (txErr) {
      await dbRun('ROLLBACK');
      throw txErr;
    }
  } catch (error) {
    console.error('Error deleting sale:', error);
    res.status(500).json({ error: 'Gagal menghapus transaksi penjualan.' });
  }
});


// ==========================================
// 4. DASHBOARD INSIGHT & LAPORAN BULANAN (Hanya Owner)
// ==========================================

app.get('/api/dashboard/insights', requireLogin, requireOwner, async (req, res) => {
  // Ambil parameter bulan (default ke bulan berjalan saat ini YYYY-MM)
  const todayStr = new Date().toISOString().split('T')[0];
  const currentMonth = req.query.month || todayStr.substring(0, 7); // Contoh: "2026-06"

  try {
    // a. Total Pemasukan Bulanan (Harga Jual x Jumlah Terjual pada bulan berjalan)
    const incomeRow = await dbGet(`
      SELECT SUM(quantity * sell_price) as total_pemasukan 
      FROM sales 
      WHERE strftime('%Y-%m', sale_date) = ?
    `, [currentMonth]);
    const totalPemasukan = incomeRow.total_pemasukan || 0;

    // b. Total Pengeluaran Bulanan (Harga Modal x Quantity produk baru masuk pada bulan berjalan)
    const expenseRow = await dbGet(`
      SELECT SUM(quantity * price) as total_pengeluaran 
      FROM stock_transactions 
      WHERE type = 'IN' AND strftime('%Y-%m', transaction_date) = ?
    `, [currentMonth]);
    const totalPengeluaran = expenseRow.total_pengeluaran || 0;

    // c. Total Keuntungan Bersih (Pemasukan - Pengeluaran)
    const keuntunganBersih = totalPemasukan - totalPengeluaran;

    // d. Tren Penjualan Harian dalam bulan berjalan (Grafik)
    const dailySales = await dbAll(`
      SELECT sale_date, SUM(quantity * sell_price) as total_sales
      FROM sales
      WHERE strftime('%Y-%m', sale_date) = ?
      GROUP BY sale_date
      ORDER BY sale_date ASC
    `, [currentMonth]);

    // e. Distribusi Penjualan per Kategori (Grafik tambahan untuk wowed effect)
    const categorySales = await dbAll(`
      SELECT p.category, SUM(s.quantity) as total_qty
      FROM sales s
      JOIN products p ON s.product_id = p.id
      WHERE strftime('%Y-%m', s.sale_date) = ?
      GROUP BY p.category
    `, [currentMonth]);

    // f. Peringatan Stok Tipis (Stok <= 5)
    const lowStockAlerts = await dbAll(`
      SELECT id, sku, name, category, stock 
      FROM products 
      WHERE stock <= 5 
      ORDER BY stock ASC
    `);

    res.json({
      month: currentMonth,
      summary: {
        total_pemasukan: totalPemasukan,
        total_pengeluaran: totalPengeluaran,
        keuntungan_bersih: keuntunganBersih
      },
      charts: {
        daily: dailySales,
        category: categorySales
      },
      lowStock: lowStockAlerts
    });

  } catch (error) {
    console.error('Error fetching dashboard insights:', error);
    res.status(500).json({ error: 'Gagal mengambil data wawasan dashboard.' });
  }
});


// Jalankan Server
app.listen(PORT, () => {
  console.log(`Server Moryan Fashion berjalan di http://localhost:${PORT}`);
});
