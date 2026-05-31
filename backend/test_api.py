import os
import sys

# Add current directory to path
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient
from backend.main import app
from backend.database import SessionLocal, engine, Base

client = TestClient(app)

def test_backend():
    print("Testing backend connectivity and endpoints...")

    # Test health check
    res = client.get("/api/health")
    assert res.status_code == 200
    print("✓ Health check endpoint works.")

    # 1. Verify /api/seed endpoint is permanently removed (returns 404)
    res = client.post("/api/seed")
    assert res.status_code == 404
    print("✓ Seed/Reset endpoint is permanently deleted (returns 404).")

    # 2. Test login with invalid credentials (should fail with 401)
    res = client.post("/api/auth/login", json={"username": "admin", "password": "wrongpassword"})
    assert res.status_code == 401
    print("✓ Invalid login attempts rejected successfully.")

    # 3. Test login with valid admin credentials (should succeed)
    res = client.post("/api/auth/login", json={"username": "admin", "password": "adminpassword"})
    assert res.status_code == 200
    token_data = res.json()
    assert "access_token" in token_data
    assert token_data["is_admin"] is True
    print("✓ Successful Admin login returns valid JWT token.")

    # 4. Verify /api/seed returns 404 even with admin token headers
    token = token_data["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    res = client.post("/api/seed", headers=headers)
    assert res.status_code == 404
    print("✓ Seed/Reset endpoint is completely inaccessible (returns 404 with token).")

    # Get members list
    res = client.get("/api/members")
    assert res.status_code == 200
    members = res.json()
    assert len(members) > 0
    print(f"✓ Retrieved {len(members)} members from seeded database.")

    # Get single member metadata (let's check Abdu Haji)
    abdu_haji = [m for m in members if m["name"] == "N K Abdu Haji"][0]
    res = client.get(f"/api/members/{abdu_haji['id']}")
    assert res.status_code == 200
    details = res.json()
    assert len(details["spouses"]) > 0
    assert len(details["children"]) > 0
    print("✓ Detailed member metadata fetches correctly.")

    # Get dynamic tree layout
    res = client.get("/api/tree")
    assert res.status_code == 200
    tree = res.json()
    assert len(tree["nodes"]) > 0
    assert len(tree["edges"]) > 0
    print(f"✓ Computed tree coordinates successfully ({len(tree['nodes'])} nodes, {len(tree['edges'])} edges).")

    # Get relatives of a member (e.g. Fahad)
    fahad = [m for m in members if m["name"] == "Fahad"][0]
    res = client.get(f"/api/members/{fahad['id']}/relatives")
    assert res.status_code == 200
    relatives = res.json()
    assert len(relatives) > 0
    print(f"✓ Retrieved relatives for {fahad['name']} successfully.")

    # Test upgraded Lineage Path for Gen 4 (e.g. Abraad)
    abraad = [m for m in members if m["name"] == "Abraad"][0]
    res = client.get(f"/api/members/{abraad['id']}")
    assert res.status_code == 200
    abraad_details = res.json()
    assert len(abraad_details["lineage_path"]) == 4
    assert abraad_details["lineage_path"][-1] == "Abraad"
    assert abraad_details["lineage_path"][0] in ["N K Abdu Haji", "Beevi"]
    print("✓ Ancestral Lineage path calculated and returned correctly.")

    # Test Relationship Calculator (Aysha -> Abraad = Grandparent)
    aysha = [m for m in members if m["name"] == "Aysha"][0]
    res = client.get(f"/api/relationship?from_id={aysha['id']}&to_id={abraad['id']}")
    assert res.status_code == 200
    rel_res = res.json()
    assert rel_res["relationship"] == "Grandparent"
    assert rel_res["path"] == ["Aysha", "Fahad", "Abraad"]
    print("✓ Relationship Finder endpoint calculated 'Grandparent' successfully.")

    # Test Relationship Calculator (Fadhil -> Khadeeja = First Cousin)
    fadhil = [m for m in members if m["name"] == "Fadhil"][0]
    khadeeja = [m for m in members if m["name"] == "Khadeeja"][0]
    res = client.get(f"/api/relationship?from_id={fadhil['id']}&to_id={khadeeja['id']}")
    assert res.status_code == 200
    rel_res = res.json()
    assert rel_res["relationship"] == "First Cousin"
    print("✓ Relationship Finder endpoint calculated 'First Cousin' successfully.")

    # 5. Test Public Member Creation (open to everyone without token)
    res = client.post("/api/members", json={"name": "Public Test", "generation": 3})
    assert res.status_code == 201
    public_member = res.json()
    public_id = public_member["id"]
    print("✓ Public member creation succeeds without auth tokens.")

    # 6. Test Public Relationship Linkage (open to everyone without token)
    fahad_id = fahad["id"]
    res = client.post("/api/relationships", json={
        "member_id": fahad_id,
        "related_member_id": public_id,
        "relationship_type": "sibling"
    })
    assert res.status_code == 201
    print("✓ Public relationship linkage succeeds without auth tokens.")

    # 7. Test Unauthorized Edit and Delete (must fail without admin token)
    res = client.put(f"/api/members/{public_id}", json={"name": "Edit Attempt", "generation": 3})
    assert res.status_code in [401, 403]
    res = client.delete(f"/api/members/{public_id}")
    assert res.status_code in [401, 403]
    print("✓ Unauthorized member edits and deletions are successfully blocked.")

    # 8. Test Authorized Admin Edit and Delete (must succeed)
    res = client.put(f"/api/members/{public_id}", json={"name": "Public Test Edit", "generation": 3}, headers=headers)
    assert res.status_code == 200
    assert res.json()["name"] == "Public Test Edit"
    print("✓ Authorized Admin member edits succeed.")

    res = client.delete(f"/api/members/{public_id}", headers=headers)
    assert res.status_code == 200
    print("✓ Authorized Admin member deletions succeed.")

    print("\nALL BACKEND TESTS PASSED SUCCESSFULLY!")

if __name__ == "__main__":
    test_backend()
