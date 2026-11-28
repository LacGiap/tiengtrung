"""Textbook candidate registry for NEW HSK1 lessons 1-7.

Uses only the two installed, immutable source transcriptions and a pinned
SHA-256 for the exact uploaded PDF. Existing V15.5 1-3 releases remain valid.
"""
from pathlib import Path
import json
from app.services.hsk1_version_service import digest

EXPECTED_PDF_SHA256='99ca3e635bbf99bcbbe003e32a0dbdf7ad0af2300b7380959d647e1028cf2764'
BACKEND_DATA=Path(__file__).resolve().parents[2]/'data'
_DATA_FILES={
    **{n:'hsk1_book_v155_part_a.json' for n in (1,2,3)},
    **{n:'hsk1_book_v158_part_b.json' for n in (4,5,6,7)},
    **{n:'hsk1_book_v159_part_c.json' for n in range(8,16)},
}


def source_ok(version):
    """Reject changed source, lesson number, package or payload.

    Called on Teacher approval and Student overlay reads. No DB modifications.
    """
    try:
        proposed=version.proposed_content
        n=proposed.get('lesson_number')
        if not isinstance(n,int) or n not in _DATA_FILES:
            return False
        file=BACKEND_DATA/_DATA_FILES[n]
        data=json.loads(file.read_text(encoding='utf-8'))
        md=data['metadata']
        if (md.get('course_code')!='HSK1_ED_2026' or
            md.get('source_pdf_sha256')!=EXPECTED_PDF_SHA256 or
            version.source_pdf_sha256!=EXPECTED_PDF_SHA256):
            return False
        expected=next((x for x in data['lessons'] if x.get('lesson_number')==n),None)
        return bool(expected and digest(expected)==version.payload_sha256
                    and digest(proposed)==version.payload_sha256)
    except (ValueError, TypeError, KeyError, OSError, UnicodeError, AttributeError):
        return False
