"""Nyckeln till ElevenLabs. Läses ur miljön (ELEVENLABS_API_KEY) eller ur .env i projektets mapp. Skrivs aldrig ut."""
import os
from pathlib import Path
from dotenv import dotenv_values

FILER = [
    Path(__file__).resolve().parent.parent / ".env",
]


def nyckel():
    for v in [os.environ.get("ELEVENLABS_API_KEY")] + [dotenv_values(f).get("ELEVENLABS_API_KEY") for f in FILER if Path(f).exists()]:
        if v:
            return v
    raise SystemExit("ELEVENLABS_API_KEY saknas. Lägg den i .env i projektets mapp.")
