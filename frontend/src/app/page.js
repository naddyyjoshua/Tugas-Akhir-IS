
"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import styles from "./page.module.css";
import ManajemenStok from "./components/ManajemenStok";

const CONFIGURED_API_URL = (process.env.NEXT_PUBLIC_API_URL || "")
  .trim()
  .replace(/\/$/, "");

const API = (() => {
  if (CONFIGURED_API_URL) return CONFIGURED_API_URL;
  if (typeof window === "undefined") return "";

  if (window.location.port === "3000") {
    return `${window.location.protocol}//${window.location.hostname}:8000`;
  }

  if (window.location.protocol === "file:") {
    return "http://127.0.0.1:8000";
  }

  return "";
})();

const TOKEN_STORAGE_KEY = "token";
const TOKEN_CHANGE_EVENT = "token-change";

const subscribeToTokenChanges = (onChange) => {
  if (typeof window === "undefined") return () => {};

  const handleChange = () => onChange();

  window.addEventListener("storage", handleChange);
  window.addEventListener(TOKEN_CHANGE_EVENT, handleChange);

  return () => {
    window.removeEventListener("storage", handleChange);
    window.removeEventListener(TOKEN_CHANGE_EVENT, handleChange);
  };
};

const getStoredToken = () => {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(TOKEN_STORAGE_KEY) || "";
};

const getServerToken = () => "";

const storeToken = (tokenValue) => {
  if (tokenValue) {
    localStorage.setItem(TOKEN_STORAGE_KEY, tokenValue);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }

  window.dispatchEvent(new Event(TOKEN_CHANGE_EVENT));
};

const CATEGORY_OPTIONS = [
  "Makanan",
  "Minuman",
  "Kebutuhan Rumah Tangga",
  "Obat dan Kesehatan",
  "Kebutuhan Dapur",
];

const UNIT_OPTIONS = ["pcs", "botol", "dus"];

const emptyForm = {
  item_id: "",
  kode_barang: "",
  nama_produk: "",
  kategori: "",
  stok: "",
  harga: "",
  satuan: "",
};

const formatRupiahInput = (value) => {
  const digits = String(value).replace(/\D/g, "");
  if (!digits) return "";
  return Number(digits).toLocaleString("id-ID");
};

const parseRupiahInput = (value) => {
  const digits = String(value).replace(/\D/g, "");
  return digits === "" ? null : Number(digits);
};

async function readResponse(response) {
  const text = await response.text();

  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { detail: text };
  }
}

export default function Home() {
  const token = useSyncExternalStore(
    subscribeToTokenChanges,
    getStoredToken,
    getServerToken
  );

  const [activeView, setActiveView] = useState("dashboard");

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [items, setItems] = useState([]);
  const [lowStockItems, setLowStockItems] = useState([]);
  const [recentMovements, setRecentMovements] = useState([]);

  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);

  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  function notify(text, isError = false) {
    setMessage(text);
    setError(isError);
  }

  async function login(event) {
    event.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      const response = await fetch(`${API}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await readResponse(response);

      if (!response.ok) {
        throw new Error(data.detail || "Login gagal.");
      }

      storeToken(data.access_token);
      setPassword("");
      notify("Login berhasil!");
    } catch (err) {
      const hint =
        err.message === "Failed to fetch"
          ? `Tidak bisa terhubung ke server (${API || "http://127.0.0.1:8000"}). Pastikan backend berjalan.`
          : err.message;

      notify(hint, true);
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    storeToken("");
    setItems([]);
    setLowStockItems([]);
    setRecentMovements([]);
    setForm(emptyForm);
    setEditingId(null);
    setActiveView("dashboard");
    notify("Kamu berhasil logout.");
  }

  async function loadDashboardData() {
    try {
      const [
        itemsResponse,
        lowStockResponse,
        movementsResponse,
      ] = await Promise.all([
        fetch(`${API}/items`),
        fetch(`${API}/low-stock`),
        fetch(`${API}/stock-movements`),
      ]);

      const [
        itemsData,
        lowStockData,
        movementsData,
      ] = await Promise.all([
        readResponse(itemsResponse),
        readResponse(lowStockResponse),
        readResponse(movementsResponse),
      ]);

      if (!itemsResponse.ok) {
        throw new Error(itemsData.detail || "Gagal mengambil data produk.");
      }

      if (!lowStockResponse.ok) {
        throw new Error(lowStockData.detail || "Gagal mengambil stok menipis.");
      }

      if (!movementsResponse.ok) {
        throw new Error(movementsData.detail || "Gagal mengambil riwayat stok.");
      }

      setItems(itemsData.items || []);
      setLowStockItems(lowStockData.items || []);
      setRecentMovements(movementsData.movements || []);
    } catch (err) {
      notify(`Gagal memuat Dashboard: ${err.message}`, true);
    }
  }

  async function fetchItems() {
    try {
      const response = await fetch(`${API}/items`);
      const data = await readResponse(response);

      if (!response.ok) {
        throw new Error(data.detail || "Gagal mengambil data produk.");
      }

      setItems(data.items || []);
    } catch (err) {
      notify(err.message, true);
    }
  }

  useEffect(() => {
    if (!token) return;
    loadDashboardData();
  }, [token]);

  function changeForm(event) {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: name === "harga" ? formatRupiahInput(value) : value,
    }));
  }

  function resetForm() {
    setForm(emptyForm);
    setEditingId(null);
  }

  async function saveItem(event) {
    event.preventDefault();

    const id = Number(form.item_id);

    if (!Number.isInteger(id) || id <= 0) {
      notify("ID item harus berupa angka positif.", true);
      return;
    }

    if (!form.nama_produk.trim()) {
      notify("Nama produk wajib diisi.", true);
      return;
    }

    const payload = {
      kode_barang: form.kode_barang || null,
      nama_produk: form.nama_produk.trim(),
      kategori: form.kategori || null,
      stok: form.stok === "" ? null : Number(form.stok),
      harga: parseRupiahInput(form.harga),
      satuan: form.satuan || null,
    };

    if (
      payload.stok !== null &&
      (!Number.isInteger(payload.stok) || payload.stok < 0)
    ) {
      notify("Stok harus berupa bilangan bulat dan tidak boleh negatif.", true);
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      const targetId = editingId ?? id;

      const response = await fetch(`${API}/items/${targetId}`, {
        method: editingId === null ? "POST" : "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await readResponse(response);

      if (!response.ok) {
        throw new Error(data.detail || "Gagal menyimpan produk.");
      }

      notify(data.message || "Produk berhasil disimpan.");
      resetForm();
      await fetchItems();
    } catch (err) {
      notify(err.message, true);
    } finally {
      setSaving(false);
    }
  }

  function editItem(item) {
    setEditingId(item.item_id);

    setForm({
      item_id: String(item.item_id),
      kode_barang: item.kode_barang || "",
      nama_produk: item.nama_produk || "",
      kategori: item.kategori || "",
      stok: item.stok ?? "",
      harga:
        item.harga == null ? "" : formatRupiahInput(item.harga),
      satuan: item.satuan || "",
    });

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function deleteItem(id) {
    if (!window.confirm(`Hapus produk dengan ID ${id}?`)) return;

    setSaving(true);

    try {
      const response = await fetch(`${API}/items/${id}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await readResponse(response);

      if (!response.ok) {
        throw new Error(data.detail || "Gagal menghapus produk.");
      }

      notify(data.message || "Produk berhasil dihapus.");

      if (editingId === id) {
        resetForm();
      }

      await fetchItems();
    } catch (err) {
      notify(err.message, true);
    } finally {
      setSaving(false);
    }
  }

  const totalStock = items.reduce(
    (total, item) => total + Number(item.stok || 0),
    0
  );

  const totalValue = items.reduce(
    (total, item) =>
      total + Number(item.stok || 0) * Number(item.harga || 0),
    0
  );

  function formatRupiah(value) {
    return `Rp ${Number(value || 0).toLocaleString("id-ID")}`;
  }

  if (!token) {
    return (
      <main className={styles.loginPage}>
        <section className={styles.loginLeft}>
          <div className={styles.loginCard}>
            <div className={styles.logoMark}>A</div>

            <p className={styles.eyebrow}>
              ALFASTOCK · INVENTORY SYSTEM
            </p>

            <h1>Selamat datang<span>.</span></h1>

            <p className={styles.loginIntro}>
              Masuk ke akun kamu untuk mengelola persediaan produk toko
              dengan mudah dan teratur.
            </p>

            {message && (
              <div
                className={`${styles.alert} ${
                  error ? styles.alertError : styles.alertSuccess
                }`}
              >
                {message}
              </div>
            )}

            <form onSubmit={login} className={styles.loginForm}>
              <label>Username</label>

              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Masukkan username"
                autoComplete="username"
                required
              />

              <label>Password</label>

              <div className={styles.passwordField}>
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Masukkan password"
                  autoComplete="current-password"
                  required
                />

                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? "Sembunyikan" : "Lihat"}
                </button>
              </div>

              <button className={styles.loginButton} disabled={loading}>
                {loading ? "Memeriksa akun..." : "Masuk ke Dashboard"}
                <span aria-hidden="true">→</span>
              </button>
            </form>

            <p className={styles.loginFoot}>
              TUGAS AKHIR · INTEGRASI SISTEM
            </p>
          </div>
        </section>

        <aside className={styles.loginAside}>
          <div className={styles.asideTop}>
            <div className={styles.asideLogo}>A</div>
            <span>ALFASTOCK</span>
          </div>

          <div className={styles.asideContent}>
            <p className={styles.asideEyebrow}>
              STOCK MANAGEMENT MADE SIMPLE
            </p>

            <h2>
              Kelola stok.
              <br />
              Lebih <em>terarah.</em>
            </h2>

            <p>
              Satu tempat untuk memantau produk, memperbarui persediaan,
              dan menjaga data toko tetap tertata.
            </p>
          </div>

          <div className={styles.palette}>
            <span />
            <span />
            <span />
            <span />
          </div>

          <div className={styles.asideNote}>
            SIMPLE · NEAT · INTEGRATED
          </div>
        </aside>
      </main>
    );
  }

  return (
    <main className={styles.dashboardPage}>
      <header className={styles.navbar}>
        <div className={styles.brand}>
          <div className={styles.brandLogo}>A</div>

          <div>
            <strong>AlfaStock</strong>
            <small>Inventory Management</small>
          </div>
        </div>

        <div className={styles.navRight}>
          <span className={styles.activeUser}>● Akun aktif</span>

          <button className={styles.logoutButton} onClick={logout}>
            Keluar
          </button>
        </div>
      </header>

      <nav className={styles.menuNav}>
        <button
          className={
            activeView === "dashboard"
              ? styles.activeMenuButton
              : styles.menuButton
          }
          onClick={() => {
            setActiveView("dashboard");
            setMessage("");
            loadDashboardData();
          }}
        >
          Dashboard
        </button>

        <button
          className={
            activeView === "produk"
              ? styles.activeMenuButton
              : styles.menuButton
          }
          onClick={() => {
            setActiveView("produk");
            setMessage("");
            fetchItems();
          }}
        >
          Manajemen Produk
        </button>

        <button
          className={
            activeView === "stok"
              ? styles.activeMenuButton
              : styles.menuButton
          }
          onClick={() => {
            setActiveView("stok");
            setMessage("");
          }}
        >
          Manajemen Stok
        </button>
      </nav>

      {message && (
        <div
          className={`${styles.alert} ${
            error ? styles.alertError : styles.alertSuccess
          }`}
        >
          {message}
        </div>
      )}

      {activeView === "dashboard" && (
        <>
          <section className={styles.hero}>
            <p className={styles.eyebrow}>
              TUGAS AKHIR INTEGRASI SISTEM
            </p>

            <h1>
              Dashboard <span>Persediaan.</span>
            </h1>

            <p>
              Ringkasan kondisi produk dan persediaan toko dalam satu tempat.
            </p>

            <div className={styles.heroStamp}>AS</div>
          </section>

          <section className={styles.stats}>
            <article className={styles.statCard}>
              <span className={styles.statIcon}>▦</span>
              <p>Total Produk</p>
              <strong>{items.length}</strong>
              <small>Produk terdaftar dalam sistem</small>
            </article>

            <article className={`${styles.statCard} ${styles.statPeach}`}>
              <span className={styles.statIcon}>↗</span>
              <p>Total Stok</p>
              <strong>{totalStock.toLocaleString("id-ID")}</strong>
              <small>Akumulasi unit persediaan</small>
            </article>

            <article className={`${styles.statCard} ${styles.statPistachio}`}>
              <span className={styles.statIcon}>Rp</span>
              <p>Nilai Persediaan</p>
              <strong className={styles.dashboardValue}>
                {formatRupiah(totalValue)}
              </strong>
              <small>Perkiraan nilai seluruh stok</small>
            </article>

            <article className={styles.statCard}>
              <span className={styles.statIcon}>!</span>
              <p>Stok Menipis</p>
              <strong>{lowStockItems.length}</strong>
              <small>Produk dengan stok 5 atau kurang</small>
            </article>
          </section>

          <section className={styles.dashboardPanels}>
            <div className={styles.panel}>
              <div className={styles.panelHeading}>
                <div>
                  <p className={styles.sectionEyebrow}>
                    PERLU DIPERHATIKAN
                  </p>
                  <h2>Stok Menipis</h2>
                </div>

                <button
                  className={styles.smallTextButton}
                  onClick={() => setActiveView("stok")}
                >
                  Lihat Manajemen Stok →
                </button>
              </div>

              {lowStockItems.length === 0 ? (
                <div className={styles.emptyState}>
                  Semua stok barang dalam kondisi aman.
                </div>
              ) : (
                <div className={styles.dashboardList}>
                  {lowStockItems.slice(0, 5).map((item) => (
                    <div
                      className={styles.dashboardListItem}
                      key={item.item_id}
                    >
                      <div>
                        <strong>{item.nama_produk}</strong>
                        <small>
                          {item.kode_barang || "Tanpa kode barang"}
                        </small>
                      </div>

                      <span>
                        {item.stok} {item.satuan || "unit"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className={styles.panel}>
              <div className={styles.panelHeading}>
                <div>
                  <p className={styles.sectionEyebrow}>
                    AKTIVITAS TERBARU
                  </p>
                  <h2>Riwayat Stok</h2>
                </div>

                <button
                  className={styles.smallTextButton}
                  onClick={() => setActiveView("stok")}
                >
                  Lihat semua →
                </button>
              </div>

              {recentMovements.length === 0 ? (
                <div className={styles.emptyState}>
                  Belum ada transaksi stok.
                </div>
              ) : (
                <div className={styles.dashboardList}>
                  {recentMovements.slice(0, 5).map((movement) => (
                    <div
                      className={styles.dashboardListItem}
                      key={movement.movement_id}
                    >
                      <div>
                        <strong>{movement.nama_produk || "Produk"}</strong>
                        <small>
                          {movement.jenis} · {movement.created_at}
                        </small>
                      </div>

                      <span>{movement.jumlah}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <footer className={styles.footer}>
            ALFASTOCK <span aria-hidden="true">→</span>
            TUGAS AKHIR INTEGRASI SISTEM
          </footer>
        </>
      )}

      {activeView === "produk" && (
        <>
          <section className={styles.hero}>
            <p className={styles.eyebrow}>DATA BARANG</p>

            <h1>
              Manajemen <span>Produk.</span>
            </h1>

            <p>
              Tambahkan, ubah, dan hapus data identitas produk toko.
            </p>
          </section>

          <section className={styles.mainGrid}>
            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <div>
                  <p className={styles.sectionEyebrow}>FORMULIR PRODUK</p>
                  <h2>
                    {editingId === null ? "Tambah Produk" : "Ubah Produk"}
                  </h2>
                </div>

                <span className={styles.methodBadge}>
                  {editingId === null ? "POST" : "PUT"}
                </span>
              </div>

              <form onSubmit={saveItem} className={styles.productForm}>
                <div className={styles.field}>
                  <label>ID Item</label>
                  <input
                    name="item_id"
                    type="number"
                    min="1"
                    value={form.item_id}
                    onChange={changeForm}
                    disabled={editingId !== null}
                    required
                  />
                </div>

                <div className={styles.field}>
                  <label>Kode Barang</label>
                  <input
                    name="kode_barang"
                    value={form.kode_barang}
                    onChange={changeForm}
                    placeholder="ALF001"
                  />
                </div>

                <div className={`${styles.field} ${styles.fullWidth}`}>
                  <label>Nama Produk</label>
                  <input
                    name="nama_produk"
                    value={form.nama_produk}
                    onChange={changeForm}
                    placeholder="Nama produk"
                    required
                  />
                </div>

                <div className={styles.field}>
                  <label>Kategori</label>
                  <select
                    name="kategori"
                    value={form.kategori}
                    onChange={changeForm}
                  >
                    <option value="">Pilih kategori</option>
                    {CATEGORY_OPTIONS.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={styles.field}>
                  <label>Satuan</label>
                  <select
                    name="satuan"
                    value={form.satuan}
                    onChange={changeForm}
                  >
                    <option value="">Pilih satuan</option>
                    {UNIT_OPTIONS.map((unit) => (
                      <option key={unit} value={unit}>
                        {unit}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={styles.field}>
                  <label>Jumlah Stok Awal</label>
                  <input
                    name="stok"
                    type="number"
                    min="0"
                    value={form.stok}
                    onChange={changeForm}
                    placeholder="0"
                  />
                </div>

                <div className={styles.field}>
                  <label>Harga (Rp)</label>
                  <input
                    name="harga"
                    type="text"
                    inputMode="numeric"
                    value={form.harga}
                    onChange={changeForm}
                    placeholder="0"
                  />
                </div>

                <div className={`${styles.formButtons} ${styles.fullWidth}`}>
                  <button
                    className={styles.primaryButton}
                    disabled={saving}
                  >
                    {saving
                      ? "Memproses..."
                      : editingId === null
                      ? "+ Tambah Produk"
                      : "Simpan Perubahan"}
                  </button>

                  {editingId !== null && (
                    <button
                      type="button"
                      className={styles.cancelButton}
                      onClick={resetForm}
                    >
                      Batal
                    </button>
                  )}
                </div>
              </form>
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHeading}>
                <div>
                  <p className={styles.sectionEyebrow}>
                    DATABASE PERSEDIAAN
                  </p>
                  <h2>Daftar Produk</h2>
                </div>

                <button
                  className={styles.refreshButton}
                  onClick={fetchItems}
                >
                  ↻ Refresh
                </button>
              </div>

              <div className={styles.tableContainer}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Produk</th>
                      <th>Kategori</th>
                      <th>Stok</th>
                      <th>Harga</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>

                  <tbody>
                    {items.length === 0 ? (
                      <tr>
                        <td colSpan="6" className={styles.emptyState}>
                          Belum ada data produk.
                        </td>
                      </tr>
                    ) : (
                      items.map((item) => (
                        <tr key={item.item_id}>
                          <td>#{item.item_id}</td>

                          <td>
                            <strong>{item.nama_produk || "-"}</strong>
                            <small>
                              {item.kode_barang || "Tanpa kode barang"}
                            </small>
                          </td>

                          <td>{item.kategori || "-"}</td>

                          <td>
                            {item.stok ?? "-"} {item.satuan || ""}
                          </td>

                          <td>
                            {item.harga == null
                              ? "-"
                              : formatRupiah(item.harga)}
                          </td>

                          <td>
                            <div className={styles.rowActions}>
                              <button onClick={() => editItem(item)}>
                                Edit
                              </button>

                              <button
                                className={styles.deleteButton}
                                onClick={() => deleteItem(item.item_id)}
                                disabled={saving}
                              >
                                Hapus
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <p className={styles.tableCaption}>
                Pengelolaan data produk melalui API FastAPI.
              </p>
            </section>
          </section>

          <footer className={styles.footer}>
            ALFASTOCK <span aria-hidden="true">→</span> MANAJEMEN PRODUK
          </footer>
        </>
      )}

      {activeView === "stok" && (
        <ManajemenStok token={token} apiUrl={API} />
      )}
    </main>
  );
}
