"""Gemini client for ChineseLearningAI.

A short timeout + one SDK attempt per model prevent Swagger from waiting
through multiple unbounded retries. The return value is the SDK response,
so existing routers can continue using response.text.
"""

import os
import time

from dotenv import load_dotenv
from google import genai
from google.genai import types
from app.core.config import settings
from app.services.ai_usage_tracker import record_ai_error, record_ai_success

load_dotenv()

# Prefer the fast model for short feedback. Use a second model only on failure.
# Both model IDs are published in the Gemini API model catalog.
AI_MODELS = (
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
)

# SDK HttpOptions.timeout is in milliseconds (not seconds).
REQUEST_TIMEOUT_MS = 12_000


def _get_client(api_key: str):
    if not api_key:
        raise RuntimeError("Không tìm thấy GEMINI_API_KEY trong file .env.")

    return genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(
            timeout=REQUEST_TIMEOUT_MS,
            # 1 attempt including the original request = no automatic retries.
            retry_options=types.HttpRetryOptions(attempts=1),
        ),
    )


def generate_with_fallback(prompt: str, json_mode: bool = False, skill: str | None = None):
    """Return an SDK GenerateContentResponse (callers use .text).

    One request per model, no outer retry loop. With two configured models,
    normal network waits are limited by two per-request timeouts; this is
    not a strict total wall-clock deadline for the entire FastAPI request.
    """
    if not prompt or not prompt.strip():
        raise ValueError("Prompt không được để trống.")

    last_error = None
    config = (
        types.GenerateContentConfig(response_mime_type="application/json")
        if json_mode
        else types.GenerateContentConfig()
    )

    skill_config = {
        "reading": (settings.gemini_api_keydoc, settings.gemini_extraction_modeldoc),
        "writing": (settings.gemini_api_keyviet, settings.gemini_extraction_modelviet),
        "listening": (settings.gemini_api_keynghe, settings.gemini_extraction_modelnghe),
        "speaking": (settings.gemini_api_keynoi, settings.gemini_extraction_modelnoi),
    }
    skill_key, skill_model = skill_config.get(skill, ("", ""))
    api_key = skill_key.strip() or settings.gemini_api_key.strip() or os.getenv("GEMINI_API_KEY", "").strip()
    models = tuple(dict.fromkeys(filter(None, (skill_model.strip(), *AI_MODELS))))
    with _get_client(api_key) as client:
        for model in models:
            started = time.monotonic()
            try:
                response = client.models.generate_content(
                    model=model,
                    contents=prompt,
                    config=config,
                )
                if not response.text or not response.text.strip():
                    raise RuntimeError("Gemini không trả về nội dung.")

                elapsed = time.monotonic() - started
                record_ai_success(skill or "general", model, response)
                print(f"[AI] model={model} OK ({elapsed:.1f}s)")
                return response
            except Exception as error:
                last_error = error
                record_ai_error(skill or "general", model, error)
                elapsed = time.monotonic() - started
                code = getattr(error, "code", None)
                # Avoid logging full response payloads, API keys or prompt data.
                print(
                    f"[AI] model={model} failed ({elapsed:.1f}s); "
                    f"type={type(error).__name__}; code={code}"
                )

    raise RuntimeError(
        "Gemini hiện chưa thể xử lý yêu cầu. Vui lòng thử lại sau."
    ) from last_error
