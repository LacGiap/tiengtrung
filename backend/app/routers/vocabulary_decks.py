from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.auth import get_current_user
from app.db.database import get_db
from app.models.user import User
from app.services.deck_dictionary import entries, search

router = APIRouter(prefix="/vocabulary-decks", tags=["Personal vocabulary"])


class DeckInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=100)


class CardInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    hanzi: str = Field(min_length=1, max_length=120)
    meaning_vi: str = Field(min_length=1, max_length=500)
    pinyin: str = Field(default="", max_length=300)
    group_name: str = Field(default="", max_length=100)
    example: str = Field(default="", max_length=1000)
    word_type: str = Field(default="", max_length=100)


def owned_deck(deck_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    deck = db.execute(text("SELECT id, name FROM vocabulary_decks WHERE id=:id AND user_id=:owner"),
                      {"id": deck_id, "owner": user.id}).mappings().first()
    if deck is None:
        raise HTTPException(404, "Không tìm thấy bộ thẻ.")
    return deck


@router.get("")
def list_decks(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return db.execute(text("""
        SELECT d.id, d.name, count(c.id) AS card_count FROM vocabulary_decks d
        LEFT JOIN personal_cards c ON c.deck_id=d.id
        WHERE d.user_id=:owner GROUP BY d.id, d.name ORDER BY d.id DESC
    """), {"owner": user.id}).mappings().all()


@router.post("", status_code=201)
def create_deck(body: DeckInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    deck = db.execute(text("INSERT INTO vocabulary_decks(user_id,name) VALUES (:owner,:name) RETURNING id,name"),
                      {"owner": user.id, "name": body.name}).mappings().one()
    db.commit()
    return dict(deck, card_count=0)


@router.get("/hsk1")
def hsk1_words(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return list(entries(db=db, level="HSK1").values())


@router.get("/hsk2")
def hsk2_words(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return list(entries(db=db, level="HSK2").values())


@router.get("/hsk")
def hsk_words(
    level: str = Query(default="ALL", max_length=20),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return list(entries(db=db, level=level).values())


@router.get("/dictionary")
def lookup(
    q: str = Query(min_length=1, max_length=120),
    level: str = Query(default="ALL", max_length=20),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return search(q, db=db, level=level)


@router.get("/{deck_id}")
def read_deck(deck=Depends(owned_deck), db: Session = Depends(get_db)):
    cards = db.execute(text("SELECT * FROM personal_cards WHERE deck_id=:id ORDER BY id"), {"id": deck["id"]})
    return dict(deck, cards=cards.mappings().all())


@router.post("/{deck_id}/cards", status_code=201)
def add_card(body: CardInput, deck=Depends(owned_deck), db: Session = Depends(get_db)):
    row = db.execute(text("""
        INSERT INTO personal_cards(deck_id, hanzi, pinyin, meaning_vi, group_name, example, word_type)
        VALUES (:deck_id, :hanzi, :pinyin, :meaning_vi, :group_name, :example, :word_type) RETURNING *
    """), dict(body.model_dump(), deck_id=deck["id"])).mappings().one()
    db.commit()
    return dict(row)


@router.put("/{deck_id}/cards/{card_id}")
def edit_card(card_id: int, body: CardInput, deck=Depends(owned_deck), db: Session = Depends(get_db)):
    row = db.execute(text("""
        UPDATE personal_cards SET hanzi=:hanzi, pinyin=:pinyin, meaning_vi=:meaning_vi,
            group_name=:group_name, example=:example, word_type=:word_type WHERE deck_id=:deck_id AND id=:id RETURNING *
    """), dict(body.model_dump(), deck_id=deck["id"], id=card_id)).mappings().first()
    if row is None:
        raise HTTPException(404, "Không tìm thấy thẻ.")
    db.commit()
    return dict(row)
