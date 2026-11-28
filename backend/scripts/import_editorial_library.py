"""Safe one-off import (optional; Teacher page offers an import button too).

Run from the backend directory:
  python scripts/import_editorial_library.py           # offline dataset checks
  python scripts/import_editorial_library.py --apply   # insert missing DRAFT data

Does not delete or edit existing lessons. Does not publish or activate courses.
"""
import argparse
import json
import sys
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--apply', action='store_true',
                    help='Write only NEW unpublished rows to the configured database.')
args = parser.parse_args()
ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data' / 'editorial_hsk1_topics_v2.json'
d = json.loads(DATA.read_text(encoding='utf-8'))
assert len(d['hsK1_15_stages']) == 15
assert len(d['hsK1_vocabulary']) == 300
assert len(d['specialized_courses_6']) == 6
assert len(d['specialized_lessons_30']) == 30
print(f"Checked dataset: {len(d['hsK1_15_stages'])} HSK1 stages, "
      f"{len(d['hsK1_vocabulary'])} words, {len(d['specialized_courses_6'])} topics, "
      f"{len(d['specialized_lessons_30'])} specialized lessons.")
if not args.apply:
    print('DRY RUN — no database changes. Add --apply or use Teacher import button.')
else:
    sys.path.insert(0, str(ROOT))
    from app.services.editorial_importer import import_drafts
    from app.db.database import SessionLocal
    db = SessionLocal()
    try:
        stats = import_drafts(db)
        db.commit()
        print('Import committed:', stats)
        print('All imported lessons remain unpublished (is_published=False).')
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
