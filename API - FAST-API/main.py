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
from pydantic import BaseModel


BASE_DIR = Path(__file__).resolve().parent
DATABASE_FILE = BASE_DIR / "stock.db"
FRONTEND_BUILD_DIR = BASE_DIR.parent / "frontend" / "out"

SECRET_KEY = os.getenv("SECRET_KEY", "rahasia_super_aman_ganti_dengan_key_acak")
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60

app = FastAPI(title="FastAPI CRUD + JWT - Stok Toko Alfamart", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"(http://(localhost|127\.0\.0\.1|192\.168\.\d{1,3}(\.\d{1,3}){2}|10\.\d{1,3}(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[0-1])(\.\d{1,3}){2})(:\d+)?|null)",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

password_hasher = CryptContext(schemes=["bcrypt"], deprecated="auto")
bearer_scheme = HTTPBearer()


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


USER_ACCOUNTS = {
    "admin": {
        "username": "admin",
        "hashed_password": "$2b$12$8dGEtt7rHsafFaGDIfGYguqnAW9Igv/BGKR.6DmQTXOqTWBZXpj2u",
        "role": "admin",
    }
}


def get_database_connection() -> sqlite3.Connection:
    connection = sqlite3.connect(DATABASE_FILE)
    connection.row_factory = sqlite3.Row
    return connection


def initialize_database() -> None:
    with closing(get_database_connection()) as connection:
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
        connection.commit()


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return password_hasher.verify(plain_password, hashed_password)
    except Exception:
        pass
    try:
        import bcrypt

        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except Exception:
        return False


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    token_data = data.copy()
    expire_time = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    token_data.update({"exp": expire_time})
    return jwt.encode(token_data, SECRET_KEY, algorithm=JWT_ALGORITHM)


def get_authenticated_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
):
    invalid_token_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Token tidak valid atau telah kedaluwarsa.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(credentials.credentials, SECRET_KEY, algorithms=[JWT_ALGORITHM])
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


initialize_database()


@app.get("/health")
async def health_check():
    return {
        "message": "FastAPI Stok Toko Alfamart API is running",
        "authentication": "JWT",
        "database": DATABASE_FILE.name,
    }


@app.post("/login")
async def login(login_data: LoginRequest):
    user = USER_ACCOUNTS.get(login_data.username)
    if user is None or not verify_password(login_data.password, user["hashed_password"]):
        raise HTTPException(status_code=401, detail="Username atau password salah")

    access_token = create_access_token({"sub": user["username"], "role": user["role"]})
    return {"access_token": access_token, "token_type": "bearer"}


@app.get("/me")
async def get_current_account(current_user: dict = Depends(get_authenticated_user)):
    return {"username": current_user["username"], "role": current_user["role"]}


@app.get("/items")
async def get_all_items():
    with closing(get_database_connection()) as connection:
        rows = connection.execute("SELECT * FROM items ORDER BY item_id").fetchall()
    return {"items": [dict(row) for row in rows]}


@app.post("/items/{item_id}")
async def create_stock_item(
    item_id: int,
    item: StockItem,
    current_user: dict = Depends(get_authenticated_user),
):
    item_data = item.model_dump()
    with closing(get_database_connection()) as connection:
        existing = connection.execute(
            "SELECT 1 FROM items WHERE item_id = ?", (item_id,)
        ).fetchone()
        if existing:
            raise HTTPException(status_code=409, detail="Item sudah ada")

        connection.execute(
            """
            INSERT INTO items (item_id, kode_barang, nama_produk, kategori, stok, harga, satuan)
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
            ),
        )
        connection.commit()
        row = connection.execute("SELECT * FROM items WHERE item_id = ?", (item_id,)).fetchone()

    return {
        "message": f"Item berhasil dibuat oleh {current_user['username']}",
        "item_id": item_id,
        "item": dict(row),
    }


@app.get("/items/{item_id}")
async def get_stock_item(item_id: int):
    with closing(get_database_connection()) as connection:
        row = connection.execute("SELECT * FROM items WHERE item_id = ?", (item_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Item tidak ditemukan")
    return {"item_id": item_id, "item": dict(row)}


@app.put("/items/{item_id}")
async def update_stock_item(
    item_id: int,
    item: StockItem,
    current_user: dict = Depends(get_authenticated_user),
):
    item_data = item.model_dump()
    with closing(get_database_connection()) as connection:
        existing = connection.execute(
            "SELECT 1 FROM items WHERE item_id = ?", (item_id,)
        ).fetchone()
        if existing is None:
            raise HTTPException(status_code=404, detail="Item tidak ditemukan")

        connection.execute(
            """
            UPDATE items
            SET kode_barang = ?, nama_produk = ?, kategori = ?, stok = ?, harga = ?, satuan = ?
            WHERE item_id = ?
            """,
            (
                item_data["kode_barang"],
                item_data["nama_produk"],
                item_data["kategori"],
                item_data["stok"],
                item_data["harga"],
                item_data["satuan"],
                item_id,
            ),
        )
        connection.commit()
        row = connection.execute("SELECT * FROM items WHERE item_id = ?", (item_id,)).fetchone()

    return {
        "message": f"Item berhasil diubah oleh {current_user['username']}",
        "item_id": item_id,
        "item": dict(row),
    }


@app.delete("/items/{item_id}")
async def delete_stock_item(
    item_id: int,
    current_user: dict = Depends(get_authenticated_user),
):
    with closing(get_database_connection()) as connection:
        row = connection.execute("SELECT * FROM items WHERE item_id = ?", (item_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Item tidak ditemukan")

        deleted_item = dict(row)
        connection.execute("DELETE FROM items WHERE item_id = ?", (item_id,))
        connection.commit()

    return {
        "message": f"Item berhasil dihapus oleh {current_user['username']}",
        "item_id": item_id,
        "deleted_item": deleted_item,
    }


if FRONTEND_BUILD_DIR.is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND_BUILD_DIR, html=True), name="frontend")
