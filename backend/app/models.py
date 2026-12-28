from datetime import UTC, date, datetime

from sqlalchemy import JSON, Boolean, Date, DateTime, ForeignKey, Index, Integer, LargeBinary, String, Text, UniqueConstraint, false, true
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
    # XP that arrived with "Import a data file" (scores from another install can't be checked): it counts toward
    # the level but can't be spent on courses (app/pricing.py xp_balance)
    xp_imported: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # the admin account: set only from the server's command line (python -m app.create_admin), never through the API
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    # wrong passwords in a row; at LOGIN_LOCKOUT_AFTER the account is locked until locked_until (kept in the database,
    # so a restart doesn't reset it)
    failed_logins: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # sign-up consent (DPDP Act): when the person confirmed they're 18 or older and accepted the Terms and Privacy
    # Policy, and which version of those policies it was (routers/legal.py POLICIES_UPDATED). Empty for older accounts.
    consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    consent_version: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # two-step sign-in (app/totp.py): the authenticator app's secret; on once totp_enabled_at is set. totp_last_step
    # is the last code's time step, so a code can't be used twice
    totp_secret: Mapped[str | None] = mapped_column(String(64), nullable=True)
    totp_enabled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    totp_last_step: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # one-time recovery codes for two-step sign-in (sha256 of each unused code); a used code is removed
    totp_recovery: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # browsers / apps this account has signed in from (hashes of the User-Agent): a sign-in from a new one gets an email
    known_devices: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # when they studied in courses they later started over (app/course_reset.py): UTC half hours, so streaks survive
    kept_activity: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # the first-visit tour (Layout → Tour): when it was finished or skipped; None = show it
    tour_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # the weekly progress email (app/weekly_email.py): on unless the learner turns it off; when the last one went
    weekly_email: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())
    weekly_email_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    referral_code: Mapped[str | None] = mapped_column(String(16), unique=True, index=True, nullable=True)   # made on first use
    referred_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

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
    # from "Import a data file": opens the next lessons, but doesn't count for a certificate (the file isn't signed)
    imported: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())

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
    # from "Import a data file": opens the next lessons, but doesn't count for a certificate (the file isn't signed)
    imported: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())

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


class ProjectHint(Base):
    """A hint a learner bought with XP for one failing project check (app/project_hints.py). Level 1 is a nudge, 2 the
    idea to use, 3 where in their code to look; the text is kept, so seeing it again is free."""

    __tablename__ = "project_hints"
    __table_args__ = (UniqueConstraint("user_id", "topic_slug", "module_slug", "criterion_id", "level", name="uq_project_hint"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    topic_slug: Mapped[str] = mapped_column(String(100))
    module_slug: Mapped[str] = mapped_column(String(100))
    criterion_id: Mapped[str] = mapped_column(String(100))
    level: Mapped[int] = mapped_column(Integer)
    xp_spent: Mapped[int] = mapped_column(Integer, default=0)
    source: Mapped[str] = mapped_column(String(10))               # ai · guide (written from the check, no API call)
    text: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


# ---------------------------------------------------------------- pricing (app/pricing.py)
class CourseUnlock(Base):
    """Paid-for access to a whole course. Module 1 of every course is a free preview; the rest opens once the
    course is unlocked — by paying, with XP, with a 100% coupon, by an admin, or (for learners who were enrolled
    before prices existed) automatically. Leaving a course keeps its unlock."""

    __tablename__ = "course_unlocks"
    __table_args__ = (UniqueConstraint("user_id", "topic_slug", name="uq_course_unlock"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    topic_slug: Mapped[str] = mapped_column(String(100))
    method: Mapped[str] = mapped_column(String(20))              # paid · xp · coupon · admin · legacy
    amount_paise: Mapped[int] = mapped_column(Integer, default=0)
    xp_spent: Mapped[int] = mapped_column(Integer, default=0)
    order_id: Mapped[int | None] = mapped_column(ForeignKey("payment_orders.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class PaymentOrder(Base):
    """One Razorpay order. Kept when the account is deleted (user_id → NULL): sales records must be kept."""

    __tablename__ = "payment_orders"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    email: Mapped[str] = mapped_column(String(255))               # the buyer's email when they paid (receipts)
    topic_slug: Mapped[str] = mapped_column(String(100))
    list_price_paise: Mapped[int] = mapped_column(Integer)
    discount_paise: Mapped[int] = mapped_column(Integer, default=0)
    amount_paise: Mapped[int] = mapped_column(Integer)
    coupon_id: Mapped[int | None] = mapped_column(ForeignKey("coupons.id", ondelete="SET NULL"), nullable=True)
    razorpay_order_id: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    razorpay_payment_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="created")       # created · paid
    kind: Mapped[str] = mapped_column(String(16), default="course", server_default="course")   # course · pass
    referral: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())       # friend's discount
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Coupon(Base):
    """A discount code made by an admin: a percentage or a flat amount off one course (topic_slug) or every course
    (NULL). Optional expiry and total uses; each learner can use a code once. Discounts apply to rupee prices."""

    __tablename__ = "coupons"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(20), unique=True, index=True)       # upper case
    percent_off: Mapped[int | None] = mapped_column(Integer, nullable=True)       # 1–100
    amount_off_paise: Mapped[int | None] = mapped_column(Integer, nullable=True)
    topic_slug: Mapped[str | None] = mapped_column(String(100), nullable=True)
    max_uses: Mapped[int | None] = mapped_column(Integer, nullable=True)
    valid_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    featured: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())   # shown on course cards
    note: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class CouponRedemption(Base):
    __tablename__ = "coupon_redemptions"
    __table_args__ = (UniqueConstraint("coupon_id", "user_id", name="uq_coupon_user"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    coupon_id: Mapped[int] = mapped_column(ForeignKey("coupons.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    topic_slug: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class CoursePrice(Base):
    """An admin's price for a course, replacing the default in app/pricing.py. 0 rupees = free for everyone;
    xp_cost 0 = it can't be unlocked with XP."""

    __tablename__ = "course_prices"

    topic_slug: Mapped[str] = mapped_column(String(100), primary_key=True)
    price_paise: Mapped[int] = mapped_column(Integer)
    xp_cost: Mapped[int] = mapped_column(Integer)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AdminAction(Base):
    """Audit log of what admins change (prices, coupons, course access, courses). Only admins can read it."""

    __tablename__ = "admin_actions"

    id: Mapped[int] = mapped_column(primary_key=True)
    admin_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    admin_email: Mapped[str] = mapped_column(String(255))          # kept if the account is deleted later
    action: Mapped[str] = mapped_column(String(60))                # e.g. "coupon.create", "course.publish"
    target: Mapped[str] = mapped_column(String(200), default="")
    detail: Mapped[str] = mapped_column(String(500), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class CustomCourse(Base):
    """A course an admin built in the app's course builder. `data` has the same shape as the YAML course files
    (topic fields + modules with sections, quizzes and a module test); published ones are served next to them."""

    __tablename__ = "custom_courses"

    slug: Mapped[str] = mapped_column(String(60), primary_key=True)
    title: Mapped[str] = mapped_column(String(120))
    data: Mapped[dict] = mapped_column(JSON)
    published: Mapped[bool] = mapped_column(Boolean, default=False)
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class CourseImage(Base):
    """A picture an admin uploaded for a lesson in the course builder; served publicly at /api/media/<id>."""

    __tablename__ = "course_images"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)          # random hex — the URL
    content_type: Mapped[str] = mapped_column(String(40))                 # from the file's own bytes, not the upload
    data: Mapped[bytes] = mapped_column(LargeBinary)
    size: Mapped[int] = mapped_column(Integer)
    name: Mapped[str] = mapped_column(String(200), default="")
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class LoginSession(Base):
    """One signed-in browser or API client (a login token). Log out deletes the row and the token stops working;
    Account settings lists them ("signed-in devices"). Rows go once the token would have expired."""

    __tablename__ = "login_sessions"

    id: Mapped[int] = mapped_column(primary_key=True)
    jti: Mapped[str] = mapped_column(String(32), unique=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    user_agent: Mapped[str] = mapped_column(String(300), default="", server_default="")
    ip: Mapped[str] = mapped_column(String(64), default="", server_default="")
    two_factor: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())


class RateLimitHit(Base):
    """One attempt counted by a long-window rate limit (app/ratelimit.py): kept here so restarts don't reset them."""

    __tablename__ = "rate_limit_hits"

    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(200), index=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class Passkey(Base):
    """A passkey (WebAuthn credential): signs in with the device's fingerprint, face or PIN instead of a password.
    Only the public key is stored; the private key never leaves the learner's device or password manager."""

    __tablename__ = "passkeys"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    credential_id: Mapped[str] = mapped_column(String(512), unique=True)      # base64url
    public_key: Mapped[bytes] = mapped_column(LargeBinary)
    sign_count: Mapped[int] = mapped_column(Integer, default=0)
    name: Mapped[str] = mapped_column(String(100))
    transports: Mapped[list | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class WebAuthnChallenge(Base):
    """A one-time passkey challenge (registration or sign-in): used once, or forgotten after a few minutes."""

    __tablename__ = "webauthn_challenges"

    id: Mapped[int] = mapped_column(primary_key=True)
    challenge: Mapped[str] = mapped_column(String(128), unique=True)          # base64url
    purpose: Mapped[str] = mapped_column(String(16))                          # "register" | "login"
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class QuizMistake(Base):
    """A quiz question the learner got wrong, brought back in the daily review until it's answered right three
    times at growing intervals (1, 3, then 7 days)."""

    __tablename__ = "quiz_mistakes"
    __table_args__ = (UniqueConstraint("user_id", "topic_slug", "module_slug", "section_slug", "qindex", name="uq_quiz_mistake"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    topic_slug: Mapped[str] = mapped_column(String(100))
    module_slug: Mapped[str] = mapped_column(String(100))
    section_slug: Mapped[str] = mapped_column(String(100))
    qindex: Mapped[int] = mapped_column(Integer)
    box: Mapped[int] = mapped_column(Integer, default=1)
    due: Mapped[date] = mapped_column(Date)
    misses: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Announcement(Base):
    """A banner an admin posts for everyone signed in ("maintenance at 10 pm", "a new course is out"). Shown from
    starts_at until ends_at (or until removed); each learner can dismiss it."""

    __tablename__ = "announcements"

    id: Mapped[int] = mapped_column(primary_key=True)
    message: Mapped[str] = mapped_column(String(300))
    tone: Mapped[str] = mapped_column(String(10), default="info")             # "info" | "warning" | "success"
    link_url: Mapped[str | None] = mapped_column(String(300), nullable=True)   # optional: "/learn/react" or https://…
    link_label: Mapped[str | None] = mapped_column(String(60), nullable=True)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    created_by: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SiteInfo(Base):
    """Small facts about this copy of SkillForge, e.g. its install ID (signed unlock codes, app/signed_codes.py)."""

    __tablename__ = "site_info"

    key: Mapped[str] = mapped_column(String(50), primary_key=True)
    value: Mapped[str] = mapped_column(String(200))


class SignedCode(Base):
    """A signed unlock code this copy made for another copy (a record for the admin; the code itself isn't kept)."""

    __tablename__ = "signed_codes"

    id: Mapped[int] = mapped_column(primary_key=True)
    code_id: Mapped[str] = mapped_column(String(10), unique=True)       # the "P-…" name it gets where it's used
    topic_slug: Mapped[str | None] = mapped_column(String(100), nullable=True)
    bound_kind: Mapped[str] = mapped_column(String(10))                 # "install" | "email"
    bound_to: Mapped[str] = mapped_column(String(255))
    last_day: Mapped[date] = mapped_column(Date)
    note: Mapped[str] = mapped_column(String(200), default="")
    created_by: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cancelled_by: Mapped[str | None] = mapped_column(String(255), nullable=True)


class PlacementTest(Base):
    """A course's placement test (app/placement.py): taken once, it lets the learner skip the modules they already
    know — `placed` modules count as cleared (the next one opens) but not as completed (the certificate still needs
    them done)."""

    __tablename__ = "placement_tests"
    __table_args__ = (UniqueConstraint("user_id", "topic_slug", name="uq_placement_test"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    topic_slug: Mapped[str] = mapped_column(String(100))
    score: Mapped[int] = mapped_column(Integer)
    total: Mapped[int] = mapped_column(Integer)
    placed: Mapped[list] = mapped_column(JSON, default=list)          # module slugs skipped (also ModulePlacement rows)
    details: Mapped[dict] = mapped_column(JSON, default=dict)         # per module: {slug: [right, asked]}
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ModulePlacement(Base):
    """A module the placement test let the learner skip (one row each, so progress loads them with the project
    skips in one query)."""

    __tablename__ = "module_placements"
    __table_args__ = (UniqueConstraint("user_id", "topic_slug", "module_slug", name="uq_module_placement"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    topic_slug: Mapped[str] = mapped_column(String(100))
    module_slug: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class PathCertificate(Base):
    """A learning-path certificate (app/paths.py): every course on the path has its own certificate."""

    __tablename__ = "path_certificates"
    __table_args__ = (UniqueConstraint("user_id", "path_id", name="uq_path_certificate"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    path_id: Mapped[str] = mapped_column(String(40))
    name: Mapped[str] = mapped_column(String(120))                    # the learner's name when it was issued
    details: Mapped[dict] = mapped_column(JSON, default=dict)         # path title, courses with their certificates
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class LessonOverride(Base):
    """An admin's edit of a built-in lesson (Admin → Lessons, app/lesson_edits.py): applied over the course files
    at start-up and on save; deleting the row puts the file's text back."""

    __tablename__ = "lesson_overrides"
    __table_args__ = (UniqueConstraint("topic_slug", "module_slug", "section_slug", name="uq_lesson_override"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    topic_slug: Mapped[str] = mapped_column(String(100))
    module_slug: Mapped[str] = mapped_column(String(100))
    section_slug: Mapped[str] = mapped_column(String(100))
    title: Mapped[str] = mapped_column(String(200))
    summary: Mapped[str] = mapped_column(Text)
    content: Mapped[str] = mapped_column(Text)
    updated_by: Mapped[str] = mapped_column(String(255))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class LessonFeedback(Base):
    """"Was this lesson helpful?" — one answer per learner and lesson, with an optional comment (Admin → Insights)."""

    __tablename__ = "lesson_feedback"
    __table_args__ = (UniqueConstraint("user_id", "topic_slug", "module_slug", "section_slug", name="uq_lesson_feedback"),
                      Index("ix_lesson_feedback_topic", "topic_slug", "module_slug", "section_slug"))

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    topic_slug: Mapped[str] = mapped_column(String(100))
    module_slug: Mapped[str] = mapped_column(String(100))
    section_slug: Mapped[str] = mapped_column(String(100))
    helpful: Mapped[bool] = mapped_column(Boolean)
    comment: Mapped[str] = mapped_column(Text, default="", server_default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class PassPlan(Base):
    """An all-access pass on sale: every course for `days` days, paid once (no automatic renewal)."""

    __tablename__ = "pass_plans"

    slug: Mapped[str] = mapped_column(String(16), primary_key=True)      # month · year
    title: Mapped[str] = mapped_column(String(60))
    days: Mapped[int] = mapped_column(Integer)
    price_paise: Mapped[int] = mapped_column(Integer)
    active: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())


class AccessPass(Base):
    """A period of all-access: every course open from starts_at until ends_at. Buying again extends from the end."""
    __table_args__ = (Index("uq_access_passes_order", "order_id", unique=True),)   # one pass per payment
    __tablename__ = "access_passes"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    plan: Mapped[str] = mapped_column(String(16))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    method: Mapped[str] = mapped_column(String(16))                       # paid · admin
    amount_paise: Mapped[int] = mapped_column(Integer, default=0)
    order_id: Mapped[int | None] = mapped_column(ForeignKey("payment_orders.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ReferralReward(Base):
    """XP a learner got because a friend they invited made a first payment. One per friend."""

    __tablename__ = "referral_rewards"

    id: Mapped[int] = mapped_column(primary_key=True)
    referrer_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    friend_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    order_id: Mapped[int | None] = mapped_column(ForeignKey("payment_orders.id", ondelete="SET NULL"), nullable=True)
    xp: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)



class PublicProfile(Base):
    """A learner's public page, /u/<handle> (app/public_profile.py). Off until they turn it on."""

    __tablename__ = "public_profiles"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    handle: Mapped[str] = mapped_column(String(30), unique=True, index=True)
    public: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    bio: Mapped[str] = mapped_column(String(200), default="", server_default="")
    link: Mapped[str] = mapped_column(String(200), default="", server_default="")
    show_badges: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())
    show_projects: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())
    tz_offset: Mapped[int] = mapped_column(Integer, default=0, server_default="0")   # so streak badges match their Summary
    hidden_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)   # an admin took it down
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
