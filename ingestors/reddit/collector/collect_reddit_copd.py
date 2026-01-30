"""
collect_reddit_copd.py

Purpose:
- Collect COPD-related Reddit submissions + top-level comments via Reddit's API (PRAW)
- De-identify obvious PII (emails/phones/URLs) in stored text
- Store raw + cleaned text into a local SQLite DB under /data

Run (from copd-workspace/ingestors/reddit/collector):
  1) python -m venv .venv
  2) source .venv/bin/activate
  3) pip install -r requirements.txt
  4) cp .env.example .env  # fill in creds
  5) PYTHONPATH=../../.. python collect_reddit_copd.py
"""

import os
import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

import praw

# Optional: load .env locally (recommended for dev)
# If you don't want python-dotenv, remove these 2 lines and just export env vars.
try:
    from dotenv import load_dotenv  # type: ignore
    load_dotenv()
except Exception:
    pass

# --- load targets (subreddits + queries) from config ---
# File: copd-workspace/ingestors/reddit/config/reddit_targets.py
from ingestors.reddit.config.reddit_targets import SUBREDDITS, QUERIES  # noqa: E402

# --- paths ---
# This script is at: copd-workspace/ingestors/reddit/collector/collect_reddit_copd.py
# parents[3] => copd-workspace/
BASE_DIR = Path(__file__).resolve().parents[3]
DB_PATH = BASE_DIR / "data" / "copd_reddit.sqlite3"


def now_utc_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def init_db(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS posts (
            source TEXT NOT NULL,
            subreddit TEXT NOT NULL,
            thing_type TEXT NOT NULL,
            thing_id TEXT NOT NULL,
            created_utc INTEGER NOT NULL,
            permalink TEXT NOT NULL,
            title TEXT,
            text_raw TEXT,
            text_clean TEXT,
            collected_at TEXT NOT NULL,
            PRIMARY KEY (source, thing_type, thing_id)
        );
        """
    )
    conn.commit()


EMAIL_RE = re.compile(r"\b[\w\.-]+@[\w\.-]+\.\w+\b", re.I)
PHONE_RE = re.compile(r"\b(\+?\d[\d\-\s\(\)]{7,}\d)\b")
URL_RE = re.compile(r"https?://\S+")


def deidentify(text: str) -> str:
    """Conservative scrub: remove emails/phones/URLs; keep clinical content."""
    if not text:
        return ""
    t = EMAIL_RE.sub("[REDACTED_EMAIL]", text)
    t = PHONE_RE.sub("[REDACTED_PHONE]", t)
    t = URL_RE.sub("[REDACTED_URL]", t)
    return t


def upsert_post(
    conn: sqlite3.Connection,
    *,
    subreddit: str,
    thing_type: str,
    thing_id: str,
    created_utc: float,
    permalink: str,
    title: str | None,
    text_raw: str,
) -> None:
    text_clean = deidentify(text_raw or "")
    conn.execute(
        """
        INSERT OR REPLACE INTO posts
        (source, subreddit, thing_type, thing_id, created_utc, permalink, title, text_raw, text_clean, collected_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "reddit",
            subreddit,
            thing_type,
            thing_id,
            int(created_utc),
            permalink,
            title,
            text_raw,
            text_clean,
            now_utc_iso(),
        ),
    )
    conn.commit()


def main() -> None:
    # Credentials via env vars (don’t hardcode secrets)
    client_id = os.environ["REDDIT_CLIENT_ID"]
    client_secret = os.environ["REDDIT_CLIENT_SECRET"]
    user_agent = os.environ.get("REDDIT_USER_AGENT", "copd-research-collector/0.1 by u/yourusername")

    reddit = praw.Reddit(
        client_id=client_id,
        client_secret=client_secret,
        user_agent=user_agent,
    )

    # Ensure /data exists
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)

    conn = sqlite3.connect(str(DB_PATH))
    init_db(conn)

    for sub in SUBREDDITS:
        subreddit = reddit.subreddit(sub)

        for q in QUERIES:
            # time_filter can be: all, year, month, week, day
            for submission in subreddit.search(q, sort="new", time_filter="year", limit=200):
                text = (submission.selftext or "").strip()

                upsert_post(
                    conn,
                    subreddit=submission.subreddit.display_name,
                    thing_type="submission",
                    thing_id=submission.id,
                    created_utc=submission.created_utc,
                    permalink=f"https://www.reddit.com{submission.permalink}",
                    title=submission.title,
                    text_raw=text,
                )

                # Collect a slice of top-level comments (optional)
                submission.comments.replace_more(limit=0)
                for c in submission.comments[:50]:
                    upsert_post(
                        conn,
                        subreddit=submission.subreddit.display_name,
                        thing_type="comment",
                        thing_id=c.id,
                        created_utc=c.created_utc,
                        permalink=f"https://www.reddit.com{c.permalink}",
                        title=None,
                        text_raw=(c.body or "").strip(),
                    )

    conn.close()
    print("Done. DB:", DB_PATH)


if __name__ == "__main__":
    main()
