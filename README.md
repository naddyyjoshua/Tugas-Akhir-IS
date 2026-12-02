# Tugas Akhir Integrasi Sistem - Stok Toko Alfamart

Integrasi Front-End (Next.js) dan Back-End (FastAPI + JWT) untuk tema **Stok Toko Alfamart**.

## Struktur
- `API - FAST-API/` - Backend FastAPI + JWT
- `frontend/` - Frontend Next.js (App Router)

## Menjalankan Backend
```bash
cd "API - FAST-API"
python -m pip install -r requirements.txt
uvicorn main:app --reload
```
Backend: `http://127.0.0.1:8000`

## Menjalankan Frontend
```bash
cd frontend
npm install
npm run dev
```
Frontend: `http://localhost:3000`

## Konfigurasi
`frontend/.env.local`:
```env
NEXT_PUBLIC_API_URL=http://127.0.0.1:8000
```

## Akun Default
- Username: `admin`
- Password: `kelompok3`

## Endpoint Utama
- `POST /login` - ambil JWT token
- `GET /items` - daftar stok (publik)
- `GET /items/{id}` - detail stok (publik)
- `POST /items/{id}` - tambah stok (JWT)
- `PUT /items/{id}` - ubah stok (JWT)
- `DELETE /items/{id}` - hapus stok (JWT)
