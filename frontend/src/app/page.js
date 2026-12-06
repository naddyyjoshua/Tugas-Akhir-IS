"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import styles from "./page.module.css";

const CONFIGURED_API_URL = process.env.NEXT_PUBLIC_API_URL;
const API =
  CONFIGURED_API_URL && !/127\.0\.0\.1|localhost/.test(CONFIGURED_API_URL)
    ? CONFIGURED_API_URL
    : typeof window !== "undefined"
      ? `${window.location.protocol}//${window.location.hostname}:8000`
      : "http://127.0.0.1:8000";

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
  if (tokenValue) localStorage.setItem(TOKEN_STORAGE_KEY, tokenValue);
  else localStorage.removeItem(TOKEN_STORAGE_KEY);
  window.dispatchEvent(new Event(TOKEN_CHANGE_EVENT));
};

const emptyForm = {
  id: "",
  name: "",
  nuptk: "",
  umur: "",
  stok: "",
  description: "",
};

export default function Home() {
  const token = useSyncExternalStore(subscribeToTokenChanges, getStoredToken, getServerToken);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);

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
      storeToken(data.access_token);
      setPassword("");
      notify("Login berhasil!");
    } catch (err) {
      notify(err.message, true);
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    storeToken("");
    setItems([]);
    setForm(emptyForm);
    setEditingId(null);
    notify("Kamu berhasil logout.");
  }

  async function fetchItems() {
    try {
      const response = await fetch(`${API}/items`);
      const data = await getData(response);
      if (!response.ok) throw new Error(data.detail || "Gagal mengambil data.");
      setItems(Array.isArray(data) ? data : data.items || []);
    } catch (err) {
      notify(`Gagal mengambil data: ${err.message}. Pastikan backend berjalan di port 8000.`, true);
    }
  }

  useEffect(() => {
    if (!token) return;
    let isActive = true;
    fetch(`${API}/items`)
      .then(async (response) => {
        const data = await getData(response);
        if (!response.ok) throw new Error(data.detail || "Gagal mengambil data.");
        if (isActive) setItems(Array.isArray(data) ? data : data.items || []);
      })
      .catch((err) => {
        if (isActive) notify(`Gagal mengambil data: ${err.message}. Pastikan backend berjalan di port 8000.`, true);
      });
    return () => { isActive = false; };
  }, [token]);

  function changeForm(e) {
    const { name, value } = e.target;
    setForm({ ...form, [name]: value });
  }

  function resetForm() {
    setForm(emptyForm);
    setEditingId(null);
  }

  async function saveItem(e) {
    e.preventDefault();
    const id = Number(form.id);
    if (!Number.isInteger(id) || id <= 0) return notify("ID item harus berupa angka positif.", true);
    if (!form.name.trim()) return notify("Nama barang wajib diisi.", true);
    if (!form.nuptk.trim()) return notify("NUPTK/Kode barang wajib diisi.", true);

    const payload = {
      name: form.name,
      nuptk: form.nuptk,
      umur: form.umur === "" ? null : Number(form.umur),
      stok: form.stok === "" ? 0 : Number(form.stok),
      description: form.description || null,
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
      notify(data.message || "Barang berhasil disimpan.");
      resetForm();
      await fetchItems();
    } catch (err) {
      notify(err.message, true);
    } finally {
      setLoading(false);
    }
  }

  function editItem(item) {
    setEditingId(item.id);
    setForm({
      id: String(item.id),
      name: item.name || "",
      nuptk: item.nuptk || "",
      umur: item.umur ?? "",
      stok: item.stok ?? "",
      description: item.description || "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function deleteItem(id) {
    if (!window.confirm(`Hapus barang dengan ID ${id}?`)) return;
    setLoading(true);
    try {
      const response = await fetch(`${API}/items/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await getData(response);
      if (!response.ok) throw new Error(data.detail || "Gagal menghapus.");
      notify(data.message || "Barang berhasil dihapus.");
      if (editingId === id) resetForm();
      await fetchItems();
    } catch (err) {
      notify(err.message, true);
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <main className={styles.loginPage}>
        <section className={styles.loginLeft}>
          <div className={styles.loginCard}>
            <div className={styles.logoMark}>A</div>
            <p className={styles.eyebrow}>ALFASTOCK - INVENTORY SYSTEM</p>
            <h1>Selamat datang<span>.</span></h1>
            <p className={styles.loginIntro}>
              Masuk untuk mengelola persediaan barang dengan mudah dan teratur.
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
              </button>
            </form>

            <p className={styles.loginFoot}>TUGAS AKHIR - INTEGRASI SISTEM</p>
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
            <p>Satu tempat untuk memantau barang, memperbarui persediaan, dan menjaga data tetap tertata.</p>
          </div>
          <div className={styles.palette}>
            <span title="Fudge Brownie" />
            <span title="Banana Cream" />
            <span title="Strawberry Cream" />
            <span title="Pistachio" />
          </div>
          <div className={styles.asideNote}>SIMPLE - NEAT - INTEGRATED</div>
        </aside>
      </main>
    );
  }

  const totalStock = items.reduce((sum, item) => sum + (Number(item.stok) || 0), 0);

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
          <span className={styles.activeUser}>Akun aktif</span>
          <button className={styles.logoutButton} onClick={logout}>Keluar</button>
        </div>
      </header>

      <section className={styles.hero}>
        <p className={styles.eyebrow}>TUGAS AKHIR INTEGRASI SISTEM</p>
        <h1>Dashboard <span>Persediaan.</span></h1>
        <p>Kelola dan pantau data stock barang dari satu dashboard.</p>
        <div className={styles.heroStamp}>AS</div>
      </section>

      {message && (
        <div className={`${styles.alert} ${error ? styles.alertError : styles.alertSuccess}`}>
          {message}
        </div>
      )}

      <section className={styles.stats}>
        <article className={styles.statCard}>
          <p>Total Barang</p>
          <strong>{items.length}</strong>
          <small>Barang tercatat dalam sistem</small>
        </article>
        <article className={`${styles.statCard} ${styles.statPeach}`}>
          <p>Total Stok</p>
          <strong>{totalStock.toLocaleString("id-ID")}</strong>
          <small>Akumulasi unit persediaan</small>
        </article>
        <article className={`${styles.statCard} ${styles.statPistachio}`}>
          <p>Status Sistem</p>
          <strong className={styles.onlineText}>Aktif</strong>
          <small>Login JWT berhasil</small>
        </article>
      </section>

      <section className={styles.mainGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div>
              <p className={styles.sectionEyebrow}>FORMULIR BARANG</p>
              <h2>{editingId === null ? "Tambah Barang" : "Ubah Barang"}</h2>
            </div>
            <span className={styles.methodBadge}>{editingId === null ? "POST" : "PUT"}</span>
          </div>

          <form onSubmit={saveItem} className={styles.productForm}>
            <div className={styles.field}>
              <label>ID Item</label>
              <input name="id" type="number" min="1" value={form.id} onChange={changeForm} disabled={editingId !== null} required />
            </div>
            <div className={styles.field}>
              <label>NUPTK / Kode Barang</label>
              <input name="nuptk" value={form.nuptk} onChange={changeForm} placeholder="BRG-001" required />
            </div>
            <div className={`${styles.field} ${styles.fullWidth}`}>
              <label>Nama Barang</label>
              <input name="name" value={form.name} onChange={changeForm} placeholder="Nama barang" required />
            </div>
            <div className={styles.field}>
              <label>Umur / Masa Pakai (tahun)</label>
              <input name="umur" type="number" min="0" value={form.umur} onChange={changeForm} placeholder="0" />
            </div>
            <div className={styles.field}>
              <label>Jumlah Stok</label>
              <input name="stok" type="number" min="0" value={form.stok} onChange={changeForm} placeholder="0" />
            </div>
            <div className={`${styles.field} ${styles.fullWidth}`}>
              <label>Deskripsi</label>
              <input name="description" value={form.description} onChange={changeForm} placeholder="Deskripsi barang" />
            </div>
            <div className={`${styles.formButtons} ${styles.fullWidth}`}>
              <button className={styles.primaryButton} disabled={loading}>
                {loading ? "Memproses..." : editingId === null ? "+ Tambah Barang" : "Simpan Perubahan"}
              </button>
              {editingId !== null && (
                <button type="button" className={styles.cancelButton} onClick={resetForm}>Batal</button>
              )}
            </div>
          </form>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div>
              <p className={styles.sectionEyebrow}>DATABASE PERSEDIAAN</p>
              <h2>Daftar Barang</h2>
            </div>
            <button className={styles.refreshButton} onClick={fetchItems}>Refresh</button>
          </div>

          <div className={styles.tableContainer}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Nama Barang</th>
                  <th>NUPTK</th>
                  <th>Umur</th>
                  <th>Stok</th>
                  <th>Deskripsi</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan="7" className={styles.emptyState}>Belum ada data barang.</td>
                  </tr>
                ) : items.map((item) => (
                  <tr key={item.id}>
                    <td>#{item.id}</td>
                    <td><strong>{item.name || "-"}</strong></td>
                    <td>{item.nuptk || "-"}</td>
                    <td>{item.umur ?? "-"} th</td>
                    <td>{item.stok ?? 0}</td>
                    <td>{item.description || "-"}</td>
                    <td>
                      <div className={styles.rowActions}>
                        <button onClick={() => editItem(item)}>Edit</button>
                        <button className={styles.deleteButton} onClick={() => deleteItem(item.id)} disabled={loading}>Hapus</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={styles.tableCaption}>GET - POST - PUT - DELETE melalui FastAPI (JWT).</p>
        </section>
      </section>

      <footer className={styles.footer}>ALFASTOCK - TUGAS AKHIR INTEGRASI SISTEM</footer>
    </main>
  );
}
