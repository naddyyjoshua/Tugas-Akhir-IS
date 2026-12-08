
import sqlite3
from pathlib import Path
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import FastAPI, HTTPException, Depends, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from jose import JWTError, jwt
from passlib.context import CryptContext


# =====================================================
# 1. KONFIGURASI APLIKASI
# =====================================================

app = FastAPI(
    title="AlfaStock - Inventory Management API",
    description="API manajemen persediaan produk dengan JWT",
    version="2.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =====================================================
# 2. KONFIGURASI JWT
# =====================================================

SECRET_KEY = "rahasia_super_aman_ganti_dengan_key_acak"
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30

pwd_context = CryptContext(
    schemes=["bcrypt"],
    deprecated="auto"
)

security = HTTPBearer()


# =====================================================
# 3. DATABASE SQLITE
# =====================================================

DB_PATH = Path(__file__).resolve().parent / "stock.db"


@contextmanager
def get_db():
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")

    try:
        with conn:
            yield conn
    finally:
        conn.close()


def init_db():
    with get_db() as conn:

        # Tabel produk
        conn.execute("""
            CREATE TABLE IF NOT EXISTS items (
                item_id INTEGER PRIMARY KEY,
                kode_barang TEXT,
                nama_produk TEXT NOT NULL,
                kategori TEXT,
                stok INTEGER NOT NULL DEFAULT 0,
                harga REAL,
                satuan TEXT,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Tabel riwayat transaksi stok
        conn.execute("""
            CREATE TABLE IF NOT EXISTS stock_movements (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                item_id INTEGER,
                nama_produk TEXT NOT NULL,
                jenis TEXT NOT NULL
                    CHECK (jenis IN ('masuk', 'keluar', 'penyesuaian')),
                jumlah INTEGER NOT NULL,
                stok_sebelum INTEGER NOT NULL,
                stok_sesudah INTEGER NOT NULL,
                catatan TEXT,
                username TEXT,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (item_id)
                    REFERENCES items(item_id)
                    ON DELETE SET NULL
            )
        """)

        # Indeks untuk mempercepat pencarian riwayat
        conn.execute("""
            CREATE INDEX IF NOT EXISTS idx_stock_item
            ON stock_movements(item_id)
        """)

        conn.execute("""
            CREATE INDEX IF NOT EXISTS idx_stock_date
            ON stock_movements(created_at)
        """)


# Membuat database dan tabel otomatis
init_db()


# =====================================================
# 4. MODEL DATA
# =====================================================

class LoginRequest(BaseModel):
    username: str
    password: str


class Item(BaseModel):
    kode_barang: Optional[str] = None
    nama_produk: str
    kategori: Optional[str] = None
    stok: Optional[int] = Field(default=0, ge=0)
    harga: Optional[float] = Field(default=None, ge=0)
    satuan: Optional[str] = None


class StockMovement(BaseModel):
    item_id: int = Field(gt=0)
    jenis: str
    jumlah: int
    catatan: Optional[str] = None


# =====================================================
# 5. DATA USER ADMIN
# =====================================================

users_db = {
    "admin": {
        "username": "admin",
        # Password: agung123
        "hashed_password":
            "$2b$12$CIbJ.ODZfx3Q/iimd6jhaOZWTrlcRjfR2ZHGe2GaW1Jkksl2BhOXq",
        "role": "admin",
    }
}


# =====================================================
# 6. AUTENTIKASI PASSWORD DAN JWT
# =====================================================

def verify_password(plain_password, hashed_password):
    try:
        return pwd_context.verify(
            plain_password,
            hashed_password
        )
    except Exception:
        return False


def create_access_token(data: dict):
    to_encode = data.copy()

    expire = datetime.now(timezone.utc) + timedelta(
        minutes=ACCESS_TOKEN_EXPIRE_MINUTES
    )

    to_encode.update({"exp": expire})

    return jwt.encode(
        to_encode,
        SECRET_KEY,
        algorithm=ALGORITHM
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security)
):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Token tidak valid atau telah kedaluwarsa.",
        headers={"WWW-Authenticate": "Bearer"},
    )

    try:
        payload = jwt.decode(
            credentials.credentials,
            SECRET_KEY,
            algorithms=[ALGORITHM]
        )

        username = payload.get("sub")
        role = payload.get("role")

        if not username or not role:
            raise credentials_exception

    except JWTError:
        raise credentials_exception

    user = users_db.get(username)

    if user is None:
        raise credentials_exception

    return user


# =====================================================
# 7. ROOT API
# =====================================================

@app.get("/")
def root():
    return {
        "message": "AlfaStock API is running",
        "version": "2.0.0",
        "database": "SQLite",
        "authentication": "JWT"
    }


# =====================================================
# 8. LOGIN
# =====================================================

@app.post("/login")
def login(request: LoginRequest):

    user = users_db.get(request.username)

    if user is None:
        raise HTTPException(
            status_code=401,
            detail="Username atau password salah"
        )

    if not verify_password(
        request.password,
        user["hashed_password"]
    ):
        raise HTTPException(
            status_code=401,
            detail="Username atau password salah"
        )

    access_token = create_access_token({
        "sub": user["username"],
        "role": user["role"]
    })

    return {
        "access_token": access_token,
        "token_type": "bearer"
    }


# =====================================================
# 9. CEK USER LOGIN
# =====================================================

@app.get("/me")
def get_me(
    current_user: dict = Depends(get_current_user)
):
    return {
        "username": current_user["username"],
        "role": current_user["role"]
    }


# =====================================================
# 10. READ SEMUA PRODUK
# =====================================================

@app.get("/items")
def get_all_items():

    with get_db() as conn:
        rows = conn.execute("""
            SELECT *
            FROM items
            ORDER BY item_id ASC
        """).fetchall()

    return [dict(row) for row in rows]


# =====================================================
# 11. CREATE PRODUK
# =====================================================

@app.post("/items/{item_id}")
def create_item(
    item_id: int,
    item: Item,
    current_user: dict = Depends(get_current_user)
):

    data = item.model_dump()

    if not data["nama_produk"].strip():
        raise HTTPException(
            status_code=400,
            detail="Nama produk wajib diisi."
        )

    try:
        with get_db() as conn:

            conn.execute("""
                INSERT INTO items (
                    item_id,
                    kode_barang,
                    nama_produk,
                    kategori,
                    stok,
                    harga,
                    satuan
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (
                item_id,
                data["kode_barang"],
                data["nama_produk"].strip(),
                data["kategori"],
                data["stok"] if data["stok"] is not None else 0,
                data["harga"],
                data["satuan"]
            ))

    except sqlite3.IntegrityError:
        raise HTTPException(
            status_code=409,
            detail="ID item sudah digunakan."
        )

    return {
        "message": "Produk berhasil ditambahkan.",
        "item_id": item_id
    }


# =====================================================
# 12. READ DETAIL PRODUK
# =====================================================

@app.get("/items/{item_id}")
def read_item(item_id: int):

    with get_db() as conn:
        row = conn.execute("""
            SELECT *
            FROM items
            WHERE item_id = ?
        """, (item_id,)).fetchone()

    if row is None:
        raise HTTPException(
            status_code=404,
            detail="Produk tidak ditemukan."
        )

    return dict(row)


# =====================================================
# 13. UPDATE PRODUK
# =====================================================

@app.put("/items/{item_id}")
def update_item(
    item_id: int,
    item: Item,
    current_user: dict = Depends(get_current_user)
):

    data = item.model_dump()

    if not data["nama_produk"].strip():
        raise HTTPException(
            status_code=400,
            detail="Nama produk wajib diisi."
        )

    with get_db() as conn:

        existing = conn.execute("""
            SELECT item_id
            FROM items
            WHERE item_id = ?
        """, (item_id,)).fetchone()

        if existing is None:
            raise HTTPException(
                status_code=404,
                detail="Produk tidak ditemukan."
            )

        conn.execute("""
            UPDATE items
            SET
                kode_barang = ?,
                nama_produk = ?,
                kategori = ?,
                stok = ?,
                harga = ?,
                satuan = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE item_id = ?
        """, (
            data["kode_barang"],
            data["nama_produk"].strip(),
            data["kategori"],
            data["stok"] if data["stok"] is not None else 0,
            data["harga"],
            data["satuan"],
            item_id
        ))

    return {
        "message": "Produk berhasil diperbarui."
    }


# =====================================================
# 14. DELETE PRODUK
# =====================================================

@app.delete("/items/{item_id}")
def delete_item(
    item_id: int,
    current_user: dict = Depends(get_current_user)
):

    with get_db() as conn:

        existing = conn.execute("""
            SELECT *
            FROM items
            WHERE item_id = ?
        """, (item_id,)).fetchone()

        if existing is None:
            raise HTTPException(
                status_code=404,
                detail="Produk tidak ditemukan."
            )

        conn.execute("""
            DELETE FROM items
            WHERE item_id = ?
        """, (item_id,))

    return {
        "message": "Produk berhasil dihapus.",
        "deleted_item": dict(existing)
    }


# =====================================================
# 15. TRANSAKSI STOK MASUK, KELUAR, PENYESUAIAN
# =====================================================

@app.post("/stock-movements")
def create_stock_movement(
    movement: StockMovement,
    current_user: dict = Depends(get_current_user)
):

    jenis = movement.jenis.lower().strip()
    jumlah = movement.jumlah

    if jenis not in ["masuk", "keluar", "penyesuaian"]:
        raise HTTPException(
            status_code=400,
            detail="Jenis transaksi tidak valid."
        )

    if jenis in ["masuk", "keluar"] and jumlah <= 0:
        raise HTTPException(
            status_code=400,
            detail="Jumlah stok masuk dan keluar harus lebih dari 0."
        )

    if jenis == "penyesuaian" and jumlah == 0:
        raise HTTPException(
            status_code=400,
            detail="Penyesuaian stok tidak boleh 0."
        )

    with get_db() as conn:

        item = conn.execute("""
            SELECT *
            FROM items
            WHERE item_id = ?
        """, (movement.item_id,)).fetchone()

        if item is None:
            raise HTTPException(
                status_code=404,
                detail="Produk tidak ditemukan."
            )

        stok_sebelum = int(item["stok"] or 0)

        # Menghitung perubahan stok
        if jenis == "masuk":
            stok_sesudah = stok_sebelum + jumlah

        elif jenis == "keluar":
            stok_sesudah = stok_sebelum - jumlah

        else:
            stok_sesudah = stok_sebelum + jumlah

        if stok_sesudah < 0:
            raise HTTPException(
                status_code=400,
                detail=f"Stok tidak mencukupi. Stok tersedia: {stok_sebelum}."
            )

        # Memperbarui jumlah stok
        conn.execute("""
            UPDATE items
            SET
                stok = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE item_id = ?
        """, (
            stok_sesudah,
            movement.item_id
        ))

        # Menyimpan riwayat transaksi
        cursor = conn.execute("""
            INSERT INTO stock_movements (
                item_id,
                nama_produk,
                jenis,
                jumlah,
                stok_sebelum,
                stok_sesudah,
                catatan,
                username
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            movement.item_id,
            item["nama_produk"],
            jenis,
            jumlah,
            stok_sebelum,
            stok_sesudah,
            movement.catatan,
            current_user["username"]
        ))

        movement_id = cursor.lastrowid

    return {
        "message": "Transaksi stok berhasil disimpan.",
        "transaction_id": movement_id,
        "nama_produk": item["nama_produk"],
        "jenis": jenis,
        "jumlah": jumlah,
        "stok_sebelum": stok_sebelum,
        "stok_sesudah": stok_sesudah
    }


# =====================================================
# 16. RIWAYAT TRANSAKSI STOK
# =====================================================

@app.get("/stock-movements")
def get_stock_movements(
    current_user: dict = Depends(get_current_user)
):

    with get_db() as conn:
        rows = conn.execute("""
            SELECT
                id,
                item_id,
                nama_produk,
                jenis,
                jumlah,
                stok_sebelum,
                stok_sesudah,
                catatan,
                username,
                created_at
            FROM stock_movements
            ORDER BY id DESC
        """).fetchall()

    return [dict(row) for row in rows]


# =====================================================
# 17. RINGKASAN STOK
# =====================================================

@app.get("/stock-summary")
def get_stock_summary(
    current_user: dict = Depends(get_current_user)
):

    with get_db() as conn:

        total_produk = conn.execute("""
            SELECT COUNT(*) AS total FROM items
        """).fetchone()["total"]

        total_stok = conn.execute("""
            SELECT COALESCE(SUM(stok), 0) AS total FROM items
        """).fetchone()["total"]

        stok_menipis = conn.execute("""
            SELECT COUNT(*) AS total
            FROM items
            WHERE stok <= 5
        """).fetchone()["total"]

        total_masuk = conn.execute("""
            SELECT COALESCE(SUM(jumlah), 0) AS total
            FROM stock_movements
            WHERE jenis = 'masuk'
        """).fetchone()["total"]

        total_keluar = conn.execute("""
            SELECT COALESCE(SUM(jumlah), 0) AS total
            FROM stock_movements
            WHERE jenis = 'keluar'
        """).fetchone()["total"]

    return {
        "total_produk": total_produk,
        "total_stok": total_stok,
        "stok_menipis": stok_menipis,
        "total_stok_masuk": total_masuk,
        "total_stok_keluar": total_keluar
    }


# =====================================================
# 18. PRODUK DENGAN STOK MENIPIS
# =====================================================

@app.get("/low-stock")
def get_low_stock(
    current_user: dict = Depends(get_current_user)
):

    with get_db() as conn:
        rows = conn.execute("""
            SELECT *
            FROM items
            WHERE stok <= 5
            ORDER BY stok ASC
        """).fetchall()

    return [dict(row) for row in rows]
