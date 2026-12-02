# Tugas Akhir Integrasi Sistem - Stok Toko Alfamart

Integrasi Front-End (Next.js) dan Back-End (FastAPI + JWT + SQLite) dalam **satu server**.

Frontend Next.js di-build menjadi file statis (`frontend/out`) lalu disajikan langsung oleh FastAPI. Cukup jalankan backend dan buka satu URL.

## Struktur
- `API - FAST-API/` - Backend FastAPI + JWT + database SQLite (`stock.db`)
- `frontend/` - Frontend Next.js (App Router, static export)

## Menjalankan (satu server)

1. Build frontend (sekali saja, ulangi jika kode frontend berubah):
   ```bash
   cd frontend
   npm install
   npm run build
   ```

2. Jalankan backend:
   ```bash
   cd "API - FAST-API"
   python -m pip install -r requirements.txt
   uvicorn main:app --host 0.0.0.0 --port 8000
   ```

3. Buka: `http://127.0.0.1:8000`

Dari laptop lain di jaringan yang sama: `http://<IP-laptop-ini>:8000`

## Akun Default
- Username: `admin`
- Password: `kelompok3`

## Konfigurasi
- Database: `API - FAST-API/stock.db` (dibuat otomatis, data permanen).
- Secret key JWT dapat diatur lewat environment variable `SECRET_KEY`.
- `frontend/.env.local` bersifat opsional; frontend otomatis memakai host yang sedang membuka halaman.

## Endpoint Utama
- `GET /` - halaman frontend
- `GET /health` - status API
- `POST /login` - ambil JWT token
- `GET /items` - daftar stok (publik)
- `GET /items/{id}` - detail stok (publik)
- `POST /items/{id}` - tambah stok (JWT)
- `PUT /items/{id}` - ubah stok (JWT)
- `DELETE /items/{id}` - hapus stok (JWT)
- `GET /docs` - dokumentasi interaktif FastAPI
