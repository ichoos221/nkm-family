from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from typing import List, Dict, Optional
import jwt

from .database import engine, Base, get_db
from .models import Member, Relationship, User
from .auth import verify_password, create_access_token, SECRET_KEY, ALGORITHM
from . import schemas
from .seed import seed_db

security = HTTPBearer()

def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security), db: Session = Depends(get_db)):
    token = credentials.credentials
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username: str = payload.get("sub")
        if username is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Could not validate credentials",
            )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials",
        )
    
    user = db.query(User).filter(User.username == username).first()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
        )
    return user

def require_admin(current_user: User = Depends(get_current_user)):
    if not current_user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only admin users can perform this action",
        )
    return current_user

# Initialize DB tables
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="Tharavadu Family Tree API",
    description="Backend API for managing the Tharavadu family tree, relationships, and canvas layouts.",
    version="1.0.0"
)

# Enable CORS for frontend development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # In production, restrict this to the frontend origin
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/api/health")
def health_check():
    return {"status": "healthy", "service": "tharavadu-api"}

@app.post("/api/auth/login", response_model=schemas.Token)
def login(credentials: schemas.UserLogin, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == credentials.username).first()
    if not user or not verify_password(credentials.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
        )
    
    access_token = create_access_token(data={"sub": user.username})
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "is_admin": user.is_admin
    }



@app.get("/api/members", response_model=List[schemas.Member])
def list_members(db: Session = Depends(get_db)):
    return db.query(Member).order_by(Member.generation, Member.name).all()

def get_lineage(m_id: int, db: Session) -> List[str]:
    path = []
    current_id = m_id
    while current_id:
        curr = db.query(Member).filter(Member.id == current_id).first()
        if not curr:
            break
        path.append(curr.name)
        if curr.generation == 1:
            break
        # Find parent
        parent_rel = db.query(Relationship).filter(
            Relationship.related_member_id == current_id,
            Relationship.relationship_type == "parent"
        ).first()
        if parent_rel:
            current_id = parent_rel.member_id
        else:
            break
    path.reverse()
    return path

@app.get("/api/members/{member_id}", response_model=schemas.MemberDetail)
def get_member(member_id: int, db: Session = Depends(get_db)):
    member = db.query(Member).filter(Member.id == member_id).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")

    # Fetch relationships where member is involved
    relationships = db.query(Relationship).filter(
        (Relationship.member_id == member_id) | (Relationship.related_member_id == member_id)
    ).all()

    detail = schemas.MemberDetail(
        id=member.id,
        name=member.name,
        generation=member.generation,
        parents=[],
        siblings=[],
        spouses=[],
        children=[],
        lineage_path=[]
    )

    for rel in relationships:
        # Determine the relation relative to this member
        if rel.relationship_type == "parent":
            if rel.related_member_id == member_id:
                # This member is the child, so the other is the parent
                p = db.query(Member).filter(Member.id == rel.member_id).first()
                if p:
                    detail.parents.append(schemas.RelativeInfo(
                        id=p.id, name=p.name, generation=p.generation, relationship_type="parent"
                    ))
            elif rel.member_id == member_id:
                # This member is the parent, so the other is the child
                c = db.query(Member).filter(Member.id == rel.related_member_id).first()
                if c:
                    detail.children.append(schemas.RelativeInfo(
                        id=c.id, name=c.name, generation=c.generation, relationship_type="child"
                    ))
        elif rel.relationship_type == "spouse":
            spouse_id = rel.related_member_id if rel.member_id == member_id else rel.member_id
            sp = db.query(Member).filter(Member.id == spouse_id).first()
            if sp and sp.id not in [s.id for s in detail.spouses]:
                detail.spouses.append(schemas.RelativeInfo(
                    id=sp.id, name=sp.name, generation=sp.generation, relationship_type="spouse"
                ))
        elif rel.relationship_type == "sibling":
            sibling_id = rel.related_member_id if rel.member_id == member_id else rel.member_id
            sib = db.query(Member).filter(Member.id == sibling_id).first()
            if sib and sib.id not in [s.id for s in detail.siblings]:
                detail.siblings.append(schemas.RelativeInfo(
                    id=sib.id, name=sib.name, generation=sib.generation, relationship_type="sibling"
                ))

    # Resolve direct lineage path back to Generation 1
    detail.lineage_path = get_lineage(member_id, db)
    return detail

@app.get("/api/relationship", response_model=schemas.RelationshipResponse)
def calculate_relationship(from_id: int, to_id: int, db: Session = Depends(get_db)):
    """
    Calculates the exact relationship type and shortest path between two members.
    Uses BFS for path tracing and LCA distance analysis for relation labeling.
    """
    m1 = db.query(Member).filter(Member.id == from_id).first()
    m2 = db.query(Member).filter(Member.id == to_id).first()
    if not m1 or not m2:
        raise HTTPException(status_code=404, detail="One or both members not found")

    if from_id == to_id:
        return schemas.RelationshipResponse(relationship="Self", path=[m1.name])

    # Fetch lookup map
    members = db.query(Member).all()
    members_by_id = {m.id: m for m in members}

    # Build undirected adjacency graph
    relationships = db.query(Relationship).all()
    adj = {}
    for r in relationships:
        adj.setdefault(r.member_id, set()).add(r.related_member_id)
        adj.setdefault(r.related_member_id, set()).add(r.member_id)

    # Shortest path trace (BFS)
    queue = [[from_id]]
    visited = {from_id}
    shortest_path = None

    while queue:
        path = queue.pop(0)
        curr = path[-1]
        if curr == to_id:
            shortest_path = path
            break
        for neighbor in adj.get(curr, []):
            if neighbor not in visited:
                visited.add(neighbor)
                new_path = list(path)
                new_path.append(neighbor)
                queue.append(new_path)

    if not shortest_path:
        raise HTTPException(status_code=400, detail="No relationship path found between these members")

    path_names = [members_by_id[mid].name for mid in shortest_path]

    # Check direct spouse link
    spouse_rel = db.query(Relationship).filter(
        Relationship.member_id == from_id,
        Relationship.related_member_id == to_id,
        Relationship.relationship_type == "spouse"
    ).first()
    if spouse_rel:
        return schemas.RelationshipResponse(relationship="Spouse", path=path_names)

    # Helper to calculate ancestor generations
    def get_ancestors(start_id):
        dists = {start_id: 0}
        q = [(start_id, 0)]
        vis = {start_id}
        while q:
            c_id, d = q.pop(0)
            parent_rels = db.query(Relationship).filter(
                Relationship.related_member_id == c_id,
                Relationship.relationship_type == "parent"
            ).all()
            for r in parent_rels:
                if r.member_id not in vis:
                    vis.add(r.member_id)
                    dists[r.member_id] = d + 1
                    q.append((r.member_id, d + 1))
        return dists

    ancestors_A = get_ancestors(from_id)
    ancestors_B = get_ancestors(to_id)

    common = set(ancestors_A.keys()) & set(ancestors_B.keys())

    if not common:
        # Fallback if connected by marriage but no direct biological ancestor
        return schemas.RelationshipResponse(relationship="Relative (by marriage)", path=path_names)

    # Find LCA closest common ancestor minimizing generational distance
    lca_id = min(common, key=lambda c: ancestors_A[c] + ancestors_B[c])
    d_A = ancestors_A[lca_id]
    d_B = ancestors_B[lca_id]

    rel_name = "Relative"
    if d_A == 0 and d_B == 1:
        rel_name = "Parent"
    elif d_A == 1 and d_B == 0:
        rel_name = "Child"
    elif d_A == 0 and d_B == 2:
        rel_name = "Grandparent"
    elif d_A == 2 and d_B == 0:
        rel_name = "Grandchild"
    elif d_A == 0 and d_B == 3:
        rel_name = "Great-Grandparent"
    elif d_A == 3 and d_B == 0:
        rel_name = "Great-Grandchild"
    elif d_A == 1 and d_B == 1:
        rel_name = "Sibling"
    elif d_A == 1 and d_B == 2:
        rel_name = "Uncle/Aunt"
    elif d_A == 2 and d_B == 1:
        rel_name = "Niece/Nephew"
    elif d_A == 2 and d_B == 2:
        rel_name = "First Cousin"
    elif d_A == 2 and d_B == 3:
        rel_name = "First Cousin Once Removed"
    elif d_A == 3 and d_B == 2:
        rel_name = "First Cousin Once Removed"
    elif d_A == 3 and d_B == 3:
        rel_name = "Second Cousin"
    else:
        if d_A < d_B:
            rel_name = f"Ancestor (Gen diff: {d_B - d_A})"
        else:
            rel_name = f"Descendant (Gen diff: {d_A - d_B})"

    return schemas.RelationshipResponse(relationship=rel_name, path=path_names)

@app.get("/api/members/{member_id}/relatives", response_model=List[schemas.RelativeInfo])
def get_member_relatives(member_id: int, db: Session = Depends(get_db)):
    """
    Fetch immediate relatives of a member (parents, siblings, children, spouses).
    Useful for populating verification dropdowns.
    """
    member = db.query(Member).filter(Member.id == member_id).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")

    relatives = []
    relationships = db.query(Relationship).filter(
        (Relationship.member_id == member_id) | (Relationship.related_member_id == member_id)
    ).all()

    seen_ids = set()

    for rel in relationships:
        rel_id = None
        rel_type = ""
        
        if rel.relationship_type == "parent":
            if rel.related_member_id == member_id:
                rel_id = rel.member_id
                rel_type = "Parent"
            else:
                rel_id = rel.related_member_id
                rel_type = "Child"
        elif rel.relationship_type == "spouse":
            rel_id = rel.related_member_id if rel.member_id == member_id else rel.member_id
            rel_type = "Spouse"
        elif rel.relationship_type == "sibling":
            rel_id = rel.related_member_id if rel.member_id == member_id else rel.member_id
            rel_type = "Sibling"

        if rel_id and rel_id not in seen_ids:
            rel_m = db.query(Member).filter(Member.id == rel_id).first()
            if rel_m:
                relatives.append(schemas.RelativeInfo(
                    id=rel_m.id,
                    name=rel_m.name,
                    generation=rel_m.generation,
                    relationship_type=rel_type
                ))
                seen_ids.add(rel_id)

    # Sort by relationship type and name
    relatives.sort(key=lambda r: (r.relationship_type, r.name))
    return relatives

@app.post("/api/members", response_model=schemas.Member, status_code=status.HTTP_201_CREATED)
def create_member(member: schemas.MemberCreate, db: Session = Depends(get_db)):
    db_member = Member(name=member.name, generation=member.generation)
    db.add(db_member)
    db.commit()
    db.refresh(db_member)
    return db_member

@app.post("/api/relationships", response_model=schemas.Relationship, status_code=status.HTTP_201_CREATED)
def create_relationship(relationship: schemas.RelationshipCreate, db: Session = Depends(get_db)):
    # Check if both members exist
    m1 = db.query(Member).filter(Member.id == relationship.member_id).first()
    m2 = db.query(Member).filter(Member.id == relationship.related_member_id).first()
    
    if not m1 or not m2:
        raise HTTPException(status_code=404, detail="One or both members do not exist")

    # Prevent self-relationship
    if relationship.member_id == relationship.related_member_id:
        raise HTTPException(status_code=400, detail="A member cannot have a relationship with themselves")

    # Add the primary relationship
    db_rel = Relationship(
        member_id=relationship.member_id,
        related_member_id=relationship.related_member_id,
        relationship_type=relationship.relationship_type
    )
    
    try:
        # Check if it already exists
        existing = db.query(Relationship).filter(
            Relationship.member_id == relationship.member_id,
            Relationship.related_member_id == relationship.related_member_id,
            Relationship.relationship_type == relationship.relationship_type
        ).first()
        
        if not existing:
            db.add(db_rel)
            
        # For symmetric relationships (spouse and sibling), automatically create the reverse link
        if relationship.relationship_type in ["spouse", "sibling"]:
            existing_reverse = db.query(Relationship).filter(
                Relationship.member_id == relationship.related_member_id,
                Relationship.related_member_id == relationship.member_id,
                Relationship.relationship_type == relationship.relationship_type
            ).first()
            
            if not existing_reverse:
                db_rel_reverse = Relationship(
                    member_id=relationship.related_member_id,
                    related_member_id=relationship.member_id,
                    relationship_type=relationship.relationship_type
                )
                db.add(db_rel_reverse)

        # Also, let's propagate relationships logically if appropriate:
        # E.g., if A is a sibling of B, and B has a parent P, A also has parent P.
        # This keeps the tree clean. Let's run this auto-propagation!
        if relationship.relationship_type == "sibling":
            # Find B's parents
            parents = db.query(Relationship).filter(
                Relationship.related_member_id == relationship.related_member_id,
                Relationship.relationship_type == "parent"
            ).all()
            for p in parents:
                # Link P as parent of A (member_id = parent_id, related_member_id = A_id)
                exist_p = db.query(Relationship).filter(
                    Relationship.member_id == p.member_id,
                    Relationship.related_member_id == relationship.member_id,
                    Relationship.relationship_type == "parent"
                ).first()
                if not exist_p:
                    db.add(Relationship(
                        member_id=p.member_id,
                        related_member_id=relationship.member_id,
                        relationship_type="parent"
                    ))
                    
        # E.g. if A is a child of P (parent relationship P -> A), and P has a sibling S,
        # we don't necessarily need parent links from S, but if A is a child of P, and P has a spouse M,
        # A should also be a child of M! Let's link that too:
        if relationship.relationship_type == "parent":
            # P is relationship.member_id (parent), A is relationship.related_member_id (child)
            # Find P's spouse
            spouse_rel = db.query(Relationship).filter(
                Relationship.member_id == relationship.member_id,
                Relationship.relationship_type == "spouse"
            ).first()
            if spouse_rel:
                m_id = spouse_rel.related_member_id
                exist_spouse_parent = db.query(Relationship).filter(
                    Relationship.member_id == m_id,
                    Relationship.related_member_id == relationship.related_member_id,
                    Relationship.relationship_type == "parent"
                ).first()
                if not exist_spouse_parent:
                    db.add(Relationship(
                        member_id=m_id,
                        related_member_id=relationship.related_member_id,
                        relationship_type="parent"
                    ))

        db.commit()
        if not db_rel.id:
            # If the direct one already existed, retrieve it
            db_rel = db.query(Relationship).filter(
                Relationship.member_id == relationship.member_id,
                Relationship.related_member_id == relationship.related_member_id,
                Relationship.relationship_type == relationship.relationship_type
            ).first()
        return db_rel
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Database error: {str(e)}")

@app.put("/api/members/{id}", response_model=schemas.Member)
def update_member(id: int, member_data: schemas.MemberCreate, db: Session = Depends(get_db), current_user: User = Depends(require_admin)):
    db_member = db.query(Member).filter(Member.id == id).first()
    if not db_member:
        raise HTTPException(status_code=404, detail="Member not found")
    
    db_member.name = member_data.name.strip()
    db_member.generation = member_data.generation
    try:
        db.commit()
        db.refresh(db_member)
        return db_member
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to update member: {str(e)}")

@app.delete("/api/members/{id}", status_code=status.HTTP_200_OK)
def delete_member(id: int, db: Session = Depends(get_db), current_user: User = Depends(require_admin)):
    db_member = db.query(Member).filter(Member.id == id).first()
    if not db_member:
        raise HTTPException(status_code=404, detail="Member not found")
    
    try:
        db.delete(db_member)
        db.commit()
        return {"status": "success", "message": f"Successfully deleted member {id} and all their relationships."}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to delete member: {str(e)}")

@app.get("/api/tree", response_model=schemas.TreeData)
def get_tree_layout(collapsed: Optional[str] = None, db: Session = Depends(get_db)):
    """
    Calculates dynamic layout coordinates (x, y) for family members.
    Supports branch collapsing: hidden descendants are recursively nested
    under their parent's coordinates and flagged as hidden.
    """
    members = db.query(Member).all()
    if not members:
        return schemas.TreeData(nodes=[], edges=[])

    members_by_id = {m.id: m for m in members}
    relationships = db.query(Relationship).all()

    # Pre-map relationships
    parents = {}
    children = {}
    spouses = {}
    siblings = {}

    for rel in relationships:
        if rel.relationship_type == "parent":
            p_id, c_id = rel.member_id, rel.related_member_id
            children.setdefault(p_id, []).append(c_id)
            parents.setdefault(c_id, []).append(p_id)
        elif rel.relationship_type == "spouse":
            spouses[rel.member_id] = rel.related_member_id
        elif rel.relationship_type == "sibling":
            siblings.setdefault(rel.member_id, []).append(rel.related_member_id)

    # Parse collapsed node IDs
    collapsed_ids = set()
    if collapsed:
        try:
            collapsed_ids = {int(x) for x in collapsed.split(",") if x}
        except ValueError:
            pass

    positioned = {}   # id -> (x, y)
    hidden_nodes = set()  # set of hidden node IDs (descendants of collapsed nodes)

    # Identify roots (Generation 1, or members without parents)
    roots = [m for m in members if m.generation == 1]
    if not roots:
        roots = [m for m in members if m.id not in parents]

    # Organize roots into unique couples or individuals
    processed_roots = set()
    root_groups = []
    for r in roots:
        if r.id in processed_roots:
            continue
        if r.id in spouses:
            spouse_id = spouses[r.id]
            root_groups.append((r.id, spouse_id))
            processed_roots.add(r.id)
            processed_roots.add(spouse_id)
        else:
            root_groups.append((r.id, None))
            processed_roots.add(r.id)

    current_x = 100

    def layout_subtree(m_id, x_pos, hidden_parent_pos=None):
        m = members_by_id[m_id]
        y_pos = (m.generation - 1) * 180  # Generation height step

        # If under a collapsed parent, position this node at the parent's exact coordinate
        if hidden_parent_pos is not None:
            positioned[m_id] = hidden_parent_pos
            hidden_nodes.add(m_id)

            sp_id = spouses.get(m_id)
            if sp_id and sp_id not in positioned:
                positioned[sp_id] = hidden_parent_pos
                hidden_nodes.add(sp_id)

            # Recurse descendants to put them at the same hidden coordinate
            m_children = children.get(m_id, [])
            sp_children = children.get(sp_id, []) if sp_id else []
            all_child_ids = list(set(m_children + sp_children))
            for c_id in all_child_ids:
                layout_subtree(c_id, x_pos, hidden_parent_pos)
            return x_pos

        # Check if already positioned
        if m_id in positioned:
            return positioned[m_id][0]

        sp_id = spouses.get(m_id)
        is_collapsed = m_id in collapsed_ids or (sp_id and sp_id in collapsed_ids)

        if sp_id and sp_id not in positioned:
            # Layout spouse next to member
            positioned[m_id] = (x_pos, y_pos)
            positioned[sp_id] = (x_pos + 180, y_pos)

            mid_x = x_pos + 90
            m_children = children.get(m_id, [])
            sp_children = children.get(sp_id, [])
            all_child_ids = list(set(m_children + sp_children))
            all_child_ids.sort(key=lambda cid: (members_by_id[cid].generation, members_by_id[cid].name))

            if all_child_ids:
                if is_collapsed:
                    # Parent is collapsed. Place children at parents' midpoint and flag hidden
                    for c_id in all_child_ids:
                        layout_subtree(c_id, mid_x, (mid_x, y_pos))
                else:
                    child_count = len(all_child_ids)
                    child_spacing = 220
                    total_width = (child_count - 1) * child_spacing
                    start_x = mid_x - (total_width / 2)

                    for idx, c_id in enumerate(all_child_ids):
                        cx = start_x + idx * child_spacing
                        layout_subtree(c_id, cx, None)
            return mid_x
        else:
            # Layout single member
            positioned[m_id] = (x_pos, y_pos)

            m_children = children.get(m_id, [])
            m_children.sort(key=lambda cid: (members_by_id[cid].generation, members_by_id[cid].name))

            if m_children:
                if is_collapsed:
                    # Place children at parent's coordinate and flag hidden
                    for c_id in m_children:
                        layout_subtree(c_id, x_pos, (x_pos, y_pos))
                else:
                    child_count = len(m_children)
                    child_spacing = 220
                    total_width = (child_count - 1) * child_spacing
                    start_x = x_pos - (total_width / 2)

                    for idx, c_id in enumerate(m_children):
                        cx = start_x + idx * child_spacing
                        layout_subtree(c_id, cx, None)
            return x_pos

    # Lay out root groups
    for rg in root_groups:
        m_id, sp_id = rg
        if sp_id:
            layout_subtree(m_id, current_x)
            current_x += 500
        else:
            layout_subtree(m_id, current_x)
            current_x += 300

    # Ensure any disconnected nodes still get a position
    for m in members:
        if m.id not in positioned:
            positioned[m.id] = (100, (m.generation - 1) * 180)

    # Build React Flow Nodes
    rf_nodes = []
    for m in members:
        x, y = positioned[m.id]
        
        # Check if this member or their spouse has children in the database
        spouse_id = spouses.get(m.id)
        has_children = len(children.get(m.id, [])) > 0 or (spouse_id is not None and len(children.get(spouse_id, [])) > 0)
        
        rf_nodes.append(schemas.ReactFlowNode(
            id=str(m.id),
            data={
                "label": m.name,
                "generation": m.generation,
                "hasSpouse": m.id in spouses,
                "hasChildren": has_children,
                "isCollapsed": m.id in collapsed_ids or (spouse_id is not None and spouse_id in collapsed_ids)
            },
            position={"x": x, "y": y},
            hidden=m.id in hidden_nodes
        ))

    # Build React Flow Edges
    rf_edges = []
    seen_edges = set()

    for rel in relationships:
        edge_is_hidden = rel.member_id in hidden_nodes or rel.related_member_id in hidden_nodes

        if rel.relationship_type == "parent":
            edge_id = f"e-parent-{rel.member_id}-{rel.related_member_id}"
            rf_edges.append(schemas.ReactFlowEdge(
                id=edge_id,
                source=str(rel.member_id),
                target=str(rel.related_member_id),
                type="smoothstep",
                style={"stroke": "rgba(30, 41, 59, 0.15)", "strokeWidth": 2},
                hidden=edge_is_hidden
            ))
        elif rel.relationship_type == "spouse":
            edge_key = tuple(sorted([rel.member_id, rel.related_member_id]))
            if edge_key not in seen_edges:
                edge_id = f"e-spouse-{rel.member_id}-{rel.related_member_id}"
                rf_edges.append(schemas.ReactFlowEdge(
                    id=edge_id,
                    source=str(rel.member_id),
                    target=str(rel.related_member_id),
                    type="simplebezier",
                    animated=True,
                    style={"stroke": "rgba(124, 58, 237, 0.4)", "strokeWidth": 2, "strokeDasharray": "5 5"},
                    hidden=edge_is_hidden
                ))
                seen_edges.add(edge_key)

    return schemas.TreeData(nodes=rf_nodes, edges=rf_edges)

if __name__ == "__main__":
    import uvicorn
    import os
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run("backend.main:app", host="0.0.0.0", port=port, reload=True)
