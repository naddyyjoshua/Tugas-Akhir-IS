
import os
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.staticfiles import StaticFiles
from jose import JWTError, jwt
from passlib.context import CryptContext
from pydantic import BaseModel, Field


# ==========================================
# KONFIGURASI
# ==========================================

BASE_DIR = Path(__file__).resolve().parent
DATABASE_FILE = BASE_DIR / "stock.db"
FRONTEND_BUILD_DIR = BASE_DIR.parent / "frontend" / "out"

SECRET_KEY = os.getenv(
    "SECRET_KEY",
    "rahasia_super_aman_ganti_dengan_key_acak"
)

JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60

LOW_STOCK_LIMIT = 5

app = FastAPI(
    title="AlfaStock - Inventory Management",
    version="2.1.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=(
        r"(http://(localhost|127\.0\.0\.1|192\.168\.\d{1,3}(\.\d{1,3}){2}|10\.\d{1,3}(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[0-1])(\.\d{1,3}){2})(:\d+)?|null)"
    ),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

password_hasher = CryptContext(
    schemes=["bcrypt"],
    deprecated="auto"
)

bearer_scheme = HTTPBearer()


# ==========================================
# MODEL DATA
# ==========================================

class LoginRequest(BaseModel):
    username: str
    password: str


class StockItem(BaseModel):
    kode_barang: Optional[str] = None
    nama_produk: Optional[str] = None
    kategori: Optional[str] = None
    stok: Optional[int] = None
    harga: Optional[float] = None
    satuan: Optional[str] = None


class StockMovementCreate(BaseModel):
    item_id: int
    jenis: str
    jumlah: int = Field(ge=0)
    catatan: Optional[str] = None


# ==========================================
# AKUN ADMIN
# ==========================================

USER_ACCOUNTS = {
    "admin": {
        "username": "admin",
        "hashed_password": (
            "$2b$12$8dGEtt7rHsafFaGDIfGYguqnAW9Igv/"
            "BGKR.6DmQTXOqTWBZXpj2u"
        ),
        "role": "admin",
    }
}


# ==========================================
# DATABASE CONNECTION
# ==========================================

def get_database_connection() -> sqlite3.Connection:
    connection = sqlite3.connect(DATABASE_FILE)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


# ==========================================
# DATA DUMMY
# ==========================================

DUMMY_ITEMS = [
    (1, "ALF001", "Indomie Goreng", "Makanan", 35, 3500, "pcs"),
    (2, "ALF002", "Aqua 600ml", "Minuman", 4, 4000, "botol"),
    (3, "ALF003", "Beras 5kg", "Kebutuhan Rumah Tangga", 12, 75000, "pcs"),
    (4, "ALF004", "Minyak Goreng 1L", "Kebutuhan Dapur", 3, 18000, "botol"),
    (5, "ALF005", "Susu UHT 1L", "Minuman", 18, 17000, "pcs"),
    (6, "ALF006", "Sabun Mandi", "Kebutuhan Rumah Tangga", 2, 5000, "pcs"),
    (7, "ALF007", "Paracetamol", "Obat dan Kesehatan", 20, 3000, "pcs"),
    (8, "ALF008", "Gula Pasir 1kg", "Kebutuhan Dapur", 15, 17000, "pcs"),
]


# ==========================================
# INITIALIZE DATABASE
# ==========================================

def initialize_database() -> None:

    with closing(get_database_connection()) as connection:

        # Tabel produk
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS items (
                item_id INTEGER PRIMARY KEY,
                kode_barang TEXT,
                nama_produk TEXT NOT NULL,
                kategori TEXT,
                stok INTEGER,
                harga REAL,
                satuan TEXT
            )
            """
        )

        # Tabel pergerakan stok
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS stock_movements (
                movement_id INTEGER PRIMARY KEY AUTOINCREMENT,
                item_id INTEGER NOT NULL,
                jenis TEXT NOT NULL,
                jumlah INTEGER NOT NULL,
                stok_sebelum INTEGER NOT NULL,
                stok_sesudah INTEGER NOT NULL,
                catatan TEXT,
                created_at TEXT NOT NULL,
                FOREIGN KEY (item_id)
                    REFERENCES items(item_id)
                    ON DELETE CASCADE
            )
            """
        )

        # ======================================
        # MIGRASI CATATAN LAMA
        # ======================================

        # Mengganti catatan dummy lama tanpa
        # menghapus riwayat transaksi.

        connection.execute(
            """
            UPDATE stock_movements
            SET catatan = (
                SELECT
                    'Saldo awal persediaan - ' ||
                    COALESCE(items.nama_produk, 'Produk')
                FROM items
                WHERE items.item_id = stock_movements.item_id
            )
            WHERE catatan = 'Stok awal data dummy'
            """
        )

        # Memeriksa jumlah produk
        total_produk = connection.execute(
            "SELECT COUNT(*) FROM items"
        ).fetchone()[0]

        # Seed hanya jika database kosong
        if total_produk == 0:

            connection.executemany(
                """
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
                """,
                DUMMY_ITEMS
            )

            # Membuat riwayat stok awal
            waktu_sekarang = datetime.now().astimezone().isoformat(
                timespec="seconds"
            )

            initial_movements = [
                (
                    item[0],
                    "masuk",
                    item[4],
                    0,
                    item[4],
                    f"Saldo awal persediaan - {item[2]}",
                    waktu_sekarang
                )
                for item in DUMMY_ITEMS
            ]

            connection.executemany(
                """
                INSERT INTO stock_movements (
                    item_id,
                    jenis,
                    jumlah,
                    stok_sebelum,
                    stok_sesudah,
                    catatan,
                    created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                initial_movements
            )

            print("8 data awal berhasil ditambahkan!")

        else:
            print("Database sudah berisi produk. Seed dilewati.")

        connection.commit()


# ==========================================
# AUTHENTICATION
# ==========================================

def verify_password(
    plain_password: str,
    hashed_password: str
) -> bool:

    try:
        return password_hasher.verify(
            plain_password,
            hashed_password
        )
    except Exception:
        pass

    try:
        import bcrypt

        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            hashed_password.encode("utf-8")
        )
    except Exception:
        return False


def create_access_token(
    data: dict,
    expires_delta: Optional[timedelta] = None
) -> str:

    token_data = data.copy()

    expire_time = datetime.now(timezone.utc) + (
        expires_delta
        or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    )

    token_data.update({"exp": expire_time})

    return jwt.encode(
        token_data,
        SECRET_KEY,
        algorithm=JWT_ALGORITHM
    )


def get_authenticated_user(
    credentials: HTTPAuthorizationCredentials = Depends(
        bearer_scheme
    )
):

    invalid_token_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Token tidak valid atau telah kedaluwarsa.",
        headers={"WWW-Authenticate": "Bearer"},
    )

    try:
        payload = jwt.decode(
            credentials.credentials,
            SECRET_KEY,
            algorithms=[JWT_ALGORITHM]
        )

        username = payload.get("sub")
        role = payload.get("role")

        if not username or not role:
            raise invalid_token_error

    except JWTError:
        raise invalid_token_error

    user = USER_ACCOUNTS.get(username)

    if user is None:
        raise invalid_token_error

    return user


# ==========================================
# STARTUP DATABASE
# ==========================================

initialize_database()


# ==========================================
# HEALTH CHECK
# ==========================================

@app.get("/health")
async def health_check():

    return {
        "message": "AlfaStock Inventory API is running",
        "authentication": "JWT",
        "database": DATABASE_FILE.name,
    }


# ==========================================
# LOGIN
# ==========================================

@app.post("/login")
async def login(login_data: LoginRequest):

    user = USER_ACCOUNTS.get(login_data.username)

    if user is None or not verify_password(
        login_data.password,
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


@app.get("/me")
async def get_current_account(
    current_user: dict = Depends(get_authenticated_user)
):

    return {
        "username": current_user["username"],
        "role": current_user["role"]
    }


# ==========================================
# CRUD PRODUK
# ==========================================

@app.get("/items")
async def get_all_items():

    with closing(get_database_connection()) as connection:

        rows = connection.execute(
            "SELECT * FROM items ORDER BY item_id"
        ).fetchall()

    return {
        "items": [dict(row) for row in rows]
    }


@app.post("/items/{item_id}")
async def create_stock_item(
    item_id: int,
    item: StockItem,
    current_user: dict = Depends(get_authenticated_user)
):

    item_data = item.model_dump()

    if not item_data["nama_produk"] or not item_data["nama_produk"].strip():
        raise HTTPException(
            status_code=400,
            detail="Nama produk wajib diisi."
        )

    if item_data["stok"] is not None and item_data["stok"] < 0:
        raise HTTPException(
            status_code=400,
            detail="Stok tidak boleh negatif."
        )

    with closing(get_database_connection()) as connection:

        existing = connection.execute(
            "SELECT 1 FROM items WHERE item_id = ?",
            (item_id,)
        ).fetchone()

        if existing:
            raise HTTPException(
                status_code=409,
                detail="Item sudah ada"
            )

        connection.execute(
            """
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
            """,
            (
                item_id,
                item_data["kode_barang"],
                item_data["nama_produk"],
                item_data["kategori"],
                item_data["stok"],
                item_data["harga"],
                item_data["satuan"],
            )
        )

        connection.commit()

        row = connection.execute(
            "SELECT * FROM items WHERE item_id = ?",
            (item_id,)
        ).fetchone()

    return {
        "message": f"Item berhasil dibuat oleh {current_user['username']}",
        "item_id": item_id,
        "item": dict(row)
    }


@app.get("/items/{item_id}")
async def get_stock_item(item_id: int):

    with closing(get_database_connection()) as connection:

        row = connection.execute(
            "SELECT * FROM items WHERE item_id = ?",
            (item_id,)
        ).fetchone()

    if row is None:
        raise HTTPException(
            status_code=404,
            detail="Item tidak ditemukan"
        )

    return {
        "item_id": item_id,
        "item": dict(row)
    }


@app.put("/items/{item_id}")
async def update_stock_item(
    item_id: int,
    item: StockItem,
    current_user: dict = Depends(get_authenticated_user)
):

    item_data = item.model_dump()

    if not item_data["nama_produk"] or not item_data["nama_produk"].strip():
        raise HTTPException(
            status_code=400,
            detail="Nama produk wajib diisi."
        )

    if item_data["stok"] is not None and item_data["stok"] < 0:
        raise HTTPException(
            status_code=400,
            detail="Stok tidak boleh negatif."
        )

    with closing(get_database_connection()) as connection:

        existing = connection.execute(
            "SELECT 1 FROM items WHERE item_id = ?",
            (item_id,)
        ).fetchone()

        if existing is None:
            raise HTTPException(
                status_code=404,
                detail="Item tidak ditemukan"
            )

        connection.execute(
            """
            UPDATE items
            SET kode_barang = ?,
                nama_produk = ?,
                kategori = ?,
                stok = ?,
                harga = ?,
                satuan = ?
            WHERE item_id = ?
            """,
            (
                item_data["kode_barang"],
                item_data["nama_produk"],
                item_data["kategori"],
                item_data["stok"],
                item_data["harga"],
                item_data["satuan"],
                item_id
            )
        )

        connection.commit()

        row = connection.execute(
            "SELECT * FROM items WHERE item_id = ?",
            (item_id,)
        ).fetchone()

    return {
        "message": f"Item berhasil diubah oleh {current_user['username']}",
        "item_id": item_id,
        "item": dict(row)
    }


@app.delete("/items/{item_id}")
async def delete_stock_item(
    item_id: int,
    current_user: dict = Depends(get_authenticated_user)
):

    with closing(get_database_connection()) as connection:

        row = connection.execute(
            "SELECT * FROM items WHERE item_id = ?",
            (item_id,)
        ).fetchone()

        if row is None:
            raise HTTPException(
                status_code=404,
                detail="Item tidak ditemukan"
            )

        deleted_item = dict(row)

        connection.execute(
            "DELETE FROM items WHERE item_id = ?",
            (item_id,)
        )

        connection.commit()

    return {
        "message": f"Item berhasil dihapus oleh {current_user['username']}",
        "item_id": item_id,
        "deleted_item": deleted_item
    }


# ==========================================
# MANAJEMEN STOK - STOK MENIPIS
# ==========================================

@app.get("/low-stock")
async def get_low_stock():

    with closing(get_database_connection()) as connection:

        rows = connection.execute(
            """
            SELECT *
            FROM items
            WHERE stok <= ?
            ORDER BY stok ASC
            """,
            (LOW_STOCK_LIMIT,)
        ).fetchall()

    items = [dict(row) for row in rows]

    return {
        "items": items,
        "total": len(items),
        "batas_stok": LOW_STOCK_LIMIT
    }


# ==========================================
# MANAJEMEN STOK - RIWAYAT TRANSAKSI
# ==========================================

@app.get("/stock-movements")
async def get_stock_movements():

    with closing(get_database_connection()) as connection:

        rows = connection.execute(
            """
            SELECT
                sm.movement_id,
                sm.item_id,
                i.kode_barang,
                i.nama_produk,
                sm.jenis,
                sm.jumlah,
                sm.stok_sebelum,
                sm.stok_sesudah,
                sm.catatan,
                sm.created_at
            FROM stock_movements sm
            LEFT JOIN items i
                ON sm.item_id = i.item_id
            ORDER BY sm.movement_id DESC
            """
        ).fetchall()

    movements = [dict(row) for row in rows]

    return {
        "movements": movements,
        "stock_movements": movements,
        "total": len(movements)
    }


# ==========================================
# MANAJEMEN STOK - CATAT TRANSAKSI
# ==========================================

@app.post("/stock-movements")
async def create_stock_movement(
    movement: StockMovementCreate,
    current_user: dict = Depends(get_authenticated_user)
):

    jenis = movement.jenis.lower().strip()

    if jenis not in ["masuk", "keluar", "penyesuaian"]:
        raise HTTPException(
            status_code=400,
            detail="Jenis transaksi harus masuk, keluar, atau penyesuaian."
        )

    # Stok masuk dan keluar harus lebih dari nol.
    # Penyesuaian boleh bernilai nol.

    if jenis in ["masuk", "keluar"] and movement.jumlah <= 0:
        raise HTTPException(
            status_code=400,
            detail="Jumlah transaksi harus lebih dari 0."
        )

    with closing(get_database_connection()) as connection:

        item = connection.execute(
            "SELECT * FROM items WHERE item_id = ?",
            (movement.item_id,)
        ).fetchone()

        if item is None:
            raise HTTPException(
                status_code=404,
                detail="Produk tidak ditemukan"
            )

        stok_sebelum = item["stok"] or 0

        if jenis == "masuk":

            stok_sesudah = stok_sebelum + movement.jumlah

        elif jenis == "keluar":

            if movement.jumlah > stok_sebelum:
                raise HTTPException(
                    status_code=400,
                    detail="Stok tidak mencukupi untuk transaksi keluar."
                )

            stok_sesudah = stok_sebelum - movement.jumlah

        else:

            # Penyesuaian menggunakan jumlah
            # sebagai stok akhir yang sebenarnya.

            stok_sesudah = movement.jumlah

        waktu_sekarang = datetime.now().astimezone().isoformat(
            timespec="seconds"
        )

        # Catatan otomatis jika dikosongkan.

        catatan_transaksi = (
            movement.catatan.strip()
            if movement.catatan and movement.catatan.strip()
            else {
                "masuk": "Pencatatan penerimaan persediaan",
                "keluar": "Pencatatan pengeluaran persediaan",
                "penyesuaian": "Penyesuaian hasil pemeriksaan stok"
            }[jenis]
        )

        # Update stok produk.

        connection.execute(
            """
            UPDATE items
            SET stok = ?
            WHERE item_id = ?
            """,
            (stok_sesudah, movement.item_id)
        )

        # Simpan riwayat transaksi.

        cursor = connection.execute(
            """
            INSERT INTO stock_movements (
                item_id,
                jenis,
                jumlah,
                stok_sebelum,
                stok_sesudah,
                catatan,
                created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                movement.item_id,
                jenis,
                movement.jumlah,
                stok_sebelum,
                stok_sesudah,
                catatan_transaksi,
                waktu_sekarang
            )
        )

        connection.commit()

        movement_id = cursor.lastrowid

        updated_item = connection.execute(
            "SELECT * FROM items WHERE item_id = ?",
            (movement.item_id,)
        ).fetchone()

    return {
        "message": "Transaksi stok berhasil disimpan.",
        "performed_by": current_user["username"],
        "movement": {
            "movement_id": movement_id,
            "item_id": movement.item_id,
            "jenis": jenis,
            "jumlah": movement.jumlah,
            "stok_sebelum": stok_sebelum,
            "stok_sesudah": stok_sesudah,
            "catatan": catatan_transaksi,
            "created_at": waktu_sekarang
        },
        "item": dict(updated_item)
    }


# ==========================================
# FRONTEND BUILD
# ==========================================

if FRONTEND_BUILD_DIR.is_dir():

    app.mount(
        "/",
        StaticFiles(
            directory=FRONTEND_BUILD_DIR,
            html=True
        ),
        name="frontend"
    )
