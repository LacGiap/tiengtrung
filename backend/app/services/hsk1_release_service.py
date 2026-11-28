"""V15.7: immutable, opt-in textbook overlay on the student lesson page.

Live tables and historical assessments are never replaced. The V15.5 source
transcription is already Teacher-reviewed by V15.6. No new examples/exercises
are inferred from the book. Source provenance is exposed explicitly.
"""
from __future__ import annotations
from sqlalchemy import select
from app.models.course import Course
from app.models.hsk1_book_release import Hsk1BookRelease
from app.models.hsk1_book_version import Hsk1BookVersion
from app.models.lesson import Lesson
from app.services.hsk1_version_service import COURSE_CODE, digest


def active_version(db, lesson: Lesson):
    """No unpublished or unreviewed content can leak through the overlay."""
    if not lesson or not lesson.is_published:
        return None
    course = db.get(Course, lesson.course_id)
    if not course or not course.is_active or course.code != COURSE_CODE:
        return None
    row = db.get(Hsk1BookRelease, lesson.id)
    if not row or row.version_id is None:
        return None
    version = db.get(Hsk1BookVersion, row.version_id)
    if not version or version.lesson_id != lesson.id or version.status != 'approved' or not version.reviewed_by_id:
        return None
    if digest(version.proposed_content) != version.payload_sha256:
        return None
    from app.routers.teacher_hsk1_versions import _source_ok
    if not _source_ok(version):
        return None
    return version


def student_overlay(lesson, version):
    """Shape-compatible with StudentIntegratedLessonPage's normal data types.

    Synthetic IDs are negative and never stored in vocabulary review or quiz
    tables; the normal DB content remains intact for historical operations.
    """
    data = version.proposed_content
    vid = version.id
    vocab = []
    for index, word in enumerate(data.get('vocabularies', []), 1):
        vocab.append({
            'id': -(vid * 1000 + index), 'lesson_id': lesson.id, 'order_index': index,
            'hanzi': word['hanzi'], 'pinyin': word['pinyin'], 'meaning_vi': word['meaning_vi'],
            'word_type': word.get('word_type') or None,
            'example_hanzi': None, 'example_pinyin': None, 'example_meaning_vi': None,
            'source_pdf_page': word.get('source_pdf_page'),
        })
    # Proper nouns are separate in the printed textbook; present them as clearly
    # identified supplementary vocabulary cards rather than silently dropping them.
    ordinary_vocab_count=len(vocab)
    for index, word in enumerate(data.get('proper_nouns', []), 1):
        vocab.append({
            'id': -(vid * 1000 + ordinary_vocab_count + index),
            'lesson_id': lesson.id, 'order_index': ordinary_vocab_count + index,
            'hanzi': word['hanzi'], 'pinyin': word['pinyin'], 'meaning_vi': word['meaning_vi'],
            'word_type': 'Danh từ riêng (theo sách)',
            'example_hanzi': None, 'example_pinyin': None, 'example_meaning_vi': None,
            'source_pdf_page': word.get('source_pdf_page'),
        })
    unverified_grammar=[g['title'] for g in data.get('grammar_points', [])
                        if g.get('examples_require_pinyin_review')]
    grammar = []
    for index, part in enumerate(data.get('grammar_points', []), 1):
        grammar.append({
            'id': -(vid * 1000 + index), 'lesson_id': lesson.id, 'order_index': index,
            'title': part['title'], 'structure': part.get('structure'),
            'explanation_vi': part['explanation_vi'],
            'example_hanzi': '；'.join(x['hanzi'] for x in part.get('source_examples', []) if x.get('hanzi')) or part.get('example_hanzi'),
            'example_pinyin': part.get('example_pinyin'),
            'example_meaning_vi': part.get('example_meaning_vi'),
            'source_pdf_page': part.get('source_pdf_page'),
        })
    sections = []
    for index, section in enumerate(data.get('sections', []), 1):
        sid = -(vid * 100 + index)
        sections.append({
            'id': sid, 'lesson_id': lesson.id,
            'section_key': section.get('section_key', f'book_dialogue_{index}'),
            'section_type': section.get('section_type', 'dialogue'),
            'title': section.get('title') or f'Bài khóa {index}',
            'order_index': index, 'source_type': 'textbook',
            'source_pdf_page': section.get('source_pdf_page'),
            'lines': [{
                'id': -(vid * 10000 + index * 100 + j), 'section_id': sid,
                'order_index': j, 'speaker': line.get('speaker'),
                'hanzi': line['hanzi'], 'pinyin': line['pinyin'],
                'meaning_vi': line['meaning_vi'],
                'source_pdf_page': line.get('source_pdf_page'),
            } for j, line in enumerate(section.get('lines', []), 1)]
        })
    return {
        'active': True,
        'version_id': vid,
        'lesson_id': lesson.id,
        'source': 'NEW HSK 1 — bản chép theo sách đã Teacher đối chiếu',
        'source_pdf_sha256': version.source_pdf_sha256,
        'pdf_page_range': data['pdf_page_range'],
        'incomplete_parts': data.get('source_only_supplements', []),
        'vocabulary_count': ordinary_vocab_count,
        'proper_noun_count': len(data.get('proper_nouns', [])),
        'grammar_examples_need_review': unverified_grammar,
        'lesson': {
            'id': lesson.id, 'course_id': lesson.course_id,
            'lesson_number': lesson.lesson_number,
            'title': data['title'] + ' — ' + data['title_vi'],
            'objective': data['objective'],
            'estimated_minutes': lesson.estimated_minutes,
            'is_published': bool(lesson.is_published),
        },
        'vocabularies': vocab, 'grammar': grammar, 'sections': sections,
        'legacy_practice_warning': ('Bài tập và luyện nghe hiện tại vẫn thuộc học liệu cũ; '
            'chưa được chứng nhận là bài tập/đáp án nguyên văn giáo trình. '
            'Kết quả và tiến độ học cũ được giữ nguyên.'),
        'reviewed_by_teacher': True,
    }


def active_version_id(db, lesson_id):
    row = db.get(Hsk1BookRelease, lesson_id)
    return row.version_id if row else None
