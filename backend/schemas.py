from pydantic import BaseModel
from typing import List, Optional

class MemberBase(BaseModel):
    name: str
    generation: int

class MemberCreate(MemberBase):
    pass

class Member(MemberBase):
    id: int

    class Config:
        from_attributes = True

class RelationshipBase(BaseModel):
    member_id: int
    related_member_id: int
    relationship_type: str # 'parent', 'spouse', 'sibling'

class RelationshipCreate(RelationshipBase):
    pass

class Relationship(RelationshipBase):
    id: int

    class Config:
        from_attributes = True

class RelativeInfo(BaseModel):
    id: int
    name: str
    generation: int
    relationship_type: str

class MemberDetail(BaseModel):
    id: int
    name: str
    generation: int
    parents: List[RelativeInfo] = []
    siblings: List[RelativeInfo] = []
    spouses: List[RelativeInfo] = []
    children: List[RelativeInfo] = []
    lineage_path: List[str] = []

class ReactFlowNode(BaseModel):
    id: str
    type: str = "customNode"
    data: dict
    position: dict
    hidden: Optional[bool] = False

class ReactFlowEdge(BaseModel):
    id: str
    source: str
    target: str
    type: str = "smoothstep"
    animated: bool = False
    style: Optional[dict] = None
    hidden: Optional[bool] = False

class TreeData(BaseModel):
    nodes: List[ReactFlowNode]
    edges: List[ReactFlowEdge]

class RelationshipResponse(BaseModel):
    relationship: str
    path: List[str]

class UserBase(BaseModel):
    username: str

class UserCreate(UserBase):
    password: str
    is_admin: Optional[bool] = False

class UserLogin(UserBase):
    password: str

class UserResponse(UserBase):
    id: int
    is_admin: bool

    class Config:
        from_attributes = True

class Token(BaseModel):
    access_token: str
    token_type: str
    is_admin: bool
