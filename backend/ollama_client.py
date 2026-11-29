"""
Local LLM Integration via Ollama
Handles local LLM inference, model selection, health-checks, and error propagation.
Strictly local inference: No external API keys or cloud LLM endpoints.
"""

import os
from typing import Dict, Any, List, Optional
import httpx

class OllamaUnavailableException(Exception):
    """Raised when the Ollama local daemon is not running or unreachable."""
    pass


def get_ollama_host() -> str:
    return os.getenv("OLLAMA_HOST", "http://localhost:11434").rstrip("/")


def get_default_model() -> str:
    return os.getenv("OLLAMA_MODEL", "llama3.2:1b")


async def check_ollama_health() -> Dict[str, Any]:
    """
    Checks if Ollama service is reachable and returns available local models.
    """
    host = get_ollama_host()
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            resp = await client.get(f"{host}/api/tags")
            if resp.status_code == 200:
                data = resp.json()
                models = [m.get("name") for m in data.get("models", [])]
                return {
                    "is_running": True,
                    "host": host,
                    "configured_model": get_default_model(),
                    "available_models": models,
                    "model_installed": any(get_default_model() in m for m in models) if models else False
                }
            return {
                "is_running": False,
                "host": host,
                "configured_model": get_default_model(),
                "available_models": [],
                "error": f"Ollama HTTP {resp.status_code}"
            }
    except Exception as exc:
        return {
            "is_running": False,
            "host": host,
            "configured_model": get_default_model(),
            "available_models": [],
            "error": f"Connection refused to {host}. Please verify Ollama is running (`ollama serve`)."
        }


async def generate_response(
    prompt: str,
    system_prompt: str,
    model: Optional[str] = None,
    temperature: float = 0.2
) -> Dict[str, Any]:
    """
    Calls local Ollama instance for text generation.
    Returns:
    {
        "success": bool,
        "response": str,
        "model": str,
        "error": Optional[str],
        "eval_count": Optional[int]
    }
    """
    host = get_ollama_host()
    target_model = model or get_default_model()

    payload = {
        "model": target_model,
        "prompt": prompt,
        "system": system_prompt,
        "stream": False,
        "options": {
            "temperature": temperature,
            "top_p": 0.9,
            "num_predict": 750
        }
    }

    try:
        async with httpx.AsyncClient(timeout=45.0) as client:
            resp = await client.post(f"{host}/api/generate", json=payload)
            if resp.status_code == 200:
                data = resp.json()
                return {
                    "success": True,
                    "response": data.get("response", "").strip(),
                    "model": target_model,
                    "error": None,
                    "eval_count": data.get("eval_count")
                }
            elif resp.status_code == 404:
                return {
                    "success": False,
                    "response": "",
                    "model": target_model,
                    "error": (
                        f"Model '{target_model}' is not installed in local Ollama. "
                        f"Run `ollama run {target_model}` or `ollama pull {target_model}` in your terminal."
                    )
                }
            else:
                return {
                    "success": False,
                    "response": "",
                    "model": target_model,
                    "error": f"Ollama returned HTTP error {resp.status_code}: {resp.text}"
                }
    except httpx.ConnectError:
        return {
            "success": False,
            "response": "",
            "model": target_model,
            "error": (
                f"Local Ollama server is not running on {host}. "
                "Please start it by running `ollama serve` in a terminal."
            )
        }
    except httpx.TimeoutException:
        return {
            "success": False,
            "response": "",
            "model": target_model,
            "error": "Ollama local inference timed out (45s). The model may still be loading into GPU/RAM."
        }
    except Exception as exc:
        return {
            "success": False,
            "response": "",
            "model": target_model,
            "error": f"Ollama communication failure: {str(exc)}"
        }
