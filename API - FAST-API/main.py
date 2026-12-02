from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from pydantic import BaseModel


app = FastAPI(title="FastAPI CRUD + JWT - Stok Toko Alfamart", version="1.0.0")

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

SECRET_KEY = "rahasia_super_aman_ganti_dengan_key_acak"
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
security = HTTPBearer()


class StockItem(BaseModel):
    kode_barang: Optional[str] = None
    nama_produk: Optional[str] = None
    kategori: Optional[str] = None
    stok: Optional[int] = None
    harga: Optional[float] = None
    satuan: Optional[str] = None


class LoginRequest(BaseModel):
    username: str
    password: str


users_db = {
    "admin": {
        "username": "admin",
        # Password: kelompok3
        "hashed_password": "$2b$12$8dGEtt7rHsafFaGDIfGYguqnAW9Igv/BGKR.6DmQTXOqTWBZXpj2u",
        "role": "admin",
    }
}

items_db: dict[int, dict] = {}


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return pwd_context.verify(plain_password, hashed_password)
    except Exception:
        return False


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
        detail="Token tidak valid atau telah kedaluwarsa.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    token = credentials.credentials
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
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


@app.get("/")
async def root():
    return {
        "message": "FastAPI Stok Toko Alfamart API is running",
        "authentication": "JWT",
    }


@app.post("/login")
async def login(request: LoginRequest):
    user = users_db.get(request.username)
    if user is None or not verify_password(request.password, user["hashed_password"]):
        raise HTTPException(status_code=401, detail="Username atau password salah")

    access_token = create_access_token({"sub": user["username"], "role": user["role"]})
    return {"access_token": access_token, "token_type": "bearer"}


@app.get("/me")
async def get_me(current_user: dict = Depends(get_current_user)):
    return {"username": current_user["username"], "role": current_user["role"]}


@app.get("/items")
async def list_items():
    return {
        "items": [{"item_id": item_id, **data} for item_id, data in sorted(items_db.items())]
    }


@app.post("/items/{item_id}")
async def create_item(
    item_id: int,
    item: StockItem,
    current_user: dict = Depends(get_current_user),
):
    if item_id in items_db:
        raise HTTPException(status_code=409, detail="Item already exists")
    items_db[item_id] = item.model_dump()
    return {
        "message": f"Item created successfully by {current_user['username']}",
        "item_id": item_id,
        "item": items_db[item_id],
    }


@app.get("/items/{item_id}")
async def read_item(item_id: int):
    if item_id not in items_db:
        raise HTTPException(status_code=404, detail="Item tidak ditemukan")
    return {"item_id": item_id, "item": items_db[item_id]}


@app.put("/items/{item_id}")
async def update_item(
    item_id: int,
    item: StockItem,
    current_user: dict = Depends(get_current_user),
):
    if item_id not in items_db:
        raise HTTPException(status_code=404, detail="Item not found")
    items_db[item_id] = item.model_dump()
    return {
        "message": f"Item updated successfully by {current_user['username']}",
        "item_id": item_id,
        "item": items_db[item_id],
    }


@app.delete("/items/{item_id}")
async def delete_item(item_id: int, current_user: dict = Depends(get_current_user)):
    if item_id not in items_db:
        raise HTTPException(status_code=404, detail="Item not found")
    deleted_item = items_db.pop(item_id)
    return {
        "message": f"Item deleted successfully by {current_user['username']}",
        "item_id": item_id,
        "deleted_item": deleted_item,
    }
