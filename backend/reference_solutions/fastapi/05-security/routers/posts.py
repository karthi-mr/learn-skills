"""Post endpoints."""

from fastapi import APIRouter, HTTPException
from schemas import PostIn, PostOut, PostUpdate
from security import CurrentUser
from storage import POSTS

router = APIRouter()


@router.get("/posts", response_model=list[PostOut])
def list_posts():
    return list(POSTS.values())


@router.post("/posts", response_model=PostOut, status_code=201)
def create_post(body: PostIn, user: CurrentUser):
    post_id = max(POSTS, default=0) + 1
    POSTS[post_id] = {"id": post_id, **body.model_dump(), "owner": user["username"]}
    return POSTS[post_id]


def _own_post(post_id: int, user: dict, admin_ok: bool = False) -> dict:
    post = POSTS.get(post_id)
    if not post:
        raise HTTPException(404, "Post not found")
    if admin_ok and user["role"] == "admin":
        return post
    if post["owner"] != user["username"]:
        raise HTTPException(403, "You can only modify your own posts")
    return post


@router.put("/posts/{post_id}", response_model=PostOut)
def update_post(post_id: int, body: PostUpdate, user: CurrentUser):
    post = _own_post(post_id, user)
    post.update(body.model_dump(exclude_unset=True))
    return post


@router.delete("/posts/{post_id}", status_code=204)
def delete_post(post_id: int, user: CurrentUser):
    _own_post(post_id, user, admin_ok=True)
    del POSTS[post_id]
