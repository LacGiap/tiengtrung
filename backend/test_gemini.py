from google import genai

from app.core.config import settings


def main():
    print("=== TEST GEMINI API ===")
    print(
        "Có API key:",
        bool(settings.gemini_api_key),
    )
    print(
        "Model:",
        settings.gemini_model,
    )

    try:
        client = genai.Client(
            api_key=settings.gemini_api_key
        )

        response = (
            client.models.generate_content(
                model=settings.gemini_model,
                contents=(
                    "Trả lời đúng một câu ngắn: "
                    "你好 nghĩa là gì?"
                ),
            )
        )

        print()
        print("✅ GEMINI HOẠT ĐỘNG")
        print(response.text)

    except Exception as exc:
        print()
        print("❌ GEMINI BÁO LỖI")
        print(
            type(exc).__name__
        )
        print(str(exc))


if __name__ == "__main__":
    main()
