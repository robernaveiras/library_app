from collections.abc import Generator
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import settings


class Base(DeclarativeBase):
    pass


def create_sqlite_engine(db_url: str):
    engine = create_engine(
        db_url,
        connect_args={"check_same_thread": False},
        future=True,
    )

    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()

    return engine


settings.resolved_data_dir.mkdir(parents=True, exist_ok=True)
settings.scans_dir.mkdir(parents=True, exist_ok=True)

SQLALCHEMY_DATABASE_URL = f"sqlite:///{settings.db_path}"
engine = create_sqlite_engine(SQLALCHEMY_DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, class_=Session)


def init_db() -> None:
    import app.models  # noqa: F401

    Base.metadata.create_all(bind=engine)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def renormalize_shelf_placements(db: Session, shelf_id: int) -> None:
    """Keep BookPlacement.position_index contiguous (0..N-1) on a shelf."""
    from app.models import BookPlacement

    placements = db.scalars(
        select(BookPlacement)
        .where(BookPlacement.shelf_id == shelf_id)
        .order_by(BookPlacement.position_index, BookPlacement.id)
    ).all()
    for idx, placement in enumerate(placements):
        placement.position_index = idx
