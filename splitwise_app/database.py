from contextlib import contextmanager
from pathlib import Path

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import declarative_base, sessionmaker

Base = declarative_base()

DB_DIR = Path(__file__).resolve().parent.parent / "data"
DB_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DB_DIR / "splitwise.db"

SQLALCHEMY_DATABASE_URL = f"sqlite:///{DB_PATH}"
engine = create_engine(SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False, "timeout": 30})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def enable_foreign_keys(dbapi_connection, _connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


event.listen(engine, "connect", enable_foreign_keys)


@contextmanager
def session_scope():
    session = SessionLocal()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def _has_existing_tables() -> bool:
    with engine.begin() as conn:
        tables = conn.execute(
            text("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
        ).fetchall()
    return bool(tables)


def init_db(base_model):
    # SQLite can be re-used across app restarts. Avoid re-creating tables if they already exist.
    if not _has_existing_tables():
        base_model.metadata.create_all(bind=engine, checkfirst=True)
    else:
        # Ensure the schema is present without forcing a duplicate create attempt.
        base_model.metadata.create_all(bind=engine, checkfirst=True)
        with engine.begin() as conn:
            columns = conn.execute(text("PRAGMA table_info(users)")).fetchall()
            if columns and not any(column[1] == "is_admin" for column in columns):
                conn.execute(text("ALTER TABLE users ADD COLUMN is_admin BOOLEAN NOT NULL DEFAULT 0"))
