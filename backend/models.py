from sqlalchemy import Column, Integer, String, ForeignKey, UniqueConstraint, Boolean
from sqlalchemy.orm import relationship
from .database import Base

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=False)
    is_admin = Column(Boolean, default=False, nullable=False)

class Member(Base):
    __tablename__ = "members"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    generation = Column(Integer, nullable=False)

    # SQLAlchemy relationships
    relationships_from = relationship(
        "Relationship",
        foreign_keys="[Relationship.member_id]",
        back_populates="member",
        cascade="all, delete-orphan"
    )
    relationships_to = relationship(
        "Relationship",
        foreign_keys="[Relationship.related_member_id]",
        back_populates="related_member",
        cascade="all, delete-orphan"
    )

class Relationship(Base):
    __tablename__ = "relationships"

    id = Column(Integer, primary_key=True, index=True)
    member_id = Column(Integer, ForeignKey("members.id", ondelete="CASCADE"), nullable=False)
    related_member_id = Column(Integer, ForeignKey("members.id", ondelete="CASCADE"), nullable=False)
    relationship_type = Column(String, nullable=False) # 'parent', 'spouse', 'sibling'

    # Back references
    member = relationship("Member", foreign_keys=[member_id], back_populates="relationships_from")
    related_member = relationship("Member", foreign_keys=[related_member_id], back_populates="relationships_to")

    __table_args__ = (
        UniqueConstraint("member_id", "related_member_id", "relationship_type", name="uq_member_relation"),
    )
