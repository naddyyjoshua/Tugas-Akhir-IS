
"use client";

import { useEffect, useState } from "react";
import styles from "./page.module.css";

const API = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

const emptyForm = {
  item_id: "",
  kode_barang: "",
  nama_produk: "",
  kategori: "",
  stok: "",
  harga: "",
  satuan: "",
};

export default function Home() {
  const [token, setToken] = useState("");
  const [ready, setReady] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setToken(localStorage.getItem("token") || "");
    setReady(true);
  }, []);

  const notify = (text, isError = false) => {
    setMessage(text);
    setError(isError);
  };

  async function getData(response) {
    const text = await response.text();
    try {
      return text ? JSON.parse(text) : {};
    } catch {
      return { detail: text };
    }
  }

  async function login(e) {
    e.preventDefault();
    setLoading(true);

    try {
      const response = await fetch(`${API}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await getData(response);
      if (!response.ok) throw new Error(data.detail || "Login gagal.");

      localStorage.setItem("token", data.access_token);
      setToken(data.access_token);
      setPassword("");
      notify("Login berhasil!");
    } catch (err) {
      notify(err.message, true);
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    localStorage.removeItem("token");
    setToken("");
    setItems([]);
    setForm(emptyForm);
    setEditingId(null);
    notify("Kamu berhasil logout.");
  }

  async function fetchItems() {
    try {
      const response = await fetch(`${API}/items`);
      const data = await getData(response);

      if (!response.ok) {
        throw new Error(data.detail || "Gagal mengambil data.");
      }

      setItems(Array.isArray(data) ? data : data.items || []);
    } catch (err) {
      notify(
        `Gagal mengambil data: ${err.message}. Periksa endpoint GET /items pada backend.`,
        true
      );
    }
  }

  useEffect(() => {
    if (token) fetchItems();
  }, [token]);

  function changeForm(e) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  function resetForm() {
    setForm(emptyForm);
    setEditingId(null);
  }

  async function saveItem(e) {
    e.preventDefault();

    const id = Number(form.item_id);

    if (!Number.isInteger(id) || id <= 0) {
      return notify("ID item harus berupa angka positif.", true);
    }

    if (!form.nama_produk.trim()) {
      return notify("Nama produk wajib diisi.", true);
    }

    const payload = {
      kode_barang: form.kode_barang || null,
      nama_produk: form.nama_produk,
      kategori: form.kategori || null,
      stok: form.stok === "" ? null : Number(form.stok),
      harga: form.harga === "" ? null : Number(form.harga),
      satuan: form.satuan || null,
    };

    setLoading(true);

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

      const data = await getData(response);
      if (!response.ok) throw new Error(data.detail || "Gagal menyimpan.");

      notify(data.message || "Produk berhasil disimpan.");
      resetForm();
      await fetchItems();
    } catch (err) {
      notify(err.message, true);
    } finally {
      setLoading(false);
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
      harga: item.harga ?? "",
      satuan: item.satuan || "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function deleteItem(id) {
    if (!window.confirm(`Hapus produk dengan ID ${id}?`)) return;

    setLoading(true);

    try {
      const response = await fetch(`${API}/items/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await getData(response);
      if (!response.ok) throw new Error(data.detail || "Gagal menghapus.");

      notify(data.message || "Produk berhasil dihapus.");
      if (editingId === id) resetForm();
      await fetchItems();
    } catch (err) {
      notify(err.message, true);
    } finally {
      setLoading(false);
    }
  }

  if (!ready) return null;

  if (!token) {
    return (
      <main className={styles.loginPage}>
        <section className={styles.loginLeft}>
          <div className={styles.loginCard}>
            <div className={styles.logoMark}>A</div>
            <p className={styles.eyebrow}>ALFASTOCK · INVENTORY SYSTEM</p>
            <h1>Selamat datang<span>.</span></h1>
            <p className={styles.loginIntro}>
              Masuk ke akun kamu untuk mengelola persediaan produk toko
              dengan mudah dan teratur.
            </p>

            {message && (
              <div className={`${styles.alert} ${error ? styles.alertError : styles.alertSuccess}`}>
                {message}
              </div>
            )}

            <form onSubmit={login} className={styles.loginForm}>
              <label>Username</label>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Masukkan username"
                autoComplete="username"
                required
              />

              <label>Password</label>
              <div className={styles.passwordField}>
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  autoComplete="current-password"
                  required
                />
                <button type="button" onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? "Sembunyikan" : "Lihat"}
                </button>
              </div>

              <button className={styles.loginButton} disabled={loading}>
                {loading ? "Memeriksa akun..." : "Masuk ke Dashboard"}
                <span>→</span>
              </button>
            </form>

            <p className={styles.loginFoot}>TUGAS AKHIR · INTEGRASI SISTEM</p>
          </div>
        </section>

        <aside className={styles.loginAside}>
          <div className={styles.asideTop}>
            <div className={styles.asideLogo}>A</div>
            <span>ALFASTOCK</span>
          </div>

          <div className={styles.asideContent}>
            <p className={styles.asideEyebrow}>STOCK MANAGEMENT MADE SIMPLE</p>
            <h2>Kelola stok.<br />Lebih <em>terarah.</em></h2>
            <p>
              Satu tempat untuk memantau produk, memperbarui persediaan,
              dan menjaga data toko tetap tertata.
            </p>
          </div>

          <div className={styles.palette}>
            <span title="Fudge Brownie" />
            <span title="Banana Cream" />
            <span title="Strawberry Cream" />
            <span title="Pistachio" />
          </div>
          <div className={styles.asideNote}>SIMPLE · NEAT · INTEGRATED</div>
        </aside>
      </main>
    );
  }

  const totalStock = items.reduce(
    (sum, item) => sum + (Number(item.stok) || 0), 0
  );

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
          <button className={styles.logoutButton} onClick={logout}>Keluar</button>
        </div>
      </header>

      <section className={styles.hero}>
        <p className={styles.eyebrow}>TUGAS AKHIR INTEGRASI SISTEM</p>
        <h1>Dashboard <span>Persediaan.</span></h1>
        <p>Kelola dan pantau data produk toko dari satu dashboard.</p>
        <div className={styles.heroStamp}>AS</div>
      </section>

      {message && (
        <div className={`${styles.alert} ${error ? styles.alertError : styles.alertSuccess}`}>
          {message}
        </div>
      )}

      <section className={styles.stats}>
        <article className={styles.statCard}>
          <span className={styles.statIcon}>▦</span>
          <p>Total Produk</p>
          <strong>{items.length}</strong>
          <small>Produk tercatat dalam sistem</small>
        </article>
        <article className={`${styles.statCard} ${styles.statPeach}`}>
          <span className={styles.statIcon}>▤</span>
          <p>Total Stok</p>
          <strong>{totalStock.toLocaleString("id-ID")}</strong>
          <small>Akumulasi unit persediaan</small>
        </article>
        <article className={`${styles.statCard} ${styles.statPistachio}`}>
          <span className={styles.statIcon}>✓</span>
          <p>Status Sistem</p>
          <strong className={styles.onlineText}>Aktif</strong>
          <small>Login JWT berhasil</small>
        </article>
      </section>

      <section className={styles.mainGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div>
              <p className={styles.sectionEyebrow}>FORMULIR PRODUK</p>
              <h2>{editingId === null ? "Tambah Produk" : "Ubah Produk"}</h2>
            </div>
            <span className={styles.methodBadge}>
              {editingId === null ? "POST" : "PUT"}
            </span>
          </div>

          <form onSubmit={saveItem} className={styles.productForm}>
            <div className={styles.field}>
              <label>ID Item</label>
              <input name="item_id" type="number" min="1" value={form.item_id}
                onChange={changeForm} disabled={editingId !== null} required />
            </div>
            <div className={styles.field}>
              <label>Kode Barang</label>
              <input name="kode_barang" value={form.kode_barang}
                onChange={changeForm} placeholder="ALF001" />
            </div>
            <div className={`${styles.field} ${styles.fullWidth}`}>
              <label>Nama Produk</label>
              <input name="nama_produk" value={form.nama_produk}
                onChange={changeForm} placeholder="Nama produk" required />
            </div>
            <div className={styles.field}>
              <label>Kategori</label>
              <input name="kategori" value={form.kategori}
                onChange={changeForm} placeholder="Minuman" />
            </div>
            <div className={styles.field}>
              <label>Satuan</label>
              <input name="satuan" value={form.satuan}
                onChange={changeForm} placeholder="pcs / botol / dus" />
            </div>
            <div className={styles.field}>
              <label>Jumlah Stok</label>
              <input name="stok" type="number" min="0" value={form.stok}
                onChange={changeForm} placeholder="0" />
            </div>
            <div className={styles.field}>
              <label>Harga (Rp)</label>
              <input name="harga" type="number" min="0" value={form.harga}
                onChange={changeForm} placeholder="0" />
            </div>
            <div className={`${styles.formButtons} ${styles.fullWidth}`}>
              <button className={styles.primaryButton} disabled={loading}>
                {loading ? "Memproses..." : editingId === null ? "+ Tambah Produk" : "Simpan Perubahan"}
              </button>
              {editingId !== null && (
                <button type="button" className={styles.cancelButton} onClick={resetForm}>
                  Batal
                </button>
              )}
            </div>
          </form>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div>
              <p className={styles.sectionEyebrow}>DATABASE PERSEDIAAN</p>
              <h2>Daftar Produk</h2>
            </div>
            <button className={styles.refreshButton} onClick={fetchItems}>↻ Refresh</button>
          </div>

          <div className={styles.tableContainer}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>ID</th><th>Produk</th><th>Kategori</th>
                  <th>Stok</th><th>Harga</th><th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan="6" className={styles.emptyState}>
                      Belum ada data produk.
                    </td>
                  </tr>
                ) : items.map((item) => (
                  <tr key={item.item_id}>
                    <td>#{item.item_id}</td>
                    <td>
                      <strong>{item.nama_produk || "-"}</strong>
                      <small>{item.kode_barang || "Tanpa kode barang"}</small>
                    </td>
                    <td>{item.kategori || "-"}</td>
                    <td>{item.stok ?? "-"} {item.satuan || ""}</td>
                    <td>{item.harga == null ? "-" :
                      `Rp ${Number(item.harga).toLocaleString("id-ID")}`}</td>
                    <td>
                      <div className={styles.rowActions}>
                        <button onClick={() => editItem(item)}>Edit</button>
                        <button className={styles.deleteButton}
                          onClick={() => deleteItem(item.item_id)} disabled={loading}>
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.tableCaption}>
            GET · POST · PUT · DELETE — pengelolaan data melalui FastAPI.
          </p>
        </section>
      </section>

      <footer className={styles.footer}>
        ALFASTOCK <span>✦</span> TUGAS AKHIR INTEGRASI SISTEM
      </footer>
    </main>
  );
}
