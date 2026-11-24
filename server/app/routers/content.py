"""Content endpoints (User <-> Video links)."""

import re
import uuid
from datetime import datetime, timezone
from typing import List, Literal, Optional
from fastapi import APIRouter, Depends, HTTPException, status, BackgroundTasks, Query
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from server.app.config import settings
from server.app.database import get_db
from server.app.models.content import AddContentRequest, ContentItemResponse, LibraryPageResponse
from server.app.models.video import VideoModel
from server.app.services.auth_service import get_current_user, get_optional_current_user, is_admin
from server.app.services.youtube_service import extract_youtube_id, fetch_video_details, fetch_video_metadata
from server.app.services import video_queue
from server.app.services.video_lookup import load_video_or_placeholder, recover_stuck_videos, video_model_for

router = APIRouter(prefix="/api/content", tags=["content"])


@router.post("", status_code=status.HTTP_201_CREATED, response_model=ContentItemResponse)
async def add_content(
    req: AddContentRequest,
    background_tasks: BackgroundTasks,
    current_user: dict = Depends(get_current_user)
):
    db = get_db()
    if db is None:
        raise HTTPException(status_code=503, detail={"message": "שירות מסד הנתונים אינו זמין"})

    youtube_id = extract_youtube_id(req.url_or_id)
    if not youtube_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"message": "קישור או מזהה יוטיוב אינו תקין"}
        )

    user_id = current_user["id"]
    now = datetime.now(timezone.utc)

    # 1. Check global videos collection
    existing_video = await db.videos.find_one({"youtube_id": youtube_id})
    
    if existing_video:
        video_id = existing_video["id"]
        # Check if already linked to this user
        existing_content = await db.content.find_one({"user_id": user_id, "video_id": video_id})
        if not existing_content:
            content_id = str(uuid.uuid4())
            content_doc = {
                "id": content_id,
                "user_id": user_id,
                "video_id": video_id,
                "created_at": now
            }
            await db.content.insert_one(content_doc)
        else:
            content_id = existing_content["id"]

        # If it was processing, it will finish on its own. If ready or questions_failed, return as is.
        return ContentItemResponse(
            id=content_id,
            user_id=user_id,
            video_id=video_id,
            video=video_model_for(existing_video, user_id),
            created_at=now,
            already_exists=True
        )

    # Video does not exist yet. If it was deleted before, reuse its old id so
    # every old reference (content links, classes, sessions) works again.
    tombstone = await db.deleted_videos.find_one({"youtube_id": youtube_id})
    video_id = tombstone["video_id"] if tombstone else str(uuid.uuid4())

    # A NEW video costs quota: check what can be known now (duration and live status from
    # the YouTube Data API, when YOUTUBE_API_KEY is set) before creating anything.
    details = await fetch_video_details(youtube_id)
    known_duration = details["duration_seconds"] if details else None
    await video_queue.precheck_new_processing(
        db, current_user, known_duration, live=bool(details and details["live"]))

    meta = await fetch_video_metadata(youtube_id)
    initial_title = meta.get("title", f"YouTube Video ({youtube_id})")

    video_doc = {
        "id": video_id,
        "youtube_id": youtube_id,
        "title": initial_title,
        # The real duration from the YouTube Data API when known (shown on the card while
        # queued/processing/failed too); otherwise the processor fills in the transcript's.
        "duration_seconds": float(known_duration) if known_duration else 0.0,
        "duration_source": "youtube" if known_duration else None,
        "categories": ["אחר"],
        "segments": [],
        # Queued first; started right below if one of the user's 2 slots is free.
        "status": "queued",
        "failure_reason": None,
        "processed_at": None,
        "created_at": now,
        "last_retry_at": None,
        # Set only here, when the shared video is created (also when a deleted one is added
        # again); later adders only get a content link, so these are never overwritten.
        "added_by_user_id": user_id,
        "added_at": now,
        # Who pays for this processing, and its duration if known already.
        "quota_user_id": user_id,
        "queued_at": now,
        "known_duration_seconds": known_duration,
    }
    await db.videos.insert_one(video_doc)

    if tombstone:
        await db.deleted_videos.delete_one({"youtube_id": youtube_id})

    # The user may already have a link (the "unavailable" item): don't duplicate it.
    existing_link = await db.content.find_one({"user_id": user_id, "video_id": video_id})
    if existing_link:
        content_id = existing_link["id"]
    else:
        content_id = str(uuid.uuid4())
        await db.content.insert_one({
            "id": content_id,
            "user_id": user_id,
            "video_id": video_id,
            "created_at": now
        })

    # Start it now if a slot is free (otherwise it waits in the user's queue).
    await video_queue.start_next_for_user(db, user_id)
    current_doc = await db.videos.find_one({"id": video_id}) or video_doc

    return ContentItemResponse(
        id=content_id,
        user_id=user_id,
        video_id=video_id,
        video=video_model_for(current_doc, user_id),
        created_at=now
    )


@router.get("", response_model=List[ContentItemResponse])
async def list_user_content(
    search: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    scope: Optional[str] = Query("mine", description="'mine' for user's videos, 'all' for library"),
    current_user: Optional[dict] = Depends(get_optional_current_user)
):
    db = get_db()
    user_id = current_user["id"] if current_user else None
    if scope != "all" and current_user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"message": "לא נמצאה הזדהות חוקית. אנא התחבר מחדש."}
        )
    await recover_stuck_videos(db)

    if scope == "all":
        # Library view: all available videos, newest first (before the 200 limit, so the
        # newest videos are always included).
        all_videos_cursor = db.videos.find({}).sort("created_at", -1)
        all_videos = await all_videos_cursor.to_list(length=200)
        
        # Map user's existing content to associate content_id if exists
        user_contents = await db.content.find({"user_id": user_id}).to_list(length=500) if user_id else []
        video_to_content_id = {c["video_id"]: c["id"] for c in user_contents}

        items = []
        for v in all_videos:
            c_id = video_to_content_id.get(v["id"], f"lib-{v['id']}")
            items.append(ContentItemResponse(
                id=c_id,
                user_id=user_id,
                video_id=v["id"],
                video=video_model_for(v, user_id),
                created_at=v.get("created_at", datetime.now(timezone.utc))
            ))
    else:
        # My Videos view: only user's uploaded videos
        content_cursor = db.content.find({"user_id": user_id}).sort("created_at", -1)
        user_contents = await content_cursor.to_list(length=200)

        items = []
        for c in user_contents:
            video_model = await load_video_or_placeholder(db, c["video_id"], user_id)
            if video_model:
                items.append(ContentItemResponse(
                    id=c["id"],
                    user_id=user_id,
                    video_id=c["video_id"],
                    video=video_model,
                    created_at=c["created_at"]
                ))

    # Apply search and category filtering in memory
    filtered = []
    for item in items:
        if search:
            query = search.strip().lower()
            title_match = query in item.video.title.lower()
            topic_match = any(query in cat.lower() for cat in item.video.categories)
            if not (title_match or topic_match):
                continue
        if category and category != "הכל":
            if category not in item.video.categories:
                continue
        filtered.append(item)

    if scope == "all" and current_user and is_admin(current_user):
        return await _admin_library_response(db, filtered, {v["id"]: v for v in all_videos})
    return filtered


async def _admin_library_response(db, items: List[ContentItemResponse], videos_by_id: dict) -> JSONResponse:
    """The same entries as everyone gets, plus who added each video and when (admins only)."""
    return JSONResponse(content=await _admin_library_entries(db, items, videos_by_id))


async def _admin_library_entries(db, items: List[ContentItemResponse], videos_by_id: dict) -> list:
    adder_ids = {
        videos_by_id[item.video_id].get("added_by_user_id")
        for item in items
        if videos_by_id.get(item.video_id, {}).get("added_by_user_id")
    }
    emails_by_id = {}
    if adder_ids:
        # One batched lookup for all entries.
        async for u in db.users.find({"id": {"$in": list(adder_ids)}}, {"id": 1, "email": 1}):
            emails_by_id[u["id"]] = u.get("email")

    payload = []
    for item in items:
        entry = jsonable_encoder(item)
        raw = videos_by_id.get(item.video_id, {})
        adder_id = raw.get("added_by_user_id")
        # Legacy videos (no adder stored): the video's own creation time.
        entry["added_at"] = jsonable_encoder(raw.get("added_at") or raw.get("created_at"))
        if adder_id and adder_id not in emails_by_id:
            entry["added_by_email"] = None
            entry["added_by_deleted"] = True
        else:
            entry["added_by_email"] = emails_by_id.get(adder_id) if adder_id else None
        payload.append(entry)
    return payload


# Library page sizes are set by the client (30/50/40 per view); this caps them.
LIBRARY_MAX_PAGE_SIZE = 50
_KNOWN_DURATION = {"duration_seconds": {"$gt": 0}}
_UNKNOWN_DURATION = {"duration_seconds": {"$not": {"$gt": 0}}}  # 0, null or missing


def _library_filter(search: Optional[str], category: Optional[str]) -> dict:
    """The same matching as GET /api/content: a case-insensitive substring of the title
    or of any category, and an exact category."""
    flt = {}
    query = (search or "").strip()
    if query:
        pattern = {"$regex": re.escape(query), "$options": "i"}
        flt["$or"] = [{"title": pattern}, {"categories": pattern}]
    if category and category != "הכל":
        flt["categories"] = category
    return flt


async def _library_page_docs(db, flt: dict, sort: str, skip: int, limit: int) -> list:
    """One page of video documents. Equal values are ordered by id, so pages are stable.
    By length, videos with an unknown duration come last in both directions (newest first
    among themselves): the page is taken from the known ones, then from the unknown ones."""
    if sort in ("newest", "oldest"):
        order = [("created_at", -1), ("id", 1)] if sort == "newest" else [("created_at", 1), ("id", -1)]
        return await db.videos.find(flt).sort(order).skip(skip).limit(limit).to_list(length=limit)

    direction = 1 if sort == "shortest" else -1
    known = {**flt, **_KNOWN_DURATION}
    known_total = await db.videos.count_documents(known)
    docs = []
    if skip < known_total:
        docs = await db.videos.find(known).sort(
            [("duration_seconds", direction), ("created_at", -1), ("id", 1)]
        ).skip(skip).limit(limit).to_list(length=limit)
    rest = limit - len(docs)
    if rest > 0:
        docs += await db.videos.find({**flt, **_UNKNOWN_DURATION}).sort(
            [("created_at", -1), ("id", 1)]
        ).skip(max(0, skip - known_total)).limit(rest).to_list(length=rest)
    return docs


@router.get("/library", response_model=LibraryPageResponse)
async def library_page(
    page: int = Query(1, ge=1),
    page_size: int = Query(30, ge=1, le=LIBRARY_MAX_PAGE_SIZE),
    sort: Literal["newest", "oldest", "shortest", "longest"] = Query("newest"),
    search: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    current_user: Optional[dict] = Depends(get_optional_current_user),
):
    """One page of the main library: filtered, sorted and counted in the database, so
    every video is reachable however many there are. Open to guests, like scope=all.
    A page past the end has no items and the real total."""
    db = get_db()
    if db is None:
        raise HTTPException(status_code=503, detail={"message": "שירות מסד הנתונים אינו זמין"})
    user_id = current_user["id"] if current_user else None
    await recover_stuck_videos(db)

    flt = _library_filter(search, category)
    total = await db.videos.count_documents(flt)
    docs = await _library_page_docs(db, flt, sort, (page - 1) * page_size, page_size)

    # The viewer's own content ids, for the videos on this page only.
    video_to_content_id = {}
    if user_id and docs:
        async for c in db.content.find({"user_id": user_id, "video_id": {"$in": [v["id"] for v in docs]}}):
            video_to_content_id[c["video_id"]] = c["id"]

    items = [
        ContentItemResponse(
            id=video_to_content_id.get(v["id"], f"lib-{v['id']}"),
            user_id=user_id,
            video_id=v["id"],
            video=video_model_for(v, user_id),
            created_at=v.get("created_at", datetime.now(timezone.utc)),
        )
        for v in docs
    ]
    if current_user and is_admin(current_user):
        entries = await _admin_library_entries(db, items, {v["id"]: v for v in docs})
        return JSONResponse(content={"items": entries, "total": total, "page": page, "page_size": page_size})
    return LibraryPageResponse(items=items, total=total, page=page, page_size=page_size)


@router.get("/{content_id}", response_model=ContentItemResponse)
async def get_content_item(
    content_id: str,
    current_user: Optional[dict] = Depends(get_optional_current_user)
):
    db = get_db()
    user_id = current_user["id"] if current_user else None
    await recover_stuck_videos(db)

    # Check if it's a library synthetic id (lib-<video_id>) or real content_id
    if content_id.startswith("lib-"):
        video_id = content_id.replace("lib-", "")
        video_model = await load_video_or_placeholder(db, video_id, user_id)
        if not video_model:
            raise HTTPException(status_code=404, detail={"message": "לא נמצא"})
        return ContentItemResponse(
            id=content_id,
            user_id=user_id,
            video_id=video_model.id,
            video=video_model,
            created_at=video_model.created_at
        )

    if current_user is None:
        raise HTTPException(status_code=404, detail={"message": "לא נמצא"})

    content = await db.content.find_one({"id": content_id})
    if not content or content["user_id"] != user_id:
        # Strict user isolation: 404 with generic "לא נמצא"
        raise HTTPException(status_code=404, detail={"message": "לא נמצא"})

    video_model = await load_video_or_placeholder(db, content["video_id"], user_id)
    if not video_model:
        raise HTTPException(status_code=404, detail={"message": "לא נמצא"})

    return ContentItemResponse(
        id=content["id"],
        user_id=user_id,
        video_id=video_model.id,
        video=video_model,
        created_at=content["created_at"]
    )

@router.delete("/{content_id}", status_code=status.HTTP_200_OK)
async def delete_content_item(
    content_id: str,
    current_user: dict = Depends(get_current_user)
):
    db = get_db()
    user_id = current_user["id"]

    content = await db.content.find_one({"id": content_id})
    if not content or content["user_id"] != user_id:
        raise HTTPException(status_code=404, detail={"message": "לא נמצא"})

    await db.content.delete_one({"id": content_id})
    return {"message": "הסרטון הוסר מהרשימה שלך בהצלחה"}
