"""Report actionable Gemini errors without logging credentials."""

import logging
import re


def log_failure(logger: logging.Logger, operation: str, error: Exception, api_key: str) -> None:
    message = str(error) or "No error details returned"
    if api_key:
        message = message.replace(api_key, "[redacted]")
    message = re.sub(r"(?i)([?&](?:key|api_key)=)[^&\s\"']+", r"\1[redacted]", message)
    logger.warning("Gemini %s failed (%s). %s", operation, type(error).__name__, " ".join(message.splitlines()))
