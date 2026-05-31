from sqlalchemy.orm import Session
from .database import engine, Base, SessionLocal
from .models import Member, Relationship, User
from .auth import hash_password

def seed_db(db: Session):
    # WIPE TABLES COMPLETELY
    db.query(Relationship).delete()
    db.query(Member).delete()
    db.query(User).delete()
    db.commit()

    # Seed Default Administrator
    admin_user = User(
        username="admin",
        password_hash=hash_password("adminpassword"),
        is_admin=True
    )
    db.add(admin_user)
    db.commit()

    # 1. Create Members (Strictly matching user specified top-down directed tree nodes)
    # Total: 15 members
    gen1 = [
        ("N K Abdu Haji", 1),
        ("Beevi", 1),
    ]
    gen2 = [
        ("Jameela", 2),
        ("Rahmath", 2),
        ("Aysha", 2),
        ("Nasim", 2),
        ("Kadeeja", 2),
    ]
    gen3 = [
        ("Foumida", 3),
        ("Favas", 3),
        ("Fahad", 3),
    ]
    gen4_fahad = [
        ("Abraad", 4),
        ("Falak", 4),
        ("Fadhil", 4),
    ]
    gen4_favas = [
        ("Ayish", 4),
        ("Khadeeja", 4),
    ]

    all_members = gen1 + gen2 + gen3 + gen4_fahad + gen4_favas

    for name, gen in all_members:
        member = Member(name=name, generation=gen)
        db.add(member)
    db.commit()

    # Retrieve all to map names to database IDs
    db_members = db.query(Member).all()
    members_dict = {m.name: m for m in db_members}

    # Helper function to add symmetric relationships (spouse only)
    def add_symmetric(m1_name, m2_name, rel_type):
        m1 = members_dict.get(m1_name)
        m2 = members_dict.get(m2_name)
        if m1 and m2:
            r1 = Relationship(member_id=m1.id, related_member_id=m2.id, relationship_type=rel_type)
            r2 = Relationship(member_id=m2.id, related_member_id=m1.id, relationship_type=rel_type)
            db.add(r1)
            db.add(r2)

    # Helper function to add parent-child relationships (parent -> child)
    def add_parent(parent_name, child_name):
        parent = members_dict.get(parent_name)
        child = members_dict.get(child_name)
        if parent and child:
            r = Relationship(member_id=parent.id, related_member_id=child.id, relationship_type="parent")
            db.add(r)

    # --- Seeding Generation 1 (Absolute Root Couple) ---
    add_symmetric("N K Abdu Haji", "Beevi", "spouse")

    # --- Seeding Generation 2 (Children of Beevi & Abdu Haji) ---
    gen2_names = [name for name, _ in gen2]
    for child in gen2_names:
        add_parent("Beevi", child)
        add_parent("N K Abdu Haji", child)

    # --- Seeding Generation 3 (Children of Aysha ONLY) ---
    gen3_names = [name for name, _ in gen3]
    for child in gen3_names:
        add_parent("Aysha", child)

    # --- Seeding Generation 4 (Children of Fahad ONLY) ---
    gen4_fahad_names = [name for name, _ in gen4_fahad]
    for child in gen4_fahad_names:
        add_parent("Fahad", child)

    # --- Seeding Generation 4 (Children of Favas ONLY) ---
    gen4_favas_names = [name for name, _ in gen4_favas]
    for child in gen4_favas_names:
        add_parent("Favas", child)

    db.commit()
    print("Database successfully wiped and re-seeded with strict parent-child directed mappings.")

if __name__ == "__main__":
    Base.metadata.create_all(bind=engine)
    db_session = SessionLocal()
    try:
        seed_db(db_session)
    finally:
        db_session.close()
