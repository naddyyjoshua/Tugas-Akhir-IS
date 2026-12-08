
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import styles from "../manajemen-stok/page.module.css";

const INITIAL_FORM = {
  item_id: "",
  jenis: "masuk",
  jumlah: "",
  catatan: "",
};

export default function ManajemenStok({ token, apiUrl }) {
  const [items, setItems] = useState([]);
  const [movements, setMovements] = useState([]);
  const [lowStockItems, setLowStockItems] = useState([]);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("semua");

  const [form, setForm] = useState(INITIAL_FORM);

  const apiRequest = useCallback(
    async (endpoint, options = {}) => {
      const response = await fetch(`${apiUrl}${endpoint}`, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...options.headers,
        },
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.detail || data.message || "Terjadi kesalahan pada server."
        );
      }

      return data;
    },
    [apiUrl, token]
  );

  const loadData = useCallback(async () => {
    if (!token) return;

    setLoading(true);
    setError("");

    try {
      const [itemsData, movementsData, lowStockData] = await Promise.all([
        apiRequest("/items"),
        apiRequest("/stock-movements"),
        apiRequest("/low-stock"),
      ]);

      setItems(itemsData.items || []);
      setMovements(movementsData.movements || []);
      setLowStockItems(lowStockData.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [apiRequest, token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totalStock = items.reduce(
    (total, item) => total + Number(item.stok || 0),
    0
  );

  const totalValue = items.reduce(
    (total, item) =>
      total + Number(item.stok || 0) * Number(item.harga || 0),
    0
  );

  const filteredMovements = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    return movements.filter((movement) => {
      const matchesSearch =
        String(movement.nama_produk || "")
          .toLowerCase()
          .includes(keyword) ||
        String(movement.catatan || "")
          .toLowerCase()
          .includes(keyword);

      const matchesType =
        filterType === "semua" || movement.jenis === filterType;

      return matchesSearch && matchesType;
    });
  }, [movements, search, filterType]);

  function handleChange(event) {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    setError("");
    setSuccess("");

    const jumlah = Number(form.jumlah);

    if (!form.item_id || form.jumlah === "") {
      setError("Pilih barang dan masukkan jumlah stok.");
      return;
    }

    if (!Number.isInteger(jumlah) || jumlah <= 0) {
      setError("Jumlah harus berupa bilangan bulat lebih dari 0.");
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
          catatan: form.catatan.trim() || null,
        }),
      });

      setSuccess("Transaksi stok berhasil disimpan.");

      setForm(INITIAL_FORM);

      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function formatRupiah(value) {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(Number(value) || 0);
  }

  function formatDate(value) {
    if (!value) return "-";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return value;

    return date.toLocaleString("id-ID", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  }

  function transactionLabel(type) {
    if (type === "masuk") return "Stok Masuk";
    if (type === "keluar") return "Stok Keluar";
    if (type === "penyesuaian") return "Penyesuaian";
    return type || "-";
  }

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>
              ALFASTOCK · INVENTORY
            </p>

            <h1>Manajemen Stok</h1>

            <p className={styles.subtitle}>
              Catat stok masuk, stok keluar, dan penyesuaian persediaan.
            </p>
          </div>

          <button
            type="button"
            className={styles.refreshButton}
            onClick={loadData}
            disabled={loading}
          >
            {loading ? "Memuat..." : "↻ Perbarui Data"}
          </button>
        </header>

        {error && (
          <div className={styles.errorMessage}>
            {error}
          </div>
        )}

        {success && (
          <div className={styles.successMessage}>
            {success}
          </div>
        )}

        {/* RINGKASAN STOK */}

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
            <div className={styles.statIcon}>↗</div>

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
              <h2>{lowStockItems.length}</h2>
              <span>Stok 5 atau kurang</span>
            </div>
          </article>
        </section>

        {/* FORM DAN STOK MENIPIS */}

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
                      {item.nama_produk} (Stok: {item.stok})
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
                    ? "Jumlah Stok Akhir"
                    : "Jumlah Barang"}
                </label>

                <input
                  id="jumlah"
                  name="jumlah"
                  type="number"
                  min="1"
                  step="1"
                  value={form.jumlah}
                  onChange={handleChange}
                  placeholder={
                    form.jenis === "penyesuaian"
                      ? "Masukkan jumlah stok akhir"
                      : "Masukkan jumlah barang"
                  }
                  required
                />

                {form.jenis === "penyesuaian" && (
                  <small>
                    Masukkan jumlah stok akhir yang sebenarnya,
                    bukan selisih stok.
                  </small>
                )}
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="catatan">
                  Catatan <span>(Opsional)</span>
                </label>

                <textarea
                  id="catatan"
                  name="catatan"
                  rows="3"
                  value={form.catatan}
                  onChange={handleChange}
                  placeholder={
                    form.jenis === "masuk"
                      ? "Contoh: Pembelian barang dari pemasok"
                      : form.jenis === "keluar"
                      ? "Contoh: Barang terjual kepada pelanggan"
                      : "Contoh: Hasil pengecekan persediaan"
                  }
                />
              </div>

              <button
                type="submit"
                className={styles.submitButton}
                disabled={saving || loading || items.length === 0}
              >
                {saving ? "Menyimpan..." : "Simpan Transaksi"}
              </button>

              {items.length === 0 && !loading && (
                <p className={styles.helperText}>
                  Belum ada produk. Tambahkan produk melalui menu
                  Manajemen Produk terlebih dahulu.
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

              <span className={styles.countBadge}>
                {lowStockItems.length}
              </span>
            </div>

            {loading ? (
              <p className={styles.emptyState}>Memuat data...</p>
            ) : lowStockItems.length === 0 ? (
              <div className={styles.emptyState}>
                <span className={styles.emptyIcon}>✓</span>
                <p>Semua stok barang dalam kondisi aman.</p>
              </div>
            ) : (
              <div className={styles.lowStockList}>
                {lowStockItems.map((item) => (
                  <div
                    className={styles.lowStockItem}
                    key={item.item_id}
                  >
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

        {/* RIWAYAT TRANSAKSI */}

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
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="7" className={styles.tableEmpty}>
                      Memuat riwayat transaksi...
                    </td>
                  </tr>
                ) : filteredMovements.length === 0 ? (
                  <tr>
                    <td colSpan="7" className={styles.tableEmpty}>
                      Belum ada riwayat transaksi stok.
                    </td>
                  </tr>
                ) : (
                  filteredMovements.map((movement) => (
                    <tr key={movement.movement_id}>
                      <td>{formatDate(movement.created_at)}</td>

                      <td className={styles.productName}>
                        {movement.nama_produk || "-"}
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
                          {transactionLabel(movement.jenis)}
                        </span>
                      </td>

                      <td>{movement.jumlah}</td>

                      <td>{movement.stok_sebelum}</td>

                      <td>{movement.stok_sesudah}</td>

                      <td>
                        {movement.catatan || "Tidak ada catatan"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className={styles.tableFooter}>
            Menampilkan {filteredMovements.length} dari{" "}
            {movements.length} transaksi
          </div>
        </section>
      </div>
    </main>
  );
}
