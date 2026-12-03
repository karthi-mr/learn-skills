from datetime import UTC, date, datetime

from sqlalchemy import JSON, Date, DateTime, ForeignKey, Index, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def utcnow() -> datetime:
    return datetime.now(UTC)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    daily_goal: Mapped[int] = mapped_column(Integer, default=2, server_default="2")      # activities per day
    weekly_goal: Mapped[int] = mapped_column(Integer, default=3, server_default="3")     # lessons mastered per week
    # set when the learner opens the link in their confirmation email (accounts from before this existed count as confirmed)
    email_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    quiz_attempts: Mapped[list["QuizAttempt"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    submissions: Mapped[list["ProjectSubmission"]] = relationship(back_populates="user", cascade="all, delete-orphan")


class QuizAttempt(Base):
    __tablename__ = "quiz_attempts"
    __table_args__ = (Index("ix_quiz_user_section", "user_id", "topic_slug", "module_slug", "section_slug"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    topic_slug: Mapped[str] = mapped_column(String(100))
    module_slug: Mapped[str] = mapped_column(String(100))
    section_slug: Mapped[str] = mapped_column(String(100))
    score: Mapped[int] = mapped_column(Integer)
    total: Mapped[int] = mapped_column(Integer)
    answers: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship(back_populates="quiz_attempts")


class ProjectSubmission(Base):
    __tablename__ = "project_submissions"
    __table_args__ = (Index("ix_sub_user_module", "user_id", "topic_slug", "module_slug"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    topic_slug: Mapped[str] = mapped_column(String(100))
    module_slug: Mapped[str] = mapped_column(String(100))
    filename: Mapped[str] = mapped_column(String(255))
    score: Mapped[int] = mapped_column(Integer)
    results: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship(back_populates="submissions")


class ProblemProgress(Base):
    """A practice problem (e.g. a LeetCode slug) the learner ticked as solved."""

    __tablename__ = "problem_progress"
    __table_args__ = (UniqueConstraint("user_id", "slug", name="uq_problem_user_slug"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    slug: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class TopicPin(Base):
    """A topic the learner pinned to the top of their dashboard."""

    __tablename__ = "topic_pins"
    __table_args__ = (UniqueConstraint("user_id", "topic_slug", name="uq_topic_pin_user_slug"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    topic_slug: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ProjectSkip(Base):
    """A module project the learner chose to do later: the next module unlocks without it."""

    __tablename__ = "project_skips"
    __table_args__ = (UniqueConstraint("user_id", "topic_slug", "module_slug", name="uq_project_skip"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    topic_slug: Mapped[str] = mapped_column(String(100))
    module_slug: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class LessonNote(Base):
    """A learner's bookmark and/or personal note on one lesson section."""

    __tablename__ = "lesson_notes"
    __table_args__ = (UniqueConstraint("user_id", "topic_slug", "module_slug", "section_slug", name="uq_lesson_note"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    topic_slug: Mapped[str] = mapped_column(String(100))
    module_slug: Mapped[str] = mapped_column(String(100))
    section_slug: Mapped[str] = mapped_column(String(100))
    bookmarked: Mapped[bool] = mapped_column(default=False)
    note: Mapped[str] = mapped_column(String(10000), default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class Certificate(Base):
    """A topic completion certificate: every module completed and the final exam passed.
    `code` is the unguessable id in its public, shareable URL."""

    __tablename__ = "certificates"
    __table_args__ = (UniqueConstraint("user_id", "topic_slug", name="uq_certificate_user_topic"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    topic_slug: Mapped[str] = mapped_column(String(100))
    name: Mapped[str] = mapped_column(String(120))              # the learner's name when it was issued
    exam_score: Mapped[int] = mapped_column(Integer)
    exam_total: Mapped[int] = mapped_column(Integer)
    details: Mapped[dict] = mapped_column(JSON, default=dict)    # modules, project/test scores, hours
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class TopicViewMode(Base):
    """A topic the learner switched to view-only mode: every lesson is readable, but quizzes, module tests,
    projects and the final exam are blocked until they switch it off."""

    __tablename__ = "topic_view_modes"
    __table_args__ = (UniqueConstraint("user_id", "topic_slug", name="uq_topic_view_mode"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    topic_slug: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Enrollment(Base):
    """A course (topic) the learner registered for. Lessons, quizzes, module tests, projects and the final exam of a
    topic open only after enrolling; the topic page, outline and sample certificate stay visible to everyone."""

    __tablename__ = "enrollments"
    __table_args__ = (UniqueConstraint("user_id", "topic_slug", name="uq_enrollment"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    topic_slug: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class PlaygroundSnippet(Base):
    """A program saved from a Playground code tab (Python, JavaScript, TypeScript or Bash): every file, plus the input."""

    __tablename__ = "playground_snippets"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    lang: Mapped[str] = mapped_column(String(20))
    title: Mapped[str] = mapped_column(String(120), default="")
    files: Mapped[list] = mapped_column(JSON)          # [{"name": "main.py", "content": "..."}], the main file first
    stdin: Mapped[str] = mapped_column(String(10_000), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class FlashcardReview(Base):
    """Spaced-repetition state of one lesson flashcard for one learner (Leitner boxes: a right answer moves the card
    up a box and spaces it further out; a miss sends it back to box 1, due tomorrow)."""

    __tablename__ = "flashcard_reviews"
    __table_args__ = (UniqueConstraint("user_id", "card_id", name="uq_flashcard_review"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    card_id: Mapped[str] = mapped_column(String(32))              # stable hash of topic/module/section/front
    topic_slug: Mapped[str] = mapped_column(String(100))
    box: Mapped[int] = mapped_column(Integer, default=1)
    due: Mapped[date] = mapped_column(Date)                        # learner's local date
    first_seen: Mapped[date] = mapped_column(Date)
    reviews: Mapped[int] = mapped_column(Integer, default=0)
    lapses: Mapped[int] = mapped_column(Integer, default=0)
    last_reviewed: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class FocusSession(Base):
    """One completed Pomodoro focus block (breaks aren't stored). Optionally tied to the lesson being studied."""

    __tablename__ = "focus_sessions"
    __table_args__ = (Index("ix_focus_user_started", "user_id", "started_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    minutes: Mapped[int] = mapped_column(Integer)
    topic_slug: Mapped[str | None] = mapped_column(String(100), nullable=True)
    module_slug: Mapped[str | None] = mapped_column(String(100), nullable=True)
    section_slug: Mapped[str | None] = mapped_column(String(100), nullable=True)
    label: Mapped[str] = mapped_column(String(120), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class StudyPlan(Base):
    """A learner's goal to finish a topic by a date, studying on chosen weekdays. The schedule itself is derived
    on every request from current progress; only the goal and the baseline (work left when it was set) are stored."""

    __tablename__ = "study_plans"
    __table_args__ = (UniqueConstraint("user_id", "topic_slug", name="uq_plan_user_topic"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    topic_slug: Mapped[str] = mapped_column(String(100))
    start_date: Mapped[date] = mapped_column(Date)
    target_date: Mapped[date] = mapped_column(Date)
    study_days: Mapped[str] = mapped_column(String(7), default="0123456")      # weekday numbers, Monday = 0
    initial_items: Mapped[int] = mapped_column(Integer, default=0)
    initial_minutes: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SharedPlayground(Base):
    """A copy of a Playground tab (code, sheet, notebook, git repository…) behind an unguessable link. Anyone signed in
    with the link can open their own copy of it; only the owner can delete it."""

    __tablename__ = "shared_playgrounds"

    id: Mapped[str] = mapped_column(String(16), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(20))
    title: Mapped[str] = mapped_column(String(120), default="")
    payload: Mapped[dict] = mapped_column(JSON)
    views: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class PlaygroundNotebook(Base):
    """A notebook saved in the Playground's Python notebook tab — its cells (code and Markdown), not the outputs."""

    __tablename__ = "playground_notebooks"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(120), default="")
    cells: Mapped[list] = mapped_column(JSON)
    # the files of its working folder: {"files": [{path, content, encoding}], "dirs": [...]} (None: none yet)
    files: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
