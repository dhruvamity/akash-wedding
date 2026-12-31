"""Create a private local upload session without subscribing to Telegram updates."""
import argparse
from getpass import getpass
import os
from pathlib import Path
import re
import sys

from telethon import errors
from telethon.sessions import StringSession
from telethon.sync import TelegramClient

ROOT = Path(__file__).resolve().parents[1]

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api-env", required=True, type=Path,
                        help="Existing local file containing TELEGRAM_API_ID and TELEGRAM_API_HASH")
    args = parser.parse_args()
    if not sys.stdin.isatty():
        parser.error("Run this command in your own Terminal so Telegram codes are entered privately.")
    keys = {}
    for line in args.api_env.read_text().splitlines():
        field = re.fullmatch(r"\s*(TELEGRAM_API_ID|TELEGRAM_API_HASH)\s*=\s*(.*?)\s*",line)
        if field:
            keys[field[1]] = field[2].strip("'\"")
    api_id, api_hash = keys.get("TELEGRAM_API_ID",""),keys.get("TELEGRAM_API_HASH","")
    if not api_id.isdigit() or not re.fullmatch(r"[a-fA-F0-9]{32}",api_hash):
        parser.error("The file does not have valid Telegram application settings.")

    target = ROOT / ".local" / "telegram-session.env"
    if target.exists():
        parser.error("A wedding upload session already exists. Move it aside before replacing it.")
    phone = getpass("Telegram phone number, with country code (hidden): ").strip()
    client = TelegramClient(StringSession(),int(api_id),api_hash,receive_updates=False,catch_up=False)
    try:
        client.connect()
        client.send_code_request(phone)
        code = getpass("Enter the code from Telegram (hidden): ").strip()
        try:
            client.sign_in(phone,code)
        except errors.SessionPasswordNeededError:
            client.sign_in(password=getpass("Telegram two-step password (hidden): "))
        session = client.session.save()
    finally:
        client.disconnect()
    target.parent.mkdir(mode=0o700,exist_ok=True)
    with os.fdopen(os.open(target,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),"w") as output:
        output.write(f"TELEGRAM_API_ID={api_id}\nTELEGRAM_API_HASH={api_hash}\nTELEGRAM_SESSION={session}\n")
    print("The wedding upload session is ready in .local/telegram-session.env.")

if __name__ == "__main__":
    try:
        main()
    except (errors.RPCError,OSError) as error:
        raise SystemExit(f"Telegram sign-in stopped ({type(error).__name__}).") from None
