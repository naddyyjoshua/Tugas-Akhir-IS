
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import styles from "./page.module.css";

const getApiUrl = () => {
  const configuredUrl = process.env.NEXT_PUBLIC_API_URL;

  if (typeof window === "undefined") {
    return configuredUrl || "http://127.0.0.1:8000";
  }

  if (
    configuredUrl &&
    !configuredUrl.includes("localhost") &&
    !configuredUrl.includes("127.0.0.1")
  ) {
    return configuredUrl.replace(/\/$/, "");
  }

  return `http://${window.location.hostname}:8000`;
};

const formatRupiah = (value) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);

const formatDate = (value) => {
  if (!value) return "-";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  });
};

export default function ManajemenStokPage() {
  const [token, setToken] = useState("");
  const [items, setItems] = useState([]);
  const [movements, setMovements] = useState([]);
  const [lowStockItems, setLowStockItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("semua");

  const [form, setForm] = useState({
    item_id: "",
    jenis: "masuk",
    jumlah: "",
    catatan: "",
  });

  useEffect(() => {
    setToken(localStorage.getItem("token") || "");
  }, []);

  const apiRequest = useCallback(
    async (endpoint, options = {}) => {
      const response = await fetch(`${getApiUrl()}${endpoint}`, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...options.headers,
        },
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.detail || data.message || `Terjadi kesalahan (${response.status})`
        );
      }

      return data;
    },
    [token]
  );

  const loadData = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const [itemsData, movementsData, lowStockData] = await Promise.all([
        apiRequest("/items"),
        apiRequest("/stock-movements"),
        apiRequest("/low-stock"),
      ]);

      setItems(Array.isArray(itemsData) ? itemsData : itemsData.items || []);
      setMovements(
        Array.isArray(movementsData)
          ? movementsData
          : movementsData.movements || []
      );
      setLowStockItems(
        Array.isArray(lowStockData)
          ? lowStockData
          : lowStockData.items || []
      );
    } catch (err) {
      setError(err.message || "Gagal mengambil data dari server.");
    } finally {
      setLoading(false);
    }
  }, [token, apiRequest]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totalStock = useMemo(
    () => items.reduce((total, item) => total + Number(item.stok || 0), 0),
    [items]
  );

  const totalValue = useMemo(
    () =>
      items.reduce(
        (total, item) =>
          total + Number(item.stok || 0) * Number(item.harga || 0),
        0
      ),
    [items]
  );

  const lowStockCount = useMemo(() => {
    if (lowStockItems.length > 0) return lowStockItems.length;
    return items.filter((item) => Number(item.stok || 0) <= 5).length;
  }, [items, lowStockItems]);

  const filteredMovements = useMemo(() => {
    return movements.filter((movement) => {
      const keyword = search.toLowerCase();

      const matchesSearch =
        String(movement.nama_produk || "").toLowerCase().includes(keyword) ||
        String(movement.catatan || "").toLowerCase().includes(keyword) ||
        String(movement.username || "").toLowerCase().includes(keyword);

      const matchesType =
        filterType === "semua" || movement.jenis === filterType;

      return matchesSearch && matchesType;
    });
  }, [movements, search, filterType]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((previous) => ({ ...previous, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!form.item_id || !form.jumlah) {
      setError("Pilih barang dan masukkan jumlah stok.");
      return;
    }

    const jumlah = Number(form.jumlah);

    if (!Number.isInteger(jumlah) || jumlah === 0) {
      setError("Jumlah stok harus berupa bilangan bulat dan tidak boleh nol.");
      return;
    }

    if (form.jenis !== "penyesuaian" && jumlah < 0) {
      setError("Jumlah stok masuk dan keluar harus lebih dari nol.");
      return;
    }

    setSaving(true);

    try {
      await apiRequest("/stock-movements", {
        method: "POST",
        body: JSON.stringify({
          item_id: Number(form.item_id),
          jenis: form.jenis,
          jumlah,
          catatan: form.catatan.trim(),
        }),
      });

      setSuccess("Transaksi stok berhasil disimpan.");
      setForm({
        item_id: "",
        jenis: "masuk",
        jumlah: "",
        catatan: "",
      });

      await loadData();
    } catch (err) {
      setError(err.message || "Transaksi stok gagal disimpan.");
    } finally {
      setSaving(false);
    }
  };

  if (!token && !loading) {
    return (
      <main className={styles.page}>
        <div className={styles.loginMessage}>
          <div className={styles.loginIcon}>!</div>
          <h2>Login diperlukan</h2>
          <p>Silakan login terlebih dahulu untuk membuka Manajemen Stok.</p>
          <Link href="/" className={styles.primaryButton}>
            Kembali ke halaman login
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <header className={styles.header}>
          <div>
            <Link href="/" className={styles.backLink}>
              ← Kembali ke Dashboard
            </Link>
            <p className={styles.eyebrow}>ALFASTOCK · INVENTORY</p>
            <h1>Manajemen Stok</h1>
            <p className={styles.subtitle}>
              Pantau persediaan dan catat setiap pergerakan stok barang.
            </p>
          </div>

          <button
            type="button"
            className={styles.refreshButton}
            onClick={loadData}
            disabled={loading}
          >
            ↻ {loading ? "Memuat..." : "Perbarui Data"}
          </button>
        </header>

        {error && <div className={styles.errorMessage}>{error}</div>}
        {success && <div className={styles.successMessage}>{success}</div>}

        <section className={styles.statsGrid}>
          <article className={styles.statCard}>
            <div className={styles.statIcon}>▦</div>
            <div>
              <p>Total Jenis Barang</p>
              <h2>{items.length}</h2>
              <span>Produk terdaftar</span>
            </div>
          </article>

          <article className={styles.statCard}>
            <div className={styles.statIcon}>▤</div>
            <div>
              <p>Total Stok</p>
              <h2>{totalStock.toLocaleString("id-ID")}</h2>
              <span>Seluruh unit barang</span>
            </div>
          </article>

          <article className={styles.statCard}>
            <div className={styles.statIcon}>Rp</div>
            <div>
              <p>Nilai Persediaan</p>
              <h2 className={styles.valueNumber}>
                {formatRupiah(totalValue)}
              </h2>
              <span>Perkiraan nilai stok</span>
            </div>
          </article>

          <article className={`${styles.statCard} ${styles.warningCard}`}>
            <div className={styles.statIcon}>!</div>
            <div>
              <p>Stok Menipis</p>
              <h2>{lowStockCount}</h2>
              <span>Stok 5 atau kurang</span>
            </div>
          </article>
        </section>

        <section className={styles.contentGrid}>
          <div className={styles.panel}>
            <div className={styles.panelHeading}>
              <div>
                <p className={styles.eyebrow}>TRANSAKSI BARANG</p>
                <h2>Catat Pergerakan Stok</h2>
              </div>
            </div>

            <form onSubmit={handleSubmit} className={styles.form}>
              <div className={styles.formGroup}>
                <label htmlFor="item_id">Pilih Barang</label>
                <select
                  id="item_id"
                  name="item_id"
                  value={form.item_id}
                  onChange={handleChange}
                  required
                >
                  <option value="">-- Pilih barang --</option>
                  {items.map((item) => (
                    <option key={item.item_id} value={item.item_id}>
                      {item.kode_barang} - {item.nama_produk} (Stok:{" "}
                      {item.stok})
                    </option>
                  ))}
                </select>
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="jenis">Jenis Transaksi</label>
                <select
                  id="jenis"
                  name="jenis"
                  value={form.jenis}
                  onChange={handleChange}
                >
                  <option value="masuk">Stok Masuk</option>
                  <option value="keluar">Stok Keluar</option>
                  <option value="penyesuaian">Penyesuaian Stok</option>
                </select>
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="jumlah">
                  {form.jenis === "penyesuaian"
                    ? "Perubahan Stok (+ tambah / - kurangi)"
                    : "Jumlah Barang"}
                </label>
                <input
                  id="jumlah"
                  name="jumlah"
                  type="number"
                  step="1"
                  value={form.jumlah}
                  onChange={handleChange}
                  placeholder={
                    form.jenis === "penyesuaian" ? "Contoh: -2 atau 5" : "0"
                  }
                  required
                />
                {form.jenis === "penyesuaian" && (
                  <small>
                    Masukkan angka positif untuk menambah atau negatif untuk
                    mengurangi stok.
                  </small>
                )}
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="catatan">Catatan</label>
                <textarea
                  id="catatan"
                  name="catatan"
                  rows="3"
                  value={form.catatan}
                  onChange={handleChange}
                  placeholder="Contoh: Pembelian barang dari supplier"
                />
              </div>

              <button
                type="submit"
                className={styles.submitButton}
                disabled={saving || items.length === 0}
              >
                {saving ? "Menyimpan..." : "Simpan Transaksi"}
              </button>

              {items.length === 0 && !loading && (
                <p className={styles.helperText}>
                  Belum ada barang. Tambahkan barang terlebih dahulu melalui
                  Dashboard.
                </p>
              )}
            </form>
          </div>

          <div className={styles.panel}>
            <div className={styles.panelHeading}>
              <div>
                <p className={styles.eyebrow}>PERLU DIPERHATIKAN</p>
                <h2>Daftar Stok Menipis</h2>
              </div>
              <span className={styles.countBadge}>{lowStockCount}</span>
            </div>

            {loading ? (
              <p className={styles.emptyState}>Memuat data...</p>
            ) : lowStockCount === 0 ? (
              <div className={styles.emptyState}>
                <span className={styles.emptyIcon}>✓</span>
                <p>Semua stok barang dalam kondisi aman.</p>
              </div>
            ) : (
              <div className={styles.lowStockList}>
                {(lowStockItems.length > 0
                  ? lowStockItems
                  : items.filter((item) => Number(item.stok || 0) <= 5)
                ).map((item) => (
                  <div className={styles.lowStockItem} key={item.item_id}>
                    <div>
                      <strong>{item.nama_produk}</strong>
                      <span>{item.kode_barang || "Tanpa kode"}</span>
                    </div>
                    <span className={styles.stockPill}>
                      {item.stok} {item.satuan || "unit"}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <p className={styles.helperText}>
              Barang dengan jumlah stok 5 atau kurang perlu diperiksa.
            </p>
          </div>
        </section>

        <section className={styles.panel}>
          <div className={styles.historyHeader}>
            <div>
              <p className={styles.eyebrow}>CATATAN PERSEDIAAN</p>
              <h2>Riwayat Pergerakan Stok</h2>
              <p className={styles.subtitle}>
                Daftar transaksi stok masuk, keluar, dan penyesuaian.
              </p>
            </div>
            <div className={styles.historyFilters}>
              <input
                type="search"
                placeholder="Cari nama barang atau catatan..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <select
                value={filterType}
                onChange={(event) => setFilterType(event.target.value)}
                aria-label="Filter jenis transaksi"
              >
                <option value="semua">Semua Transaksi</option>
                <option value="masuk">Stok Masuk</option>
                <option value="keluar">Stok Keluar</option>
                <option value="penyesuaian">Penyesuaian</option>
              </select>
            </div>
          </div>

          <div className={styles.tableWrapper}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Nama Barang</th>
                  <th>Jenis</th>
                  <th>Jumlah</th>
                  <th>Stok Sebelum</th>
                  <th>Stok Sesudah</th>
                  <th>Catatan</th>
                  <th>Pengguna</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="8" className={styles.tableEmpty}>
                      Memuat riwayat transaksi...
                    </td>
                  </tr>
                ) : filteredMovements.length === 0 ? (
                  <tr>
                    <td colSpan="8" className={styles.tableEmpty}>
                      Belum ada riwayat transaksi stok.
                    </td>
                  </tr>
                ) : (
                  filteredMovements.map((movement) => (
                    <tr key={movement.id}>
                      <td>{formatDate(movement.created_at)}</td>
                      <td className={styles.productName}>
                        {movement.nama_produk}
                      </td>
                      <td>
                        <span
                          className={`${styles.typeBadge} ${
                            movement.jenis === "masuk"
                              ? styles.inBadge
                              : movement.jenis === "keluar"
                              ? styles.outBadge
                              : styles.adjustBadge
                          }`}
                        >
                          {movement.jenis}
                        </span>
                      </td>
                      <td>
                        {movement.jenis === "masuk" ? "+" : ""}
                        {movement.jumlah}
                      </td>
                      <td>{movement.stok_sebelum}</td>
                      <td>{movement.stok_sesudah}</td>
                      <td>{movement.catatan || "-"}</td>
                      <td>{movement.username || "-"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className={styles.tableFooter}>
            Menampilkan {filteredMovements.length} dari {movements.length}{" "}
            transaksi
          </div>
        </section>

        <footer className={styles.footer}>
          AlfaStock · Manajemen Persediaan Barang
        </footer>
      </div>
    </main>
  );
}
