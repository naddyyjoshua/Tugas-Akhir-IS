from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from pydantic import BaseModel

# =========================
# KONFIGURASI APLIKASI
# =========================
app = FastAPI(
    title="API Stock Barang",
    description="Backend FastAPI untuk manajemen stock barang dengan autentikasi JWT",
    version="1.0.0",
)

# CORS: izinkan front-end di port 3000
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

# =========================
# KONFIGURASI JWT
# =========================
SECRET_KEY = "ganti_dengan_secret_key_yang_acak_dan_aman"
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
security = HTTPBearer()


# =========================
# MODEL / SCHEMA
# =========================
class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class StockItem(BaseModel):
    name: str
    nuptk: str
    umur: Optional[int] = None  # atribut tambahan (contoh: umur/masa pakai)
    stok: int = 0
    description: Optional[str] = None


class StockItemUpdate(BaseModel):
    name: Optional[str] = None
    nuptk: Optional[str] = None
    umur: Optional[int] = None
    stok: Optional[int] = None
    description: Optional[str] = None


# =========================
# SIMULASI DATABASE
# =========================
# Password default: admin123
# Hash dihasilkan dengan bcrypt (passlib)
users_db = {
    "admin": {
        "username": "admin",
        "hashed_password": pwd_context.hash("admin123"),
        "role": "admin",
    }
}

items_db: dict[int, dict] = {
    1: {
        "id": 1,
        "name": "Laptop ASUS",
        "nuptk": "BRG-001",
        "umur": 2,
        "stok": 10,
        "description": "Laptop untuk operasional kantor",
    },
    2: {
        "id": 2,
        "name": "Mouse Logitech",
        "nuptk": "BRG-002",
        "umur": 1,
        "stok": 25,
        "description": "Mouse wireless",
    },
}


# =========================
# UTILITAS AUTH
# =========================
def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def authenticate_user(username: str, password: str):
    user = users_db.get(username)
    if not user:
        return None
    if not verify_password(password, user["hashed_password"]):
        return None
    return user


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Token tidak valid atau sudah kedaluwarsa.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    token = credentials.credentials
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username: Optional[str] = payload.get("sub")
        if username is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    user = users_db.get(username)
    if user is None:
        raise credentials_exception
    return user


# =========================
# ENDPOINT AUTH
# =========================
@app.get("/")
async def root():
    return {
        "message": "API Stock Barang berjalan",
        "docs": "/docs",
        "auth": "JWT Bearer",
    }


@app.post("/login", response_model=TokenResponse)
async def login(request: LoginRequest):
    user = authenticate_user(request.username, request.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Username atau password salah",
        )
    access_token = create_access_token(
        data={"sub": user["username"], "role": user["role"]}
    )
    return {"access_token": access_token, "token_type": "bearer"}


@app.get("/me")
async def get_me(current_user: dict = Depends(get_current_user)):
    return {
        "username": current_user["username"],
        "role": current_user["role"],
    }


# =========================
# CRUD STOCK BARANG
# =========================
@app.get("/items")
async def list_items():
    """Ambil semua data stock barang (publik)."""
    return {"items": list(items_db.values()), "total": len(items_db)}


@app.get("/items/{item_id}")
async def get_item(item_id: int):
    """Ambil detail satu barang berdasarkan ID (publik)."""
    item = items_db.get(item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Item tidak ditemukan")
    return {"item": item}


@app.post("/items/{item_id}", status_code=status.HTTP_201_CREATED)
async def create_item(
    item_id: int,
    item: StockItem,
    current_user: dict = Depends(get_current_user),
):
    """Tambah barang baru (wajib login/JWT)."""
    if item_id in items_db:
        raise HTTPException(status_code=409, detail="Item dengan ID tersebut sudah ada")
    data = item.model_dump()
    data["id"] = item_id
    items_db[item_id] = data
    return {
        "message": f"Item berhasil ditambahkan oleh {current_user['username']}",
        "item": data,
    }


@app.put("/items/{item_id}")
async def update_item(
    item_id: int,
    item: StockItem,
    current_user: dict = Depends(get_current_user),
):
    """Update data barang (wajib login/JWT)."""
    if item_id not in items_db:
        raise HTTPException(status_code=404, detail="Item tidak ditemukan")
    data = item.model_dump()
    data["id"] = item_id
    items_db[item_id] = data
    return {
        "message": f"Item berhasil diperbarui oleh {current_user['username']}",
        "item": data,
    }


@app.delete("/items/{item_id}")
async def delete_item(
    item_id: int,
    current_user: dict = Depends(get_current_user),
):
    """Hapus barang (wajib login/JWT)."""
    if item_id not in items_db:
        raise HTTPException(status_code=404, detail="Item tidak ditemukan")
    deleted = items_db.pop(item_id)
    return {
        "message": f"Item berhasil dihapus oleh {current_user['username']}",
        "deleted_item": deleted,
    }
