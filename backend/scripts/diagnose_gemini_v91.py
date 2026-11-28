#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Diagnose Gemini PDF extraction without disclosing the API key.

--check: offline only, reads backend/.env and checks imports/config.
--probe: OPTIONAL small, billable request (no textbook pages); prints error TYPE/status.
"""
import argparse
import os
import sys
from pathlib import Path


def get_project():
    # In D:/ChineseLearningAI/backend/scripts/ -> backend
    return Path(__file__).resolve().parents[1]


def classify(exc):
    code = getattr(exc, "code", None)
    print("LOAI LOI:", type(exc).__name__)
    print("MA HTTP:", code if code is not None else "khong co")
    if code == 404:
        print("GOI Y: Model khong ton tai / khong duoc phep generateContent. Doi chieu danh sach model tai Google AI Studio.")
    elif code == 429:
        print("GOI Y: Vuot quota/rate limit/billing. Khong thu lai lien tuc.")
    elif code in (401, 403):
        print("GOI Y: API key / quyen truy cap chua dung.")
    elif code == 400:
        print("GOI Y: Model / dinh dang request chua phu hop.")
    elif code in (500, 502, 503, 504):
        print("GOI Y: Google Gemini gap su co tam thoi.")
    elif "timeout" in type(exc).__name__.lower() or "connect" in type(exc).__name__.lower():
        print("GOI Y: Mang hoac thoi gian cho.")
    else:
        print("GOI Y: Xem log backend, chi chia se LOAI LOI va MA HTTP. KHONG chia se key/.env.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="No network request")
    parser.add_argument("--probe", action="store_true", help="One short API request; can use quota")
    args = parser.parse_args()
    if not args.check and not args.probe:
        parser.error("Chon --check hoac --probe")
    backend = get_project()
    env = backend / ".env"
    print("BACKEND:", backend)
    print("CO .env:", env.is_file())
    try:
        from dotenv import load_dotenv
        load_dotenv(dotenv_path=env, override=False)
        from google import genai
        from google.genai import types
    except Exception as exc:
        classify(exc)
        print("GOI Y: Cai google-genai va python-dotenv trong .venv backend neu thieu.")
        return 2
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    model = os.getenv("GEMINI_EXTRACTION_MODEL", "gemini-3.8-flash").strip()
    timeout = os.getenv("GEMINI_EXTRACTION_TIMEOUT_MS", "150000")
    print("CO GEMINI_API_KEY:", bool(api_key))
    print("MODEL TRICH XUAT:", model)
    print("TIMEOUT_MS:", timeout)
    if not api_key:
        print("LOI: Chua cau hinh GEMINI_API_KEY trong backend/.env")
        return 2
    if not model:
        print("LOI: GEMINI_EXTRACTION_MODEL khong hop le")
        return 2
    if args.check:
        print("KIEM TRA CAU HINH DAT. CHUA GOI INTERNET/GEMINI, CHUA SUA FILE/DB.")
        return 0
    print("BAT DAU GOI THU 1 LAN. KHONG GUI TRANG PDF. CO THE TINH QUOTA.")
    try:
        with genai.Client(api_key=api_key, http_options=types.HttpOptions(timeout=30000, retry_options=types.HttpRetryOptions(attempts=1))) as client:
            result = client.models.generate_content(
                model=model,
                contents="Tra ve dung 2 chu cai OK va khong them gi khac.",
                config=types.GenerateContentConfig(temperature=0),
            )
            if not (result.text or "").strip():
                print("GEMINI CO PHAN HOI NHUNG NOI DUNG RONG. Co the bi chan/loi model.")
                return 3
    except Exception as exc:
        classify(exc)
        return 3
    print("GEMINI PROBE THANH CONG. API KEY/MODEL HOAT DONG VOI VAN BAN.")
    print("CHUA CHUNG MINH TRICH XUAT 2 TRANG ANH SE THANH CONG.")
    return 0

if __name__ == "__main__":
    sys.exit(main())
