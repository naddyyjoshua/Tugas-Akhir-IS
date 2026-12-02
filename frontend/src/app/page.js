"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import styles from "./page.module.css";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
const TOKEN_KEY = "token";
const TOKEN_EVENT = "token-change";

const subscribeToken = (onChange) => {
  if (typeof window === "undefined") return () => {};
  const handler = () => onChange();
  window.addEventListener("storage", handler);
  window.addEventListener(TOKEN_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(TOKEN_EVENT, handler);
  };
};

const getTokenSnapshot = () => {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(TOKEN_KEY) || "";
};

const getTokenServerSnapshot = () => "";

const saveToken = (value) => {
  if (value) localStorage.setItem(TOKEN_KEY, value);
  else localStorage.removeItem(TOKEN_KEY);
  window.dispatchEvent(new Event(TOKEN_EVENT));
};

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
  const token = useSyncExternalStore(subscribeToken, getTokenSnapshot, getTokenServerSnapshot);
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("kelompok3");
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [status, setStatus] = useState({ type: "", message: "Silakan login untuk mengelola stok Alfamart." });
  const [loading, setLoading] = useState(false);

  const notify = (type, message) => setStatus({ type, message });

  const fetchItems = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/items`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Gagal mengambil data stok");
      setItems(data.items || []);
    } catch (err) {
      notify("error", err.message);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`${API_URL}/items`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "Gagal mengambil data stok");
        if (active) setItems(data.items || []);
      } catch (err) {
        if (active) setStatus({ type: "error", message: err.message });
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Login gagal");
      saveToken(data.access_token);
      notify("success", "Login berhasil. Token JWT tersimpan.");
    } catch (err) {
      notify("error", err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    saveToken("");
    notify("success", "Logout berhasil.");
  };

  const authHeaders = () => ({
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  });

  const onChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!token) return notify("error", "Login dulu untuk POST/PUT.");
    const itemId = Number(form.item_id);
    if (!Number.isInteger(itemId) || itemId <= 0) return notify("error", "ID item harus bilangan bulat positif.");
    if (!form.nama_produk.trim()) return notify("error", "Nama produk wajib diisi.");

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
      const method = editingId === null ? "POST" : "PUT";
      const targetId = editingId === null ? itemId : editingId;
      const res = await fetch(`${API_URL}/items/${targetId}`, {
        method,
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Gagal menyimpan item");
      notify("success", data.message || "Item tersimpan.");
      resetForm();
      await fetchItems();
    } catch (err) {
      notify("error", err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (item) => {
    setEditingId(item.item_id);
    setForm({
      item_id: String(item.item_id),
      kode_barang: item.kode_barang || "",
      nama_produk: item.nama_produk || "",
      kategori: item.kategori || "",
      stok: item.stok ?? "" === 0 ? "0" : item.stok?.toString() || "",
      harga: item.harga ?? "" === 0 ? "0" : item.harga?.toString() || "",
      satuan: item.satuan || "",
    });
    notify("success", `Edit mode: item #${item.item_id}`);
  };

  const handleDelete = async (itemId) => {
    if (!token) return notify("error", "Login dulu untuk DELETE.");
    if (!confirm(`Hapus item #${itemId}?`)) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/items/${itemId}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Gagal menghapus item");
      notify("success", data.message || "Item terhapus.");
      if (editingId === itemId) resetForm();
      await fetchItems();
    } catch (err) {
      notify("error", err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.page}>
      <main className={styles.shell}>
        <header className={styles.hero}>
          <div>
            <p className={styles.kicker}>Tugas Akhir Integrasi Sistem</p>
            <h1>Dashboard Stok Toko Alfamart</h1>
            <p className={styles.sub}>Next.js Front-End terintegrasi dengan FastAPI + JWT (GET, POST, PUT, DELETE).</p>
          </div>
          <div className={styles.badge}>{token ? "JWT Aktif" : "Belum Login"}</div>
        </header>

        <section className={`${styles.panel} ${styles.status} ${status.type ? styles[status.type] : ""}`}>
          <strong>Status:</strong> {status.message}
        </section>

        <div className={styles.grid}>
          <section className={styles.panel}>
            <h2>Autentikasi</h2>
            <form onSubmit={handleLogin} className={styles.form}>
              <label>Username<input name="username" value={username} onChange={(e) => setUsername(e.target.value)} /></label>
              <label>Password<input name="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
              <div className={styles.actions}>
                <button type="submit" disabled={loading}>Login (POST /login)</button>
                <button type="button" className={styles.secondary} onClick={handleLogout} disabled={!token}>Logout</button>
              </div>
            </form>
            <p className={styles.hint}>Default: admin / kelompok3. Token dipakai untuk POST, PUT, DELETE.</p>
          </section>

          <section className={styles.panel}>
            <h2>{editingId === null ? "Tambah Produk (POST)" : `Ubah Produk #${editingId} (PUT)`}</h2>
            <form onSubmit={handleSubmit} className={styles.form}>
              <label>ID Item<input name="item_id" type="number" min="1" value={form.item_id} onChange={onChange} disabled={editingId !== null} required /></label>
              <label>Kode Barang<input name="kode_barang" value={form.kode_barang} onChange={onChange} placeholder="mis. ALF001" /></label>
              <label>Nama Produk<input name="nama_produk" value={form.nama_produk} onChange={onChange} required /></label>
              <label>Kategori<input name="kategori" value={form.kategori} onChange={onChange} placeholder="Minuman/Snack/dll" /></label>
              <div className={styles.row}>
                <label>Stok<input name="stok" type="number" min="0" value={form.stok} onChange={onChange} /></label>
                <label>Harga<input name="harga" type="number" min="0" step="0.01" value={form.harga} onChange={onChange} /></label>
              </div>
              <label>Satuan<input name="satuan" value={form.satuan} onChange={onChange} placeholder="pcs/botol/dus" /></label>
              <div className={styles.actions}>
                <button type="submit" disabled={loading}>{editingId === null ? "Tambah" : "Simpan Perubahan"}</button>
                {editingId !== null && <button type="button" className={styles.secondary} onClick={resetForm}>Batal</button>}
              </div>
            </form>
          </section>
        </div>

        <section className={styles.panel}>
          <div className={styles.tableHead}>
            <h2>Data Stok (GET)</h2>
            <button type="button" className={styles.secondary} onClick={fetchItems}>Refresh</button>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>ID</th><th>Kode</th><th>Nama Produk</th><th>Kategori</th><th>Stok</th><th>Harga</th><th>Satuan</th><th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr><td colSpan="8" className={styles.empty}>Belum ada data stok.</td></tr>
                ) : items.map((item) => (
                  <tr key={item.item_id}>
                    <td>{item.item_id}</td>
                    <td>{item.kode_barang || "-"}</td>
                    <td>{item.nama_produk}</td>
                    <td>{item.kategori || "-"}</td>
                    <td>{item.stok ?? "-"}</td>
                    <td>{item.harga ?? "-"}</td>
                    <td>{item.satuan || "-"}</td>
                    <td className={styles.rowActions}>
                      <button type="button" className={styles.small} onClick={() => handleEdit(item)}>Edit</button>
                      <button type="button" className={`${styles.small} ${styles.danger}`} onClick={() => handleDelete(item.item_id)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
