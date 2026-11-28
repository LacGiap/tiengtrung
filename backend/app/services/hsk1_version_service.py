"""Read-only, deterministic comparison for staged HSK1 textbook versions.

Never mutates lesson records or student activity. Every digest covers the
visible teaching content, including legacy quiz/listening exercises.
"""
from __future__ import annotations
import hashlib
import json
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.models.course import Course
from app.models.lesson import Lesson
from app.models.vocabulary import Vocabulary
from app.models.grammar_point import GrammarPoint
from app.models.lesson_proper_noun import LessonProperNoun
from app.models.lesson_content import LessonSection, VocabularyExample, GrammarExample
from app.models.exercise import Exercise
from app.models.listening import ListeningExercise
from app.models.lesson_publication_audit import LessonPublicationAudit

COURSE_CODE = 'HSK1_ED_2026'


def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), default=str).encode('utf-8')).hexdigest()


def lesson_by_number(db, number, *, lock=False):
    course=db.scalar(select(Course).where(Course.code == COURSE_CODE))
    if not course: raise ValueError('Khong tim thay khoa HSK1_ED_2026.')
    query=select(Lesson).where(Lesson.course_id == course.id, Lesson.lesson_number == number)
    if lock: query=query.with_for_update()
    lesson=db.scalar(query)
    if not lesson: raise ValueError(f'Khong tim thay Bai {number} trong HSK1.')
    return lesson


def live_snapshot(db, lesson):
    """Stable export, by content and IDs; useful for review and stale checks."""
    def fields(obj, names): return {k: getattr(obj,k) for k in names}
    words=db.scalars(select(Vocabulary).where(Vocabulary.lesson_id==lesson.id).order_by(Vocabulary.order_index, Vocabulary.id)).all()
    names=db.scalars(select(LessonProperNoun).where(LessonProperNoun.lesson_id==lesson.id).order_by(LessonProperNoun.order_index, LessonProperNoun.id)).all()
    grammar=db.scalars(select(GrammarPoint).where(GrammarPoint.lesson_id==lesson.id).order_by(GrammarPoint.order_index, GrammarPoint.id)).all()
    sections=db.scalars(select(LessonSection).options(selectinload(LessonSection.lines)).where(LessonSection.lesson_id==lesson.id).order_by(LessonSection.order_index, LessonSection.id)).all()
    exs=db.scalars(select(Exercise).where(Exercise.lesson_id==lesson.id).order_by(Exercise.order_index, Exercise.id)).all()
    listening=db.scalars(select(ListeningExercise).where(ListeningExercise.lesson_id==lesson.id).order_by(ListeningExercise.id)).all()
    audit=db.scalar(select(LessonPublicationAudit).where(LessonPublicationAudit.lesson_id==lesson.id))
    vocab_ids=[w.id for w in words]; gram_ids=[g.id for g in grammar]
    vex=db.scalars(select(VocabularyExample).where(VocabularyExample.vocabulary_id.in_(vocab_ids)).order_by(VocabularyExample.vocabulary_id,VocabularyExample.order_index)).all() if vocab_ids else []
    gex=db.scalars(select(GrammarExample).where(GrammarExample.grammar_point_id.in_(gram_ids)).order_by(GrammarExample.grammar_point_id,GrammarExample.order_index)).all() if gram_ids else []
    return {
      'lesson':fields(lesson,['id','course_id','lesson_number','title','objective','is_published']),
      'vocabularies':[fields(w,['id','order_index','hanzi','pinyin','meaning_vi','word_type','example_hanzi','example_pinyin','example_meaning_vi']) for w in words],
      'proper_nouns':[fields(n,['id','order_index','hanzi','pinyin','meaning_vi','source_pdf_page']) for n in names],
      'sections':[dict(fields(s,['id','section_key','section_type','title','order_index','source_type','source_pdf_page']),lines=[fields(x,['id','order_index','speaker','hanzi','pinyin','meaning_vi','source_pdf_page']) for x in s.lines]) for s in sections],
      'grammar_points':[fields(g,['id','order_index','title','structure','explanation_vi','example_hanzi','example_pinyin','example_meaning_vi']) for g in grammar],
      'vocabulary_examples':[fields(x,['id','vocabulary_id','order_index','hanzi','pinyin','meaning_vi','source_type','source_pdf_page']) for x in vex],
      'grammar_examples':[fields(x,['id','grammar_point_id','order_index','hanzi','pinyin','meaning_vi','source_type','source_pdf_page']) for x in gex],
      'exercises':[fields(e,['id','order_index','exercise_type','question','options','correct_answer','explanation_vi']) for e in exs],
      'listening_exercises':[fields(x,['id','order_index','audio_text','audio_pinyin','audio_meaning','question','options','correct_answer','explanation_vi']) for x in listening],
      'publication_audit':(fields(audit,['id','published_by_id','content_sha256','checklist','content_counts']) if audit else None),
    }


def counts(content):
    return {'vocabulary':len(content.get('vocabularies',[])), 'proper_nouns':len(content.get('proper_nouns',[])),
            'dialogues':len(content.get('sections',[])), 'dialogue_lines':sum(len(s['lines']) for s in content.get('sections',[])),
            'grammar_points':len(content.get('grammar_points',[])), 'exercises':len(content.get('exercises',[])),
            'listening':len(content.get('listening_exercises',[]))}


def diff(before, proposed):
    """Show full old/new items, not a lossy summary; no invented textbook exercises."""
    return {
      'title': {'old':before['lesson']['title'], 'new':proposed['title']+' — '+proposed['title_vi']},
      'objective':{'old':before['lesson']['objective'], 'new':proposed['objective']},
      'vocabularies':{'old':before['vocabularies'], 'new':proposed['vocabularies']},
      'proper_nouns':{'old':before['proper_nouns'], 'new':proposed['proper_nouns']},
      'sections':{'old':before['sections'], 'new':proposed['sections']},
      'grammar_points':{'old':before['grammar_points'], 'new':proposed['grammar_points']},
      'exercises':{'old':before['exercises'], 'new':proposed.get('source_exercises',[]),'note':'Bai tap PDF CHUA co dap an goc da xac minh; KHONG tu thay de cham.'},
      'listening':{'old':before['listening_exercises'], 'new':[],'note':'Khong co file am thanh trong PDF.'},
      'supplements':proposed.get('source_only_supplements',[]),
    }


def review_token(version, live_sha):
    return digest({'id':version.id,'lesson_id':version.lesson_id,'source':version.source_pdf_sha256,
                   'content':version.payload_sha256,'base':version.base_snapshot_sha256,
                   'status':version.status,'live':live_sha})
