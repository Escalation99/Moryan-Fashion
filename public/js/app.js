/**
 * Moryan Fashion - Inventory & Sales System (Client Script)
 * Mengelola state SPA, autentikasi, grafik, pencarian, dan pencetakan tag harga.
 */

// State Global Aplikasi
let currentUser = null;
let activeTab = 'dashboard';
let cachedProducts = [];
let chartInstances = {};
let selectedTagProduct = null;
let selectedTagSize = 'ALL SIZE';
let selectedSaleProduct = null;
let salesCart = [];
let html5QrCodeInstance = null;

// ==========================================
// INISIALISASI & DETEKSI AWAL
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  startLiveClock();
  checkSession();
  setupEventListeners();
});

// Jam Realtime di Header
function startLiveClock() {
  const datetimeEl = document.getElementById('live-datetime');
  const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

  function update() {
    const now = new Date();
    const dayName = days[now.getDay()];
    const date = now.getDate();
    const monthName = months[now.getMonth()];
    const year = now.getFullYear();
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    
    if (datetimeEl) {
      datetimeEl.textContent = `${dayName}, ${date} ${monthName} ${year} - ${hours}:${minutes}:${seconds}`;
    }
  }
  update();
  setInterval(update, 1000);
}

// Cek status sesi login pengguna
async function checkSession() {
  try {
    const res = await fetch('/api/auth/me');
    if (res.ok) {
      const data = await res.json();
      currentUser = data.user;
      showApp();
    } else {
      showLogin();
    }
  } catch (err) {
    console.error('Gagal mengecek sesi:', err);
    showLogin();
  }
}

// ==========================================
// TAMPILAN UTAMA (SHOW/HIDE LOGIN & APP)
// ==========================================
function showLogin() {
  currentUser = null;
  document.getElementById('login-container').classList.remove('hidden');
  document.getElementById('app-container').classList.add('hidden');
}

function showApp() {
  document.getElementById('login-container').classList.add('hidden');
  document.getElementById('app-container').classList.remove('hidden');

  // Set Profile info
  document.getElementById('user-fullname').textContent = currentUser.fullname;
  document.getElementById('user-fullname-mobile').textContent = currentUser.fullname;
  document.getElementById('user-role-badge').textContent = currentUser.role;
  document.getElementById('user-role-badge-mob').textContent = currentUser.role;
  document.getElementById('user-role-badge-mobile').textContent = currentUser.role === 'owner' ? 'Owner' : 'Karyawan';

  const saleDateInput = document.getElementById('sale-date');

  // Batasan Menu Berdasarkan Role (Role-Based Access Control)
  if (currentUser.role === 'employee') {
    // Karyawan hanya bisa input penjualan
    document.querySelectorAll('[data-tab]').forEach(el => {
      const tabName = el.getAttribute('data-tab');
      if (tabName !== 'sales') {
        el.classList.add('hidden'); // Sembunyikan navigasi selain penjualan
      }
    });

    // Batasan Tanggal Penjualan untuk Karyawan (Hanya tanggal hari ini)
    if (saleDateInput) {
      saleDateInput.value = new Date().toISOString().split('T')[0];
      saleDateInput.disabled = true;
      saleDateInput.parentElement.classList.add('hidden'); // Sembunyikan field tanggal
    }

    switchTab('sales');
  } else {
    // Owner memiliki akses penuh
    document.querySelectorAll('[data-tab]').forEach(el => {
      el.classList.remove('hidden');
    });

    if (saleDateInput) {
      saleDateInput.disabled = false;
      saleDateInput.parentElement.classList.remove('hidden'); // Tampilkan field tanggal
    }

    // Set default filter bulan berjalan pada dashboard (Format: YYYY-MM)
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('dashboard-month-filter').value = today.substring(0, 7);
    switchTab('dashboard');
  }
}

// ==========================================
// EVENT LISTENERS & SETUP
// ==========================================
function setupEventListeners() {
  // 1. Form Login
  document.getElementById('login-form').addEventListener('submit', handleLoginSubmit);

  // 2. Tombol Logout
  document.getElementById('logout-btn-desktop').addEventListener('click', handleLogout);
  document.getElementById('logout-btn-mobile').addEventListener('click', handleLogout);

  // 3. Tab Navigasi Desktop & Mobile
  document.querySelectorAll('.nav-item, .mobile-nav-item').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const tab = btn.getAttribute('data-tab');
      switchTab(tab);
      closeMobileSidebar();
    });
  });

  // 4. Mobile Menu Toggle
  const mobileSidebar = document.getElementById('mobile-sidebar');
  const mobileSidebarOverlay = document.getElementById('mobile-sidebar-overlay');
  
  document.getElementById('mobile-menu-btn').addEventListener('click', () => {
    mobileSidebar.classList.remove('hidden');
  });

  document.getElementById('close-mobile-menu-btn').addEventListener('click', closeMobileSidebar);
  mobileSidebarOverlay.addEventListener('click', closeMobileSidebar);

  // 5. Dashboard Filters
  document.getElementById('dashboard-month-filter').addEventListener('change', () => loadDashboardData());
  document.getElementById('refresh-dashboard-btn').addEventListener('click', () => loadDashboardData());

  // 6. Inventori Search & Filter
  document.getElementById('inventory-search').addEventListener('input', renderInventoryTable);
  document.getElementById('inventory-category-filter').addEventListener('change', renderInventoryTable);

  // 7. Form Produk (Tambah/Edit)
  document.getElementById('product-form').addEventListener('submit', handleProductFormSubmit);

  // 8. Kasir Dropdown Search Penjualan & Barcode Scanner
  setupSalesSearchAutocomplete();
  document.getElementById('sale-quantity').addEventListener('input', handleSalesQuantityChange);
  document.getElementById('cart-form').addEventListener('submit', handleAddToCart);
  document.getElementById('scan-barcode-btn').addEventListener('click', openScannerModal);
  document.getElementById('manual-scan-input').addEventListener('keypress', handleManualScanKeyPress);

  // 9. Cetak Tag Dropdown Search
  setupTagSearchAutocomplete();

  // 10. Kelola Pengguna Form
  document.getElementById('user-form').addEventListener('submit', handleUserFormSubmit);

  // 11. Edit Transaksi Penjualan Form
  document.getElementById('sale-edit-form').addEventListener('submit', handleEditSaleFormSubmit);
}

function closeMobileSidebar() {
  document.getElementById('mobile-sidebar').classList.add('hidden');
}

// ==========================================
// NEGOSIASI TAB (SINGLE PAGE APPLICATION)
// ==========================================
function switchTab(tabId) {
  // Validasi akses karyawan
  if (currentUser.role === 'employee' && tabId !== 'sales') {
    return; // Blokir aksi pindah tab selain penjualan
  }

  activeTab = tabId;

  // Sembunyikan semua section
  document.getElementById('section-dashboard').classList.add('hidden');
  document.getElementById('section-inventory').classList.add('hidden');
  document.getElementById('section-sales').classList.add('hidden');
  document.getElementById('section-pricetag').classList.add('hidden');
  document.getElementById('section-users').classList.add('hidden');

  // Tampilkan tab aktif
  document.getElementById(`section-${tabId}`).classList.remove('hidden');

  // Update Visual Navigasi (Aktifkan highlight)
  const navItems = document.querySelectorAll('.nav-item, .mobile-nav-item');
  navItems.forEach(el => {
    const tabName = el.getAttribute('data-tab');
    if (tabName === tabId) {
      el.classList.add('bg-neutral-800', 'text-white');
      el.classList.remove('text-neutral-300');
      // Highlight icon
      const icon = el.querySelector('i');
      if (icon) icon.classList.add('text-brand-rose');
    } else {
      el.classList.remove('bg-neutral-800', 'text-white');
      el.classList.add('text-neutral-300');
      const icon = el.querySelector('i');
      if (icon) icon.classList.remove('text-brand-rose');
    }
  });

  // Ganti Judul Halaman
  const titles = {
    dashboard: 'Dashboard Wawasan Keuangan',
    inventory: 'Manajemen Inventori & Stok',
    sales: 'Input Transaksi Penjualan',
    pricetag: 'Price Tag Generator (Cetak Label Harga)',
    users: 'Kelola Pengguna Sistem'
  };
  document.getElementById('page-title').textContent = titles[tabId] || 'Moryan Fashion';

  // Load data spesifik tab
  if (tabId === 'dashboard') {
    loadDashboardData();
  } else if (tabId === 'inventory') {
    loadInventoryData();
  } else if (tabId === 'sales') {
    loadSalesData();
  } else if (tabId === 'pricetag') {
    loadPriceTagData();
  } else if (tabId === 'users') {
    loadUsersData();
  }
}

// ==========================================
// HANDLER LOGIN & LOGOUT
// ==========================================
async function handleLoginSubmit(e) {
  e.preventDefault();
  const form = e.target;
  const username = form.username.value;
  const password = form.password.value;
  const errorContainer = document.getElementById('login-error');
  const errorText = document.getElementById('login-error-text');

  errorContainer.classList.add('hidden');

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });

    const data = await res.json();
    if (res.ok) {
      currentUser = data.user;
      showApp();
      Swal.fire({
        icon: 'success',
        title: `Selamat Datang, ${currentUser.fullname}!`,
        text: 'Anda berhasil masuk ke sistem.',
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 3000,
        timerProgressBar: true
      });
      form.reset();
    } else {
      errorText.textContent = data.error || 'Terjadi kesalahan login.';
      errorContainer.classList.remove('hidden');
    }
  } catch (err) {
    console.error('Error saat login:', err);
    errorText.textContent = 'Gagal terhubung ke server.';
    errorContainer.classList.remove('hidden');
  }
}

async function handleLogout(e) {
  e.preventDefault();
  
  const result = await Swal.fire({
    title: 'Konfirmasi Logout',
    text: 'Apakah Anda yakin ingin keluar dari sistem?',
    icon: 'question',
    showCancelButton: true,
    confirmButtonColor: '#1A1A1A',
    cancelButtonColor: '#d33',
    confirmButtonText: 'Ya, Keluar',
    cancelButtonText: 'Batal'
  });

  if (!result.isConfirmed) return;

  try {
    const res = await fetch('/api/auth/logout', { method: 'POST' });
    if (res.ok) {
      showLogin();
      Swal.fire({
        icon: 'info',
        title: 'Logout Berhasil',
        text: 'Sampai jumpa kembali!',
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 2500
      });
    }
  } catch (err) {
    console.error('Gagal logout:', err);
  }
}

// ==========================================
// TAB 1: DASHBOARD INSIGHT LOGIC
// ==========================================
async function loadDashboardData() {
  const monthFilter = document.getElementById('dashboard-month-filter').value;
  
  try {
    const res = await fetch(`/api/dashboard/insights?month=${monthFilter}`);
    if (!res.ok) {
      if (res.status === 403) return; // Employee diblokir
      throw new Error('Gagal memuat dashboard');
    }

    const data = await res.json();
    
    // Update Ringkasan Keuangan
    document.getElementById('dash-pemasukan').textContent = formatRupiah(data.summary.total_pemasukan);
    document.getElementById('dash-pengeluaran').textContent = formatRupiah(data.summary.total_pengeluaran);
    
    const profitEl = document.getElementById('dash-profit');
    profitEl.textContent = formatRupiah(data.summary.keuntungan_bersih);
    if (data.summary.keuntungan_bersih >= 0) {
      profitEl.className = 'mt-1 text-2xl font-bold tracking-tight text-emerald-600';
    } else {
      profitEl.className = 'mt-1 text-2xl font-bold tracking-tight text-rose-600';
    }

    // Render Charts
    renderDailySalesChart(data.charts.daily);
    renderCategoryChart(data.charts.category);

    // Render Stok Tipis
    renderLowStockAlerts(data.lowStock);

    // Render Penjualan Terkini
    renderRecentSalesDashboard();

  } catch (err) {
    console.error('Error dashboard data:', err);
  }
}

function renderDailySalesChart(dailyData) {
  const ctx = document.getElementById('daily-sales-chart').getContext('2d');
  
  // Hancurkan chart lama jika ada agar tidak glitch
  if (chartInstances['daily']) {
    chartInstances['daily'].destroy();
  }

  // Siapkan label (tanggal) dan data (omset)
  const labels = dailyData.map(d => {
    // Sederhanakan tanggal YYYY-MM-DD menjadi DD
    const parts = d.sale_date.split('-');
    return parts[2] || d.sale_date;
  });
  const dataValues = dailyData.map(d => d.total_sales);

  // Fallback jika tidak ada penjualan agar grafik tidak kosong melompong
  const finalLabels = labels.length ? labels : ['Belum Ada Data'];
  const finalData = dataValues.length ? dataValues : [0];

  chartInstances['daily'] = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: finalLabels,
      datasets: [{
        label: 'Omset Penjualan (Rp)',
        data: finalData,
        backgroundColor: '#B76E79', // Rose Gold
        hoverBackgroundColor: '#1A1A1A', // Accent Charcoal
        borderRadius: 8,
        barPercentage: 0.6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false }
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            callback: function(value) {
              return 'Rp ' + value.toLocaleString('id-ID');
            },
            font: { size: 10 }
          },
          grid: { color: '#F1F1F1' }
        },
        x: {
          grid: { display: false },
          ticks: { font: { size: 10 } }
        }
      }
    }
  });
}

function renderCategoryChart(categoryData) {
  const ctx = document.getElementById('category-chart').getContext('2d');
  const legendEl = document.getElementById('category-legend');
  
  if (chartInstances['category']) {
    chartInstances['category'].destroy();
  }

  const categoryLabels = {
    atasan: 'Atasan',
    celana: 'Celana',
    dress: 'Dress',
    oneset: 'One-set',
    lainnya: 'Lainnya'
  };

  const labels = categoryData.map(d => categoryLabels[d.category] || d.category);
  const qty = categoryData.map(d => d.total_qty);
  const colors = ['#B76E79', '#E6C5B3', '#D4A373', '#CCD5AE', '#A3B18A'];

  legendEl.innerHTML = ''; // Clear legend

  if (categoryData.length === 0) {
    // Render placeholder jika tidak ada penjualan
    legendEl.innerHTML = '<span class="text-neutral-400">Belum ada penjualan kategori</span>';
    chartInstances['category'] = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: ['Tidak Ada Data'],
        datasets: [{
          data: [1],
          backgroundColor: ['#EAEAEA']
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '70%',
        plugins: { legend: { display: false } }
      }
    });
    return;
  }

  chartInstances['category'] = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: labels,
      datasets: [{
        data: qty,
        backgroundColor: colors.slice(0, qty.length),
        borderWidth: 2,
        borderColor: '#ffffff'
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '70%',
      plugins: {
        legend: { display: false }
      }
    }
  });

  // Gambar legend custom yang cantik
  categoryData.forEach((d, idx) => {
    const color = colors[idx] || '#CCCCCC';
    const label = categoryLabels[d.category] || d.category;
    legendEl.innerHTML += `
      <span class="inline-flex items-center px-2 py-1 rounded bg-neutral-100 font-medium text-[10px]">
        <span class="w-2.5 h-2.5 rounded-full mr-1.5" style="background-color: ${color}"></span>
        ${label} (${d.total_qty} pcs)
      </span>
    `;
  });
}

function renderLowStockAlerts(lowStockData) {
  const container = document.getElementById('low-stock-container');
  container.innerHTML = '';

  const categoryLabels = {
    atasan: 'Atasan',
    celana: 'Celana',
    dress: 'Dress',
    oneset: 'One-set',
    lainnya: 'Lainnya'
  };

  if (lowStockData.length === 0) {
    container.innerHTML = `
      <div class="flex flex-col items-center justify-center py-6 text-center text-emerald-600">
        <i class="fa-regular fa-circle-check text-3xl mb-2"></i>
        <p class="text-sm font-semibold">Semua stok aman!</p>
        <p class="text-xs text-neutral-400">Tidak ada produk dengan stok menipis (<= 5 pcs).</p>
      </div>
    `;
    return;
  }

  lowStockData.forEach(item => {
    const isOut = item.stock === 0;
    container.innerHTML += `
      <div class="flex items-center justify-between py-3">
        <div>
          <h5 class="text-sm font-bold text-neutral-800">${item.name}</h5>
          <div class="flex items-center gap-2 mt-0.5">
            <span class="text-[10px] text-neutral-400 font-semibold uppercase tracking-wider">${item.sku}</span>
            <span class="text-[9px] px-1.5 py-0.2 rounded bg-neutral-100 text-neutral-500 font-medium uppercase">${categoryLabels[item.category] || item.category}</span>
          </div>
        </div>
        <div class="text-right">
          <span class="inline-flex items-center rounded-full ${isOut ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'} px-2.5 py-0.5 text-xs font-semibold">
            ${isOut ? 'Habis' : 'Stok: ' + item.stock + ' pcs'}
          </span>
        </div>
      </div>
    `;
  });
}

async function renderRecentSalesDashboard() {
  const container = document.getElementById('recent-sales-dashboard');
  container.innerHTML = '';

  try {
    const res = await fetch('/api/sales');
    if (!res.ok) return;

    const data = await res.json();
    const recent = data.sales.slice(0, 5); // Tampilkan hanya 5 penjualan terakhir

    if (recent.length === 0) {
      container.innerHTML = `<p class="text-sm text-neutral-400 py-6 text-center">Belum ada transaksi penjualan.</p>`;
      return;
    }

    recent.forEach(sale => {
      container.innerHTML += `
        <div class="flex items-center justify-between py-3">
          <div>
            <h5 class="text-sm font-bold text-neutral-800">${sale.product_name}</h5>
            <span class="text-[10px] text-neutral-400 font-semibold uppercase tracking-wider">${sale.sale_date} &bull; Qty: ${sale.quantity} pcs</span>
          </div>
          <div class="text-right">
            <span class="text-sm font-bold text-neutral-900">${formatRupiah(sale.total_amount)}</span>
          </div>
        </div>
      `;
    });

  } catch (err) {
    console.error('Error render recent sales:', err);
  }
}

// ==========================================
// TAB 2: INVENTORY & STOCK LOGIC
// ==========================================
async function loadInventoryData() {
  try {
    const res = await fetch('/api/products');
    if (!res.ok) throw new Error('Gagal mengambil data inventori');
    const data = await res.json();
    
    // Simpan ke cache lokal
    cachedProducts = data.products;
    renderInventoryTable();

  } catch (err) {
    console.error('Load inventory error:', err);
    Swal.fire('Error', 'Gagal memuat daftar produk', 'error');
  }
}

function renderInventoryTable() {
  const tbody = document.getElementById('inventory-table-body');
  const searchVal = document.getElementById('inventory-search').value.toLowerCase().trim();
  const catFilter = document.getElementById('inventory-category-filter').value;

  tbody.innerHTML = '';

  const categoryLabels = {
    atasan: 'Atasan',
    celana: 'Celana',
    dress: 'Dress',
    oneset: 'One-set',
    lainnya: 'Lainnya'
  };

  // Filter produk berdasarkan input pencarian dan kategori
  const filtered = cachedProducts.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(searchVal) || p.sku.toLowerCase().includes(searchVal);
    const matchesCategory = !catFilter || p.category === catFilter;
    return matchesSearch && matchesCategory;
  });

  // Update Summary Stats
  document.getElementById('stat-total-items').textContent = filtered.length;
  const totalStock = filtered.reduce((acc, curr) => acc + curr.stock, 0);
  document.getElementById('stat-total-stock').textContent = totalStock;

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" class="px-6 py-10 text-center text-neutral-400">
          <i class="fa-solid fa-magnifying-glass text-xl mb-2 block text-neutral-300"></i>
          Produk tidak ditemukan atau inventori kosong.
        </td>
      </tr>
    `;
    return;
  }

  filtered.forEach(p => {
    tbody.innerHTML += `
      <tr class="hover:bg-neutral-50/50 transition-colors">
        <td class="whitespace-nowrap px-6 py-4 font-mono text-xs font-semibold text-brand-rose">${p.sku}</td>
        <td class="px-6 py-4 font-bold text-neutral-900">${p.name}</td>
        <td class="whitespace-nowrap px-6 py-4 text-xs font-semibold text-neutral-500 uppercase tracking-wider">${categoryLabels[p.category] || p.category}</td>
        <td class="whitespace-nowrap px-6 py-4 text-right font-mono font-medium text-neutral-500">${formatRupiah(p.cost_price)}</td>
        <td class="whitespace-nowrap px-6 py-4 text-right font-mono font-bold text-neutral-900">${formatRupiah(p.sell_price)}</td>
        <td class="whitespace-nowrap px-6 py-4 text-center">
          <span class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${p.stock <= 5 ? 'bg-rose-100 text-rose-800' : 'bg-neutral-100 text-neutral-800'}">
            ${p.stock} pcs
          </span>
        </td>
        <td class="whitespace-nowrap px-6 py-4 text-center space-x-1.5">
          <button onclick="openEditProductModal(${p.id})" class="inline-flex items-center justify-center p-2 rounded-lg text-amber-600 hover:bg-amber-50 active:scale-95 transition-all" title="Edit Produk">
            <i class="fa-solid fa-pencil text-sm"></i>
          </button>
          <button onclick="deleteProduct(${p.id}, '${p.name}')" class="inline-flex items-center justify-center p-2 rounded-lg text-rose-600 hover:bg-rose-50 active:scale-95 transition-all" title="Hapus Produk">
            <i class="fa-solid fa-trash-can text-sm"></i>
          </button>
        </td>
      </tr>
    `;
  });
}

// Dialog Modal Control
const modal = document.getElementById('product-modal');
const modalTitle = document.getElementById('modal-title');
const productForm = document.getElementById('product-form');

function openAddProductModal() {
  productForm.reset();
  document.getElementById('modal-product-id').value = '';
  modalTitle.textContent = 'Tambah Produk Baru';
  modal.showModal();
}

function openEditProductModal(id) {
  const product = cachedProducts.find(p => p.id === id);
  if (!product) return;

  document.getElementById('modal-product-id').value = product.id;
  document.getElementById('modal-name').value = product.name;
  document.getElementById('modal-category').value = product.category;
  document.getElementById('modal-cost-price').value = product.cost_price;
  document.getElementById('modal-sell-price').value = product.sell_price;
  document.getElementById('modal-stock').value = product.stock;

  modalTitle.textContent = `Edit Produk - ${product.sku}`;
  modal.showModal();
}

function closeProductModal() {
  modal.close();
}

async function handleProductFormSubmit(e) {
  e.preventDefault();
  
  const id = document.getElementById('modal-product-id').value;
  const name = document.getElementById('modal-name').value;
  const category = document.getElementById('modal-category').value;
  const cost_price = parseFloat(document.getElementById('modal-cost-price').value);
  const sell_price = parseFloat(document.getElementById('modal-sell-price').value);
  const stock = parseInt(document.getElementById('modal-stock').value, 10);

  // Validasi Client
  if (sell_price < cost_price) {
    Swal.fire({
      icon: 'error',
      title: 'Validasi Gagal',
      text: 'Harga Jual tidak boleh lebih kecil dari Harga Modal!'
    });
    return;
  }

  if (stock < 0) {
    Swal.fire({
      icon: 'error',
      title: 'Validasi Gagal',
      text: 'Stok harus berupa angka positif!'
    });
    return;
  }

  const payload = { name, category, cost_price, sell_price, stock };
  const isEdit = id !== '';
  const url = isEdit ? `/api/products/${id}` : '/api/products';
  const method = isEdit ? 'PUT' : 'POST';

  try {
    const res = await fetch(url, {
      method: method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json();

    if (res.ok) {
      closeProductModal();
      Swal.fire({
        icon: 'success',
        title: isEdit ? 'Produk Diperbarui' : 'Produk Ditambahkan',
        text: data.message,
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 3000
      });
      loadInventoryData(); // Muat ulang tabel
    } else {
      Swal.fire('Error', data.error || 'Gagal menyimpan produk', 'error');
    }
  } catch (err) {
    console.error('Save product error:', err);
    Swal.fire('Error', 'Koneksi ke server terputus', 'error');
  }
}

async function deleteProduct(id, name) {
  const result = await Swal.fire({
    title: 'Hapus Produk?',
    text: `Anda yakin ingin menghapus "${name}"? Tindakan ini tidak dapat dibatalkan dan akan menghapus riwayat penjualan terkait.`,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#d33',
    cancelButtonColor: '#1A1A1A',
    confirmButtonText: 'Ya, Hapus!',
    cancelButtonText: 'Batal'
  });

  if (!result.isConfirmed) return;

  try {
    const res = await fetch(`/api/products/${id}`, { method: 'DELETE' });
    const data = await res.json();

    if (res.ok) {
      Swal.fire({
        icon: 'success',
        title: 'Dihapus!',
        text: data.message,
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 3000
      });
      loadInventoryData();
    } else {
      Swal.fire('Error', data.error || 'Gagal menghapus produk', 'error');
    }
  } catch (err) {
    console.error('Delete product error:', err);
    Swal.fire('Error', 'Gagal memproses penghapusan', 'error');
  }
}


// ==========================================
// TAB 3: INPUT PENJUALAN LOGIC (CART SYSTEM)
// ==========================================
async function loadSalesData() {
  // Set default sale date ke hari ini
  document.getElementById('sale-date').value = new Date().toISOString().split('T')[0];
  
  // Pastikan list produk termuat untuk autocomplete
  await refreshProductCache();
  
  // Kosongkan form & keranjang belanja
  resetSalesForm();
  clearCart();
  
  // Render riwayat transaksi terbaru
  renderSalesHistoryTable();
}

async function refreshProductCache() {
  try {
    const res = await fetch('/api/products');
    if (res.ok) {
      const data = await res.json();
      cachedProducts = data.products;
    }
  } catch (err) {
    console.error('Gagal memperbarui cache produk:', err);
  }
}

function resetSalesForm() {
  document.getElementById('cart-form').reset();
  document.getElementById('sale-product-search').value = '';
  document.getElementById('sale-product-id').value = '';
  document.getElementById('sale-product-preview').classList.add('hidden');
  document.getElementById('qty-warning-text').classList.add('hidden');
  selectedSaleProduct = null;
}

// Dropdown Autocomplete Penjualan
function setupSalesSearchAutocomplete() {
  const searchInput = document.getElementById('sale-product-search');
  const resultsDiv = document.getElementById('sale-search-results');
  
  searchInput.addEventListener('input', () => {
    const val = searchInput.value.toLowerCase().trim();
    resultsDiv.innerHTML = '';
    
    if (!val) {
      resultsDiv.classList.add('hidden');
      return;
    }

    const matches = cachedProducts.filter(p => 
      p.name.toLowerCase().includes(val) || p.sku.toLowerCase().includes(val)
    );

    if (matches.length === 0) {
      resultsDiv.innerHTML = `<div class="px-4 py-3 text-neutral-400 text-sm">Produk tidak ditemukan</div>`;
      resultsDiv.classList.remove('hidden');
      return;
    }

    matches.forEach(p => {
      const itemEl = document.createElement('div');
      itemEl.className = 'px-4 py-2.5 hover:bg-neutral-50 cursor-pointer text-sm flex justify-between items-center transition-colors';
      itemEl.innerHTML = `
        <div>
          <span class="font-bold text-brand-dark">${p.name}</span>
          <span class="font-mono text-xs text-brand-rose ml-2">${p.sku}</span>
        </div>
        <span class="text-xs font-semibold ${p.stock <= 0 ? 'text-rose-500' : 'text-neutral-500'}">
          Stok: ${p.stock} pcs
        </span>
      `;

      itemEl.addEventListener('click', () => {
        selectProductForSale(p);
        resultsDiv.classList.add('hidden');
      });

      resultsDiv.appendChild(itemEl);
    });

    resultsDiv.classList.remove('hidden');
  });

  // Tutup dropdown jika klik di luar area
  document.addEventListener('click', (e) => {
    if (e.target !== searchInput && e.target !== resultsDiv) {
      resultsDiv.classList.add('hidden');
    }
  });
}

function selectProductForSale(product) {
  selectedSaleProduct = product;
  document.getElementById('sale-product-id').value = product.id;
  document.getElementById('sale-product-search').value = `${product.name} (${product.sku})`;
  
  // Render Preview Card
  document.getElementById('preview-sku').textContent = product.sku;
  document.getElementById('preview-name').textContent = product.name;
  document.getElementById('preview-price').textContent = formatRupiah(product.sell_price);
  
  const stockEl = document.getElementById('preview-stock');
  stockEl.textContent = `${product.stock} pcs`;
  if (product.stock <= 5) {
    stockEl.className = 'font-bold text-rose-500';
  } else {
    stockEl.className = 'font-bold text-neutral-900';
  }

  document.getElementById('sale-product-preview').classList.remove('hidden');
  document.getElementById('sale-quantity').value = '';
  document.getElementById('qty-warning-text').classList.add('hidden');
  
  // Focus ke input quantity
  document.getElementById('sale-quantity').focus();
}

function handleSalesQuantityChange(e) {
  const qty = parseInt(e.target.value, 10);
  const warningEl = document.getElementById('qty-warning-text');
  
  if (!selectedSaleProduct) return;

  warningEl.classList.add('hidden');

  if (isNaN(qty) || qty <= 0) return;

  // Cek juga akumulasi qty jika barang sudah ada di keranjang
  const existingItem = salesCart.find(item => item.product_id === selectedSaleProduct.id);
  const existingQty = existingItem ? existingItem.quantity : 0;
  const totalQtyRequested = qty + existingQty;

  if (totalQtyRequested > selectedSaleProduct.stock) {
    warningEl.textContent = `Peringatan: Total pesanan (${totalQtyRequested} pcs) melebihi stok tersedia (${selectedSaleProduct.stock} pcs).`;
    warningEl.classList.remove('hidden');
  }
}

// 1. Tambah Produk ke Keranjang Belanja (Cart)
function handleAddToCart(e) {
  e.preventDefault();
  
  const product_id = parseInt(document.getElementById('sale-product-id').value, 10);
  const quantity = parseInt(document.getElementById('sale-quantity').value, 10);

  if (isNaN(product_id) || !selectedSaleProduct) {
    Swal.fire('Gagal', 'Silakan pilih produk terlebih dahulu.', 'error');
    return;
  }

  if (isNaN(quantity) || quantity <= 0) {
    Swal.fire('Gagal', 'Masukkan kuantitas belanja yang valid (minimal 1).', 'error');
    return;
  }

  // Cek apakah barang sudah ada di keranjang
  const existingIndex = salesCart.findIndex(item => item.product_id === product_id);
  const currentQtyInCart = existingIndex > -1 ? salesCart[existingIndex].quantity : 0;
  const newTotalQty = currentQtyInCart + quantity;

  // Validasi kecukupan stok barang
  if (newTotalQty > selectedSaleProduct.stock) {
    Swal.fire({
      icon: 'error',
      title: 'Stok Tidak Cukup',
      text: `Gagal menambahkan ke keranjang. Total Qty yang diminta (${newTotalQty} pcs) melebihi stok tersedia untuk "${selectedSaleProduct.name}" (${selectedSaleProduct.stock} pcs).`
    });
    return;
  }

  if (existingIndex > -1) {
    // Update Qty jika sudah ada
    salesCart[existingIndex].quantity = newTotalQty;
  } else {
    // Tambah baru ke keranjang
    salesCart.push({
      product_id: selectedSaleProduct.id,
      sku: selectedSaleProduct.sku,
      name: selectedSaleProduct.name,
      sell_price: selectedSaleProduct.sell_price,
      quantity: quantity,
      stock: selectedSaleProduct.stock
    });
  }

  // Bersihkan input pencarian produk
  resetSalesForm();
  renderCartTable();

  // Toast sukses kecil
  Swal.fire({
    icon: 'success',
    title: 'Dimasukkan ke keranjang',
    toast: true,
    position: 'top-end',
    showConfirmButton: false,
    timer: 1500
  });
}

// 2. Render Tabel Keranjang Belanja
function renderCartTable() {
  const tbody = document.getElementById('cart-table-tbody');
  const totalPriceEl = document.getElementById('cart-total-price');
  const checkoutBtn = document.getElementById('checkout-btn');

  tbody.innerHTML = '';
  let grandTotal = 0;

  if (salesCart.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="px-4 py-8 text-center text-neutral-400">Keranjang kasir kosong. Tambahkan barang di sisi kiri.</td>
      </tr>
    `;
    totalPriceEl.textContent = 'Rp 0';
    checkoutBtn.disabled = true;
    return;
  }

  salesCart.forEach((item, index) => {
    const subtotal = item.sell_price * item.quantity;
    grandTotal += subtotal;

    tbody.innerHTML += `
      <tr class="hover:bg-neutral-50/50 transition-colors">
        <td class="whitespace-nowrap px-4 py-3 font-mono text-[11px] font-semibold text-brand-rose">${item.sku}</td>
        <td class="px-4 py-3 font-bold text-neutral-800">${item.name}</td>
        <td class="whitespace-nowrap px-4 py-3 text-right font-mono text-neutral-500">${formatRupiah(item.sell_price)}</td>
        <td class="whitespace-nowrap px-4 py-3 text-center font-bold text-neutral-800">${item.quantity} pcs</td>
        <td class="whitespace-nowrap px-4 py-3 text-right font-mono font-bold text-neutral-900">${formatRupiah(subtotal)}</td>
        <td class="whitespace-nowrap px-4 py-3 text-center">
          <button onclick="removeFromCart(${index})" class="text-rose-500 hover:text-rose-700 p-1 active:scale-90 transition-transform">
            <i class="fa-solid fa-xmark text-sm"></i>
          </button>
        </td>
      </tr>
    `;
  });

  totalPriceEl.textContent = formatRupiah(grandTotal);
  checkoutBtn.disabled = false;
}

// 3. Hapus item spesifik dari Keranjang
function removeFromCart(index) {
  salesCart.splice(index, 1);
  renderCartTable();
}

// 4. Kosongkan Keranjang Belanja
function clearCart() {
  salesCart = [];
  renderCartTable();
}

// 5. Simpan Checkout / Checkout Penjualan Multiple
async function submitCartCheckout() {
  if (salesCart.length === 0) return;

  const sale_date = document.getElementById('sale-date').value;

  const result = await Swal.fire({
    title: 'Simpan Transaksi?',
    text: `Anda akan memproses penjualan ${salesCart.length} item pakaian dan memotong stok.`,
    icon: 'question',
    showCancelButton: true,
    confirmButtonColor: '#1A1A1A',
    cancelButtonColor: '#d33',
    confirmButtonText: 'Ya, Simpan',
    cancelButtonText: 'Batal'
  });

  if (!result.isConfirmed) return;

  const payload = {
    items: salesCart.map(item => ({
      product_id: item.product_id,
      quantity: item.quantity
    })),
    sale_date: sale_date
  };

  try {
    const res = await fetch('/api/sales', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json();

    if (res.ok) {
      Swal.fire({
        icon: 'success',
        title: 'Checkout Berhasil!',
        text: data.message,
        confirmButtonColor: '#1A1A1A'
      });
      
      clearCart();
      loadSalesData(); // Refresh history
    } else {
      Swal.fire('Gagal Menyimpan', data.error || 'Terjadi kesalahan sistem.', 'error');
    }
  } catch (err) {
    console.error('Checkout error:', err);
    Swal.fire('Error', 'Gagal menghubungkan ke server.', 'error');
  }
}

async function renderSalesHistoryTable() {
  const tbody = document.getElementById('sales-history-tbody');
  tbody.innerHTML = '';

  try {
    const isOwner = currentUser && currentUser.role === 'owner';
    const actionHeaders = document.querySelectorAll('.owner-action-header');
    actionHeaders.forEach(el => {
      if (isOwner) el.classList.remove('hidden');
      else el.classList.add('hidden');
    });

    const res = await fetch('/api/sales');
    if (!res.ok) throw new Error('Gagal mengambil history');
    
    const data = await res.json();

    if (data.sales.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="${isOwner ? 7 : 6}" class="px-4 py-8 text-center text-neutral-400">Belum ada riwayat transaksi penjualan.</td>
        </tr>
      `;
      return;
    }

    data.sales.forEach(sale => {
      let actionCell = '';
      if (isOwner) {
        actionCell = `
          <td class="whitespace-nowrap px-4 py-3 text-center space-x-1.5">
            <button onclick="openEditSaleModal(${sale.id})" class="inline-flex items-center justify-center p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 active:scale-95 transition-all" title="Edit Transaksi">
              <i class="fa-solid fa-pencil text-xs"></i>
            </button>
            <button onclick="deleteSale(${sale.id})" class="inline-flex items-center justify-center p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 active:scale-95 transition-all" title="Hapus Transaksi">
              <i class="fa-solid fa-trash-can text-xs"></i>
            </button>
          </td>
        `;
      }

      tbody.innerHTML += `
        <tr class="hover:bg-neutral-50/50 transition-colors">
          <td class="whitespace-nowrap px-4 py-3 text-neutral-500 font-medium">${sale.sale_date}</td>
          <td class="whitespace-nowrap px-4 py-3 font-mono text-[11px] font-semibold text-neutral-500">${sale.product_sku}</td>
          <td class="px-4 py-3 font-bold text-neutral-800">${sale.product_name}</td>
          <td class="whitespace-nowrap px-4 py-3 text-right font-mono text-neutral-500">${formatRupiah(sale.sell_price)}</td>
          <td class="whitespace-nowrap px-4 py-3 text-center font-bold text-neutral-800">${sale.quantity}</td>
          <td class="whitespace-nowrap px-4 py-3 text-right font-mono font-bold text-brand-dark">${formatRupiah(sale.total_amount)}</td>
          ${actionCell}
        </tr>
      `;
    });

  } catch (err) {
    console.error('Gagal merender data history penjualan:', err);
  }
}


// ==========================================
// TAB 4: GENERATE PRICE TAG LOGIC
// ==========================================
async function loadPriceTagData() {
  await refreshProductCache();
  resetPriceTagView();
}

function resetPriceTagView() {
  document.getElementById('tag-product-search').value = '';
  document.getElementById('tag-product-id').value = '';
  selectedTagProduct = null;
  selectedTagSize = 'ALL SIZE';
  
  // Reset preview size buttons
  document.querySelectorAll('.tag-size-btn').forEach(btn => {
    if (btn.textContent === 'ALL') {
      btn.className = 'tag-size-btn border border-brand-rose rounded-lg py-2 text-xs font-medium bg-brand-rose/10 text-brand-rose transition-colors';
    } else {
      btn.className = 'tag-size-btn border border-neutral-200 rounded-lg py-2 text-xs font-medium hover:border-brand-rose hover:text-brand-rose transition-colors';
    }
  });

  // Reset Preview Tag
  document.getElementById('tag-preview-sku').textContent = 'MRY-XXXX';
  document.getElementById('tag-preview-name').textContent = 'Nama Produk Terpilih';
  document.getElementById('tag-preview-size').textContent = 'ALL SIZE';
  document.getElementById('tag-preview-price').textContent = 'Rp 0';

  const barcodeSvg = document.getElementById('tag-preview-barcode');
  if (barcodeSvg) barcodeSvg.innerHTML = '';
}

function setupTagSearchAutocomplete() {
  const searchInput = document.getElementById('tag-product-search');
  const resultsDiv = document.getElementById('tag-search-results');

  searchInput.addEventListener('input', () => {
    const val = searchInput.value.toLowerCase().trim();
    resultsDiv.innerHTML = '';
    
    if (!val) {
      resultsDiv.classList.add('hidden');
      return;
    }

    const matches = cachedProducts.filter(p => 
      p.name.toLowerCase().includes(val) || p.sku.toLowerCase().includes(val)
    );

    if (matches.length === 0) {
      resultsDiv.innerHTML = `<div class="px-4 py-3 text-neutral-400 text-sm">Produk tidak ditemukan</div>`;
      resultsDiv.classList.remove('hidden');
      return;
    }

    matches.forEach(p => {
      const itemEl = document.createElement('div');
      itemEl.className = 'px-4 py-2.5 hover:bg-neutral-50 cursor-pointer text-sm flex justify-between items-center transition-colors';
      itemEl.innerHTML = `
        <div>
          <span class="font-bold text-brand-dark">${p.name}</span>
          <span class="font-mono text-xs text-brand-rose ml-2">${p.sku}</span>
        </div>
        <span class="text-xs font-semibold text-neutral-500">${formatRupiah(p.sell_price)}</span>
      `;

      itemEl.addEventListener('click', () => {
        selectProductForTag(p);
        resultsDiv.classList.add('hidden');
      });

      resultsDiv.appendChild(itemEl);
    });

    resultsDiv.classList.remove('hidden');
  });

  document.addEventListener('click', (e) => {
    if (e.target !== searchInput && e.target !== resultsDiv) {
      resultsDiv.classList.add('hidden');
    }
  });
}

function selectProductForTag(product) {
  selectedTagProduct = product;
  document.getElementById('tag-product-id').value = product.id;
  document.getElementById('tag-product-search').value = `${product.name} (${product.sku})`;

  // Update preview tag HTML
  document.getElementById('tag-preview-sku').textContent = product.sku;
  document.getElementById('tag-preview-name').textContent = product.name;
  document.getElementById('tag-preview-price').textContent = formatRupiah(product.sell_price);

  // Generate real barcode using JsBarcode
  try {
    JsBarcode("#tag-preview-barcode", product.sku, {
      format: "CODE128",
      width: 1.8,
      height: 45,
      displayValue: true,
      fontSize: 10,
      font: "monospace",
      textMargin: 4,
      lineColor: "#1A1A1A"
    });
  } catch (err) {
    console.error("Gagal men-generate barcode:", err);
  }
}

function selectTagSize(size) {
  selectedTagSize = size;
  document.getElementById('tag-preview-size').textContent = size;

  // Toggle active styling on size buttons
  document.querySelectorAll('.tag-size-btn').forEach(btn => {
    const btnText = btn.textContent;
    const isAll = btnText === 'ALL' && size === 'ALL SIZE';
    const isMatch = btnText === size;

    if (isMatch || isAll) {
      btn.className = 'tag-size-btn border border-brand-rose rounded-lg py-2 text-xs font-medium bg-brand-rose/10 text-brand-rose transition-colors';
    } else {
      btn.className = 'tag-size-btn border border-neutral-200 rounded-lg py-2 text-xs font-medium hover:border-brand-rose hover:text-brand-rose transition-colors';
    }
  });
}

function triggerPrintTag() {
  if (!selectedTagProduct) {
    Swal.fire({
      icon: 'warning',
      title: 'Pilih Produk',
      text: 'Silakan pilih produk yang ingin dicetak label harganya.'
    });
    return;
  }

  // Panggil window print. CSS media print akan menyembunyikan elemen lainnya.
  window.print();
}


// ==========================================
// HELPER: FORMAT RUPIAH
// ==========================================
function formatRupiah(number) {
  if (number === undefined || number === null) return 'Rp 0';
  return 'Rp ' + number.toLocaleString('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

// ==========================================
// MODUL BARCODE SCANNER LOGIC
// ==========================================
let html5QrCode = null;

function openScannerModal() {
  const scannerModal = document.getElementById('scanner-modal');
  if (!scannerModal) return;
  
  scannerModal.showModal();
  document.getElementById('manual-scan-input').value = '';
  document.getElementById('manual-scan-input').focus();
  
  document.getElementById('scanner-loading').classList.remove('hidden');

  // Bersihkan scanner jika sudah ada instance sebelumnya
  if (html5QrCode) {
    try {
      html5QrCode.clear();
    } catch (e) {
      console.warn("Gagal membersihkan instance scanner:", e);
    }
  }

  html5QrCode = new Html5Qrcode("reader");
  const qrCodeSuccessCallback = (decodedText, decodedResult) => {
    handleBarcodeScanned(decodedText);
    closeScannerModal();
  };
  const config = { fps: 10, qrbox: { width: 250, height: 120 } };

  html5QrCode.start({ facingMode: "environment" }, config, qrCodeSuccessCallback)
    .then(() => {
      document.getElementById('scanner-loading').classList.add('hidden');
    })
    .catch(err => {
      console.warn("Kamera gagal diakses, menggunakan input manual/simulasi.", err);
      const loadingEl = document.getElementById('scanner-loading');
      if (loadingEl) {
        loadingEl.innerHTML = `
          <div class="flex flex-col items-center justify-center text-center p-4">
            <i class="fa-solid fa-video-slash text-2xl text-neutral-400 mb-1"></i>
            <span class="text-[10px] text-neutral-400">Kamera tidak aktif / terblokir</span>
          </div>
        `;
      }
    });
}

function closeScannerModal() {
  const scannerModal = document.getElementById('scanner-modal');
  if (!scannerModal) return;
  
  scannerModal.close();
  if (html5QrCode && html5QrCode.isScanning) {
    html5QrCode.stop().then(() => {
      html5QrCode.clear();
    }).catch(err => console.error("Gagal menghentikan kamera:", err));
  }
}

function handleManualScanKeyPress(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    const skuVal = e.target.value.trim().toUpperCase();
    if (skuVal) {
      handleBarcodeScanned(skuVal);
      closeScannerModal();
    }
  }
}

function handleBarcodeScanned(sku) {
  const product = cachedProducts.find(p => p.sku.toUpperCase() === sku.toUpperCase());
  if (product) {
    selectProductForSale(product);
    Swal.fire({
      icon: 'success',
      title: 'Barcode Terdeteksi',
      text: `${product.name} (${product.sku}) berhasil dimuat.`,
      toast: true,
      position: 'top-end',
      showConfirmButton: false,
      timer: 2000
    });
  } else {
    Swal.fire({
      icon: 'error',
      title: 'Barcode Tidak Dikenal',
      text: `Produk dengan SKU "${sku}" tidak terdaftar di sistem.`,
      confirmButtonColor: '#1A1A1A'
    });
  }
}

// ==========================================
// MODUL KELOLA PENGGUNA (USERS MANAGEMENT)
// ==========================================

async function loadUsersData() {
  const tbody = document.getElementById('users-table-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  try {
    const res = await fetch('/api/users');
    if (!res.ok) throw new Error('Gagal mengambil daftar pengguna.');
    const data = await res.json();

    if (data.users.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="4" class="px-4 py-6 text-center text-neutral-400">Tidak ada pengguna terdaftar.</td>
        </tr>
      `;
      return;
    }

    data.users.forEach(user => {
      const isSelf = currentUser && currentUser.id === user.id;
      const deleteButton = isSelf 
        ? `<span class="text-neutral-300 italic text-[11px]">Sedang Aktif</span>`
        : `<button onclick="deleteUser(${user.id}, '${user.fullname}')" class="inline-flex items-center justify-center p-2 rounded-lg text-rose-600 hover:bg-rose-50 active:scale-95 transition-all" title="Hapus Pengguna">
            <i class="fa-solid fa-trash-can text-sm"></i>
          </button>`;

      const roleBadge = user.role === 'owner' 
        ? `<span class="inline-flex items-center rounded-full bg-brand-rose/10 text-brand-rose px-2.5 py-0.5 text-xs font-semibold uppercase">Owner</span>`
        : `<span class="inline-flex items-center rounded-full bg-neutral-100 text-neutral-800 px-2.5 py-0.5 text-xs font-semibold uppercase">Karyawan</span>`;

      tbody.innerHTML += `
        <tr class="hover:bg-neutral-50/50 transition-colors">
          <td class="px-4 py-3 font-bold text-neutral-900">${user.fullname}</td>
          <td class="px-4 py-3 font-mono text-neutral-500">${user.username}</td>
          <td class="px-4 py-3">${roleBadge}</td>
          <td class="px-4 py-3 text-center">${deleteButton}</td>
        </tr>
      `;
    });
  } catch (err) {
    console.error('Error load users:', err);
    Swal.fire('Error', 'Gagal memuat data pengguna', 'error');
  }
}

async function handleUserFormSubmit(e) {
  e.preventDefault();
  
  const fullname = document.getElementById('user-fullname-input').value;
  const username = document.getElementById('user-username-input').value;
  const password = document.getElementById('user-password-input').value;
  const role = document.getElementById('user-role-select').value;

  if (!fullname || !username || !password || !role) {
    Swal.fire('Error', 'Semua kolom wajib diisi.', 'error');
    return;
  }

  const payload = { fullname, username, password, role };

  try {
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json();

    if (res.ok) {
      document.getElementById('user-form').reset();
      Swal.fire({
        icon: 'success',
        title: 'Pengguna Ditambahkan',
        text: data.message,
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 3000
      });
      loadUsersData();
    } else {
      Swal.fire('Error', data.error || 'Gagal menambahkan pengguna.', 'error');
    }
  } catch (err) {
    console.error('Error adding user:', err);
    Swal.fire('Error', 'Koneksi ke server terputus.', 'error');
  }
}

async function deleteUser(id, fullname) {
  const result = await Swal.fire({
    title: 'Hapus Pengguna?',
    text: `Apakah Anda yakin ingin menghapus akses sistem untuk "${fullname}"?`,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#d33',
    cancelButtonColor: '#1A1A1A',
    confirmButtonText: 'Ya, Hapus!',
    cancelButtonText: 'Batal'
  });

  if (!result.isConfirmed) return;

  try {
    const res = await fetch(`/api/users/${id}`, { method: 'DELETE' });
    const data = await res.json();

    if (res.ok) {
      Swal.fire({
        icon: 'success',
        title: 'Dihapus!',
        text: data.message,
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 3000
      });
      loadUsersData();
    } else {
      Swal.fire('Error', data.error || 'Gagal menghapus pengguna.', 'error');
    }
  } catch (err) {
    console.error('Delete user error:', err);
    Swal.fire('Error', 'Gagal memproses penghapusan.', 'error');
  }
}


// ==========================================
// LOGIKA EDIT & HAPUS PENJUALAN (OWNER)
// ==========================================

let activeEditingSale = null;

async function openEditSaleModal(saleId) {
  try {
    const res = await fetch('/api/sales');
    if (!res.ok) throw new Error('Gagal memuat riwayat penjualan.');
    const data = await res.json();
    
    const sale = data.sales.find(s => s.id === saleId);
    if (!sale) {
      Swal.fire('Error', 'Detail transaksi tidak ditemukan.', 'error');
      return;
    }

    // Ambil data produk terkait untuk mengetahui stok saat ini
    const prodRes = await fetch('/api/products');
    if (!prodRes.ok) throw new Error('Gagal memuat data produk.');
    const prodData = await prodRes.json();
    const product = prodData.products.find(p => p.id === sale.product_id);
    const currentStock = product ? product.stock : 0;

    activeEditingSale = sale;

    document.getElementById('edit-sale-id').value = sale.id;
    document.getElementById('edit-sale-product-id').value = sale.product_id;
    document.getElementById('edit-sale-product-name').textContent = `${sale.product_name} (${sale.product_sku})`;
    document.getElementById('edit-sale-product-stock').textContent = `${currentStock} pcs`;
    document.getElementById('edit-sale-old-qty').textContent = `${sale.quantity} pcs`;
    document.getElementById('edit-sale-qty-input').value = sale.quantity;

    const modal = document.getElementById('sale-edit-modal');
    if (modal) modal.showModal();
  } catch (err) {
    console.error('Error opening edit sale modal:', err);
    Swal.fire('Error', 'Gagal mengambil detail transaksi.', 'error');
  }
}

function closeEditSaleModal() {
  const modal = document.getElementById('sale-edit-modal');
  if (modal) modal.close();
  activeEditingSale = null;
}

async function handleEditSaleFormSubmit(e) {
  e.preventDefault();

  if (!activeEditingSale) return;

  const saleId = document.getElementById('edit-sale-id').value;
  const newQty = parseInt(document.getElementById('edit-sale-qty-input').value, 10);

  if (isNaN(newQty) || newQty <= 0) {
    Swal.fire('Error', 'Masukkan kuantitas baru yang valid.', 'error');
    return;
  }

  try {
    const res = await fetch(`/api/sales/${saleId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity: newQty })
    });

    const data = await res.json();

    if (res.ok) {
      closeEditSaleModal();
      Swal.fire({
        icon: 'success',
        title: 'Transaksi Diperbarui',
        text: data.message,
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 3000
      });
      // Refresh riwayat & data dashboard
      renderSalesHistoryTable();
      if (activeTab === 'dashboard') {
        loadDashboardData();
      }
    } else {
      Swal.fire('Gagal memperbarui', data.error || 'Terjadi kesalahan sistem.', 'error');
    }
  } catch (err) {
    console.error('Error updating sale transaction:', err);
    Swal.fire('Error', 'Koneksi ke server terputus.', 'error');
  }
}

async function deleteSale(saleId) {
  const result = await Swal.fire({
    title: 'Hapus Transaksi Penjualan?',
    text: 'Apakah Anda yakin ingin menghapus transaksi penjualan ini? Stok produk akan dikembalikan dan nominal transaksi akan dikurangi dari omset.',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#d33',
    cancelButtonColor: '#1A1A1A',
    confirmButtonText: 'Ya, Hapus!',
    cancelButtonText: 'Batal'
  });

  if (!result.isConfirmed) return;

  try {
    const res = await fetch(`/api/sales/${saleId}`, { method: 'DELETE' });
    const data = await res.json();

    if (res.ok) {
      Swal.fire({
        icon: 'success',
        title: 'Transaksi Dihapus',
        text: data.message,
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 3000
      });
      // Refresh riwayat & data dashboard
      renderSalesHistoryTable();
      if (activeTab === 'dashboard') {
        loadDashboardData();
      }
    } else {
      Swal.fire('Error', data.error || 'Gagal menghapus transaksi.', 'error');
    }
  } catch (err) {
    console.error('Delete sale error:', err);
    Swal.fire('Error', 'Gagal memproses penghapusan.', 'error');
  }
}
