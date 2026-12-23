"""Start a course over: clear one learner's progress in one course.

Cleared: quiz, module test and exam attempts, project submissions, deferred projects, the placement test, practice
problems ticked as solved, flashcard boxes, quiz mistakes waiting in the daily review, the study plan and view mode. XP
comes from those results, so the course's XP goes too and is earned again.

Kept: the enrollment, whatever unlocked the course, certificates already earned, notes and bookmarks, focus time, and
hints bought with XP (deleting one would hand its XP back). The days studied are kept in users.kept_activity, so
starting over doesn't break a streak."""

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .content.loader import Topic, registry
from .models import (
    FlashcardReview,
    ModulePlacement,
    PlacementTest,
    ProblemProgress,
    ProjectSkip,
    ProjectSubmission,
    QuizAttempt,
    QuizMistake,
    StudyPlan,
    TopicViewMode,
    User,
)
from .progress import load_activity, topic_progress

CLEARED = (QuizAttempt, ProjectSubmission, ProjectSkip, PlacementTest, ModulePlacement, QuizMistake, FlashcardReview,
           StudyPlan, TopicViewMode)


def _problems(topic: Topic) -> set[str]:
    return {p["slug"] for m in topic.modules for s in m.sections for p in s.problems}


def _half_hour(at: datetime) -> str:
    """The UTC half hour: enough to know the learner's local day in any time zone, without a row per attempt."""
    at = (at if at.tzinfo else at.replace(tzinfo=UTC)).astimezone(UTC)
    return at.replace(minute=at.minute // 30 * 30, second=0, microsecond=0).isoformat()


def kept_activity(user: User) -> list[datetime]:
    return [datetime.fromisoformat(at) for at in user.kept_activity or []]


def reset_course(db: Session, user: User, topic: Topic) -> dict[str, Any]:
    """Clear the learner's progress in `topic`, all or nothing. Returns how many rows went, per table."""
    db.scalar(select(User.id).where(User.id == user.id).with_for_update())      # two resets at once: one after the other
    db.refresh(user)
    # a problem that another course also lists stays solved there
    problems = _problems(topic) - {p for t in registry.topics.values() if t.slug != topic.slug for p in _problems(t)}
    mine = (ProblemProgress.user_id == user.id, ProblemProgress.slug.in_(problems))
    times = [at for model in (QuizAttempt, ProjectSubmission)
             for at in db.scalars(select(model.created_at).where(model.user_id == user.id, model.topic_slug == topic.slug))]
    times += db.scalars(select(ProblemProgress.created_at).where(*mine)).all()
    user.kept_activity = sorted({*(user.kept_activity or []), *map(_half_hour, times)}) or None

    if user.xp_imported:         # imported XP can't be spent; what this course held of it goes with the results
        everything, own = (topic_progress(db, user, topic, load_activity(db, user, earned_here=here))["xp"] for here in (False, True))
        user.xp_imported = max(0, user.xp_imported - (everything - own))

    cleared = {model.__tablename__: db.execute(delete(model).where(model.user_id == user.id, model.topic_slug == topic.slug)).rowcount
               for model in CLEARED}
    cleared[ProblemProgress.__tablename__] = db.execute(delete(ProblemProgress).where(*mine)).rowcount
    db.commit()
    return cleared
