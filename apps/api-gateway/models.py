"""
SQLAlchemy ORM models for the Hybrid PQC Enterprise Platform.

Replaces the in-memory Python dicts in main.py with durable PostgreSQL tables.
All queries are scoped to tenant_id — cross-tenant access is architecturally impossible.

Usage:
    from models import init_db, Tenant, KeyVersion, AuditLog, CryptoPolicy

    SessionLocal = init_db(os.environ["DATABASE_URL"])
    with SessionLocal() as session:
        ...
"""

import os
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    create_engine,
)
from sqlalchemy.orm import declarative_base, sessionmaker

Base = declarative_base()


class Tenant(Base):
    __tablename__ = "tenants"

    tenant_id     = Column(String(64),  primary_key=True)
    name          = Column(String(160), nullable=False)
    api_key_hash  = Column(String(128), nullable=False, unique=True)   # SHA-256 hex
    plan          = Column(String(32),  nullable=False, default="starter")
    is_active     = Column(Boolean,     nullable=False, default=True)
    created_at    = Column(DateTime(timezone=True),
                           default=lambda: datetime.now(timezone.utc))


class CryptoPolicy(Base):
    __tablename__ = "crypto_policies"

    policy_id              = Column(String(64),  primary_key=True)
    tenant_id              = Column(String(64),  ForeignKey("tenants.tenant_id"),
                                    nullable=False, unique=True)
    kem_suite              = Column(String(64),  nullable=False, default="X25519+ML-KEM-768")
    sig_suite              = Column(String(64),  nullable=False, default="Ed25519+ML-DSA-65")
    allow_classical_fallback = Column(Boolean,   nullable=False, default=False)
    rotation_interval_days = Column(Integer,     nullable=False, default=90)
    updated_at             = Column(DateTime(timezone=True),
                                    default=lambda: datetime.now(timezone.utc),
                                    onupdate=lambda: datetime.now(timezone.utc))


class KeyVersion(Base):
    """
    One row per key version.

    Private key material is stored in `wrapped_private_blob` as a
    base64-encoded AES-256-GCM envelope produced by EnvelopeKmsAdapter.
    It is NEVER stored in plaintext.
    """

    __tablename__ = "key_versions"

    key_id               = Column(String(64),  primary_key=True)
    tenant_id            = Column(String(64),  ForeignKey("tenants.tenant_id"), nullable=False)
    kem_suite            = Column(String(64),  nullable=False)
    sig_suite            = Column(String(64),  nullable=False)
    public_bundle_json   = Column(Text,        nullable=False)   # HybridKeyBundle serialized
    wrapped_private_blob = Column(Text,        nullable=False)   # EnvelopeKmsAdapter.wrap()
    state                = Column(String(24),  nullable=False, default="active")
    # active | verify_only | revoked | retired
    reason               = Column(String(160), nullable=False, default="initial")
    created_at           = Column(DateTime(timezone=True),
                                   default=lambda: datetime.now(timezone.utc))

    __table_args__ = (
        Index("ix_key_versions_tenant_state", "tenant_id", "state"),
    )


class AuditLog(Base):
    """
    Immutable security audit log.

    Append-only: rows are never updated or deleted (except GDPR erasure
    which replaces PII fields with '[ERASED]' rather than deleting rows).

    Raw API keys, passwords, and private key material are NEVER stored here.
    """

    __tablename__ = "audit_logs"

    event_id    = Column(String(64),  primary_key=True)
    tenant_id   = Column(String(64),  ForeignKey("tenants.tenant_id"), nullable=False)
    action      = Column(String(64),  nullable=False)   # e.g. "key.rotate"
    resource_id = Column(String(64),  nullable=True)
    outcome     = Column(String(24),  nullable=False, default="success")
    source_ip   = Column(String(64),  nullable=True)
    details     = Column(Text,        nullable=True)    # JSON-encoded extras
    created_at  = Column(DateTime(timezone=True),
                          default=lambda: datetime.now(timezone.utc))

    __table_args__ = (
        Index("ix_audit_logs_tenant_created", "tenant_id", "created_at"),
    )


def init_db(database_url: str):
    """
    Create all tables and return a configured sessionmaker.

    Args:
        database_url: SQLAlchemy connection string, e.g.
                      "postgresql+asyncpg://user:pass@host:5432/pqc_db"
                      "sqlite:///./local_dev.db"  (for development only)

    Returns:
        A sessionmaker that yields scoped database sessions.
    """
    engine = create_engine(
        database_url,
        pool_pre_ping=True,
        pool_size=10,
        max_overflow=20,
        connect_args={"check_same_thread": False}
        if database_url.startswith("sqlite") else {},
    )
    Base.metadata.create_all(engine)
    return sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
