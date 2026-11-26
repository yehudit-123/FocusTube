"""Database connection and index configuration for MongoDB."""

import logging
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from server.app.config import settings

logger = logging.getLogger(__name__)

client: AsyncIOMotorClient = None
db: AsyncIOMotorDatabase = None


async def connect_db():
    global client, db
    try:
        client = AsyncIOMotorClient(settings.MONGO_URL, serverSelectionTimeoutMS=5000)
        # Database name comes from the path of MONGO_URL (works for mongodb:// and
        # mongodb+srv://, with or without ?options); falls back to FocusTube.
        db = client.get_default_database(default="FocusTube")
        db_name = db.name
        logger.info(f"Connecting to MongoDB database: {db_name}")
        
        # Create indexes
        # 1. Users collection: unique email (lowercased)
        await db.users.create_index("email", unique=True)
        # 2. Videos collection: unique youtube_id
        await db.videos.create_index("youtube_id", unique=True)
        #    and the library's newest/oldest order (oldest is this order exactly reversed)
        await db.videos.create_index([("created_at", -1), ("id", 1)])
        # 3. Content collection: user_id + video_id
        await db.content.create_index([("user_id", 1), ("video_id", 1)])
        # 4. Sessions collection: user_id, content_id
        await db.sessions.create_index("user_id")
        await db.sessions.create_index("content_id")
        # 5. Classes collection: join_code, owner_id
        await db.classes.create_index("join_code", unique=True, sparse=True)
        await db.classes.create_index("owner_id")
        # 6. Email verifications: TTL on expires_at (auto-delete expired docs), unique user_id
        await db.email_verifications.create_index("user_id", unique=True)
        await db.email_verifications.create_index("expires_at", expireAfterSeconds=0)
        # 7. Login attempts (_id = email): TTL on expires_at removes old counters
        await db.login_attempts.create_index("expires_at", expireAfterSeconds=0)
        # 8. Password reset tokens (_id = user_id, one active token per user): unique token_hash, TTL
        await db.password_reset_tokens.create_index("token_hash", unique=True)
        await db.password_reset_tokens.create_index("expires_at", expireAfterSeconds=0)
        # 9. Password reset requests (_id = SHA-256 of the email): 1-hour rate limit, TTL
        await db.password_reset_requests.create_index("expires_at", expireAfterSeconds=0)
        # 10. Class quiz emails (_id = user_id): 1-minute rate limit, TTL
        await db.quiz_email_limits.create_index("expires_at", expireAfterSeconds=0)

        logger.info("MongoDB indexes verified successfully.")
    except Exception as e:
        logger.warning(f"Could not connect to MongoDB on startup ({e}). App will retry when requests arrive.")


async def close_db():
    global client
    if client:
        client.close()
        logger.info("MongoDB connection closed.")


def get_db() -> AsyncIOMotorDatabase:
    return db
