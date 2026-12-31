"""Publish original files as Telegram documents and export a resumable link map."""
import argparse
import asyncio
from contextlib import contextmanager
import csv
from dataclasses import dataclass
from functools import partial
from itertools import islice
import hashlib
import json
import os
import secrets
import time
from typing import Callable
from pathlib import Path
import re
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
LOCAL = ROOT / ".local"
PREFIX = "MotuOriginalV1"
MAX_BYTES = 2_000_000_000
WEB_MESSAGE = re.compile(r"https://t\.me/c/(\d+)/\d+/?")
ALLOWED = {"Photos": {".jpg"}, "Videos": {".mov"}, "RAW originals": {".nef", ".cr3"}}
FIELDS = ["gallery_id", "type", "filename", "telegram_url"]

@dataclass(frozen=True)
class Job:
    gallery_id: str
    kind: str
    file: Path
    size: int

@dataclass(frozen=True)
class PostedDocument:
    message_id: int
    confirm_bytes: Callable[[bool], str]

def list_originals(root):
    root = root.resolve(strict=True)
    source = (root / "collection.js").read_text().strip()
    prefix = "window.WEDDING = "
    if not source.startswith(prefix) or not source.endswith(";"):
        raise ValueError("Choose the original SSD gallery folder.")
    catalog = json.loads(source[len(prefix):-1])
    jobs = []
    seen = set()
    for item in catalog["items"]:
        identifier = item["id"]
        if not re.fullmatch(r"w\d+", identifier) or not item["date"].startswith("2026-12-27"):
            raise ValueError("Unexpected media outside the 27 December wedding.")
        for kind in ("original", "raw"):
            if not item.get(kind):
                continue
            path = Path(item[kind])
            if (len(path.parts) != 3 or path.parts[0] != "Media" or
                    path.parts[1] not in ALLOWED or path.suffix.lower() not in ALLOWED[path.parts[1]]):
                raise ValueError("Original path is outside the approved media folders.")
            file = (root / path).resolve(strict=True)
            size = file.stat().st_size
            if not file.is_relative_to(root / "Media") or not file.is_file() or not 0 < size < MAX_BYTES:
                raise ValueError("Original is missing or exceeds Telegram's per-file limit.")
            if (identifier, kind) in seen:
                raise ValueError("Duplicate gallery item.")
            seen.add((identifier, kind))
            jobs.append(Job(identifier, kind, file, size))
    if not jobs:
        raise ValueError("The gallery has no original files.")
    return jobs

def marker(job):
    with job.file.open("rb") as file:
        sha = hashlib.file_digest(file, "sha256").hexdigest()
    return f"{PREFIX} {job.gallery_id} {job.kind} {sha[:24]}"

def write_links(target, jobs, links):
    temporary = target.with_suffix(".next")
    with temporary.open("w", newline="", encoding="utf-8") as out:
        writer = csv.writer(out)
        writer.writerow(FIELDS)
        for job in jobs:
            writer.writerow((job.gallery_id,job.kind,job.file.name,links.get((job.gallery_id,job.kind),"")))
    temporary.replace(target)

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def send_document(base, token, channel_id, job, fingerprint):
    chat_id = int(f"-100{channel_id}")
    fields = {"chat_id": str(chat_id), "caption": fingerprint + "\n" + job.file.name,
              "disable_notification": "true", "disable_content_type_detection": "true"}
    boundary = secrets.token_hex(24)
    header = b"".join(
        f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode()
        for name, value in fields.items()
    )
    filename = job.file.name.replace('"',"_").replace("\n","_").replace("\r","_")
    header += (f'--{boundary}\r\nContent-Disposition: form-data; name="document"; filename="{filename}"\r\n'
               'Content-Type: application/octet-stream\r\n\r\n').encode()
    trailer = f"\r\n--{boundary}--\r\n".encode()

    def parts():
        yield header
        with job.file.open("rb") as content:
            while chunk := content.read(256 * 1024):
                yield chunk
        yield trailer

    opener = urllib.request.build_opener(NoRedirect())
    for attempt in range(3):
        request = urllib.request.Request(f"{base}/bot{token}/sendDocument", data=parts(), headers={
            "Content-Type": f"multipart/form-data; boundary={boundary}",
            "Content-Length": str(len(header) + job.size + len(trailer)),
        })
        try:
            with opener.open(request, timeout=900) as response:
                result = json.load(response)
        except urllib.error.HTTPError as error:
            if error.code == 429:
                delay = int(json.load(error).get("parameters",{}).get("retry_after",0))
                if 0 < delay <= 120 and attempt < 2:
                    time.sleep(delay)
                    continue
            if error.code in (400,401,403,413,429):
                raise ValueError(f"Telegram rejected this upload (HTTP {error.code}).") from None
            raise RuntimeError(f"Telegram upload outcome is unknown (HTTP {error.code}).") from None
        except (OSError, ValueError):
            raise RuntimeError("Telegram upload outcome is unknown after a connection failure.") from None

        post = result.get("result") or {}
        chat = post.get("chat") or {}
        document = post.get("document") or {}
        if (not result.get("ok") or chat.get("id") != chat_id or chat.get("type") != "channel"
                or chat.get("username") or document.get("file_size") != job.size
                or not isinstance(post.get("message_id"), int) or post["message_id"] < 1):
            raise RuntimeError("The upload receipt did not verify. Check the destination before resuming.")
        return post["message_id"]
    raise RuntimeError("Telegram is still rate limiting requests.")

def write_state(path, data):
    next_path = path.with_suffix(".next")
    with next_path.open("w", encoding="utf-8") as output:
        json.dump(data,output)
        output.flush()
        os.fsync(output.fileno())
    next_path.replace(path)

async def send_parts(connections, batch):
    from telethon import errors

    while True:
        dispatched = (client(batch[index::len(connections)], ordered=False)
                      for index, client in enumerate(connections[:len(batch)]))
        results = await asyncio.gather(*dispatched, return_exceptions=True)
        waits = []
        for result in results:
            if isinstance(result, errors.FloodPremiumWaitError):
                waits.append(result.seconds)
            elif isinstance(result, errors.MultiError):
                waits.extend(error.seconds for error in result.exceptions
                             if isinstance(error, errors.FloodPremiumWaitError))
        if waits:
            await asyncio.sleep(max(waits) + 1)
            # SaveFilePart and SaveBigFilePart are keyed by upload ID and part number.
            # Resending this identical batch is safe when a prior part already succeeded.
            continue
        for result in results:
            if isinstance(result, Exception):
                raise result
            if not all(result):
                return False
        return True

def upload_parts(connections, job, functions, types):
    part_size = 512 * 1024
    parts = (job.size + part_size - 1) // part_size
    file_id = secrets.randbits(63)
    large = job.size > 10 * 1024 * 1024
    checksum = hashlib.md5(usedforsecurity=False) if not large else None
    remaining = job.size

    def requests(content):
        nonlocal remaining
        for index in range(parts):
            length = min(part_size, remaining)
            block = content.read(length)
            if len(block) != length:
                raise ValueError("The original changed during upload.")
            remaining -= length
            if large:
                yield functions.upload.SaveBigFilePartRequest(file_id,index,parts,block)
            else:
                checksum.update(block)
                yield functions.upload.SaveFilePartRequest(file_id,index,block)

    with job.file.open("rb") as content:
        pending = requests(content)
        while batch := list(islice(pending, min(16,2*len(connections)))):
            accepted = connections[0].loop.run_until_complete(send_parts(connections,batch))
            if not accepted:
                raise ValueError("Telegram rejected a file part before posting.")
        if content.read(1):
            raise ValueError("The original changed during upload.")
    if large:
        return types.InputFileBig(file_id,parts,job.file.name)
    return types.InputFile(file_id,parts,job.file.name,checksum.hexdigest())

@contextmanager
def destination(args):
    if not args.session_env:
        match = WEB_MESSAGE.fullmatch(args.channel_message or "")
        if not match:
            raise ValueError("--channel-message needs a private t.me/c message link from your dedicated upload channel.")
        channel = match[1]
        token = os.environ.get("TELEGRAM_BOT_TOKEN", "")
        if not re.fullmatch(r"\d{5,}:[A-Za-z0-9_-]{25,}", token):
            raise ValueError("Set TELEGRAM_BOT_TOKEN in your local environment.")
        base = os.environ.get("TELEGRAM_BOT_API_BASE", "https://api.telegram.org").rstrip("/")
        using_local = bool(re.fullmatch(r"http://(?:localhost|127\.0\.0\.1):[1-9]\d{0,4}",base))
        if not using_local and base != "https://api.telegram.org":
            raise ValueError("The Bot API endpoint must be Telegram HTTPS or a loopback server.")
        yield channel, (MAX_BYTES if using_local else 50_000_000), partial(send_document,base,token,channel)
        return

    invite = re.fullmatch(r"https://t\.me/(?:\+|joinchat/)([A-Za-z0-9_-]{10,})/?",args.channel_invite or "")
    if not invite or args.channel_message:
        raise ValueError("The saved-session mode needs the private invite link for the wedding channel.")
    try:
        from telethon import errors, functions, types
        from telethon.sessions import StringSession
        from telethon.sync import TelegramClient
    except ImportError:
        raise ValueError("Install Telethon 1.44.0 for the optional saved-session mode.") from None

    config = {}
    for line in args.session_env.read_text().splitlines():
        entry = re.fullmatch(r"\s*(TELEGRAM_API_ID|TELEGRAM_API_HASH|TELEGRAM_SESSION)\s*=\s*(.*?)\s*",line)
        if entry:
            config[entry[1]] = entry[2].strip("'\"")
    try:
        api_id = int(config["TELEGRAM_API_ID"])
        api_hash = config["TELEGRAM_API_HASH"]
        session = StringSession(config["TELEGRAM_SESSION"])
        if not session.auth_key or not re.fullmatch(r"[a-fA-F0-9]{32}",api_hash):
            raise ValueError()
    except (ValueError,KeyError,TypeError):
        raise ValueError("The local Telegram session or API configuration is missing or invalid.") from None

    # No chat listing, message history, dialog lookup, sign-in, joining, or update subscriptions.
    def make_client(auth):
        return TelegramClient(auth,api_id,api_hash,receive_updates=False,catch_up=False,
                              request_retries=1,flood_sleep_threshold=60)

    client = make_client(session)
    connections = [client]
    try:
        try:
            client.connect()
            checked = client(functions.messages.CheckChatInviteRequest(invite[1]))
        except (errors.RPCError,OSError,RuntimeError):
            raise ValueError("Telegram could not verify the existing login and the target invite.") from None
        if not isinstance(checked, types.ChatInviteAlready):
            raise ValueError("The existing Telegram login must already belong to the wedding channel.")
        target = checked.chat
        if (not isinstance(target,types.Channel) or not target.broadcast or not target.access_hash
                or target.username or target.noforwards
                or any(getattr(name,"active",False) for name in target.usernames or ())
                or not (target.creator or getattr(target.admin_rights,"post_messages",False))):
            raise ValueError("Use a private broadcast channel managed by this account with saving content enabled.")
        channel = str(target.id)
        peer = types.InputPeerChannel(target.id,target.access_hash)

        async def connect_file_transports():
            await asyncio.gather(*(transport.connect() for transport in connections[1:]))

        for _ in range(getattr(args,"file_connections",1)-1):
            connections.append(make_client(StringSession(config["TELEGRAM_SESSION"])))
        if len(connections)>1:
            try:
                client.loop.run_until_complete(connect_file_transports())
            except (errors.RPCError,OSError,RuntimeError):
                raise ValueError("Could not start parallel Telegram file transports.") from None

        def send(job,fingerprint):
            try:
                handle = upload_parts(connections,job,functions,types)
            except (errors.FloodWaitError,errors.FloodPremiumWaitError) as error:
                raise ValueError(f"Telegram requested a {error.seconds}s wait before posting. Resume later.") from None
            except Exception as error:
                causes = (nested for nested in error.exceptions if nested is not None) if isinstance(error,errors.MultiError) else (error,)
                kinds = ", ".join(sorted({type(cause).__name__ for cause in causes})) or type(error).__name__
                raise ValueError(f"Telegram could not upload this document's bytes. No post was sent. ({kinds})") from None
            try:
                post = client.send_file(peer,handle,caption=fingerprint+"\n"+job.file.name,
                                        force_document=True,silent=True,allow_cache=False,parse_mode=None)
            except (errors.FloodWaitError,errors.FloodPremiumWaitError) as error:
                raise ValueError(f"Telegram requested a {error.seconds}s wait. Resume later.") from None
            except (errors.RPCError,OSError,RuntimeError,ValueError):
                raise RuntimeError("Telegram upload outcome is unknown. Check your local upload receipt.") from None
            if not post or not post.document or post.document.size != job.size or not post.id:
                raise RuntimeError("The uploaded document did not verify against the original byte count.")
            document = post.document

            def confirm_bytes(full):
                # Request file bytes by the location in this send response. There is no message lookup.
                location = types.InputDocumentFileLocation(
                    document.id,document.access_hash,document.file_reference,"")
                if full:
                    data = client.download_file(location,bytes,file_size=job.size,dc_id=document.dc_id)
                    if not data or hashlib.sha256(data).hexdigest()[:24] != fingerprint.split()[-1]:
                        raise ValueError("Telegram full-document bytes differ from the SSD file.")
                    return "full checksum"
                with job.file.open("rb") as local_file:
                    expected = local_file.read(4096)
                async def read_sample():
                    chunks = client.iter_download(location,limit=1,chunk_size=4096,request_size=4096,
                                                  file_size=job.size,dc_id=document.dc_id)
                    async with chunks:
                        return await anext(aiter(chunks),None)

                if client.loop.run_until_complete(read_sample()) != expected:
                    raise ValueError("Telegram sample bytes differ from the SSD file.")
                return "byte sample"

            return PostedDocument(post.id,confirm_bytes)
        yield channel, MAX_BYTES, send
    finally:
        for transport in reversed(connections):
            transport.disconnect()

def upload(args, jobs):
    with destination(args) as (channel, limit, send):
        publish(channel, limit, send, jobs, args.limit)

def publish(channel, limit, send, jobs, max_items):
    LOCAL.mkdir(mode=0o700,exist_ok=True)
    lock = LOCAL / f"telegram-{channel}.lock"
    try:
        lock.mkdir()
    except FileExistsError:
        raise ValueError("A Telegram upload is already running. Inspect the local state before resuming.") from None

    path = LOCAL / f"telegram-{channel}-receipts.json"
    cache_path = LOCAL / f"telegram-{channel}-fingerprints.json"
    try:
        state = json.loads(path.read_text()) if path.exists() else {"pending": None, "receipts": {}}
        fingerprints = json.loads(cache_path.read_text()) if cache_path.exists() else {}
        if state["pending"]:
            raise ValueError("A prior upload has an unknown outcome. Resolve the pending local receipt before retrying.")
        sent = 0
        skipped = 0
        checked = 0
        links = {}
        for job in jobs:
            key = f"{job.gallery_id}/{job.kind}"
            record = state["receipts"].get(key)
            if record:
                info = job.file.stat()
                previous = fingerprints.get(key,{})
                matches_cached = (
                    previous.get("fingerprint") == record["fingerprint"] and
                    previous.get("size") == info.st_size and
                    previous.get("mtime_ns") == info.st_mtime_ns and
                    previous.get("ctime_ns") == info.st_ctime_ns and
                    previous.get("inode") == info.st_ino
                )
                if not matches_cached:
                    actual = marker(job)
                    if actual != record["fingerprint"]:
                        raise ValueError(f"Local bytes changed since {key} was uploaded.")
                    fingerprints[key] = {
                        "fingerprint":actual,"size":info.st_size,"mtime_ns":info.st_mtime_ns,
                        "ctime_ns":info.st_ctime_ns,"inode":info.st_ino,
                    }
                    checked += 1
                    if checked % 40 == 0:
                        write_state(cache_path,fingerprints)
                links[(job.gallery_id,job.kind)] = record["url"]
                continue
            if job.size > limit:
                skipped += 1
                continue
            if max_items is not None and sent >= max_items:
                continue
            fingerprint = marker(job)
            state["pending"] = fingerprint
            write_state(path,state)
            try:
                posted = send(job,fingerprint)
            except ValueError:
                state["pending"] = None
                write_state(path,state)
                raise
            post_id = posted.message_id if isinstance(posted,PostedDocument) else posted
            url = f"https://t.me/c/{channel}/{post_id}"
            record = {"fingerprint":fingerprint,"url":url,"size":job.size}
            state["receipts"][key] = record
            state["pending"] = None
            write_state(path,state)
            info = job.file.stat()
            fingerprints[key] = {
                "fingerprint":fingerprint,"size":info.st_size,"mtime_ns":info.st_mtime_ns,
                "ctime_ns":info.st_ctime_ns,"inode":info.st_ino,
            }
            write_state(cache_path,fingerprints)
            links[(job.gallery_id,job.kind)] = url
            if isinstance(posted,PostedDocument):
                had_full_check = any(entry.get("direct_sample")=="full checksum"
                                     for entry in state["receipts"].values())
                try:
                    record["direct_sample"] = posted.confirm_bytes(not had_full_check and job.size < 15_000_000)
                except Exception as error:
                    # The post has been acknowledged and is never sent again after a download check fails.
                    record["direct_check_failed"] = type(error).__name__
                write_state(path,state)
            sent += 1
            if sent in (1, 5, 10) or sent % 25 == 0:
                write_links(LOCAL/"telegram-originals.csv",jobs,links)
                print(f"{len(state['receipts'])}/{len(jobs)} Telegram documents verified.",flush=True)
            time.sleep(1.05)
        write_links(LOCAL/"telegram-originals.csv",jobs,links)
        print(f"{len(links)}/{len(jobs)} linked in .local/telegram-originals.csv.",flush=True)
        if skipped:
            print(f"{skipped} exceed the public Bot API file limit and require the free local Bot API or manual private post links.")
    finally:
        lock.rmdir()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--gallery",type=Path,required=True)
    parser.add_argument("--channel-message",help="A private message link from the original-files channel")
    parser.add_argument("--channel-invite",help="Private invite link of the dedicated channel for a saved user session")
    parser.add_argument("--session-env",type=Path,help="Local file containing TELEGRAM_SESSION, TELEGRAM_API_ID and TELEGRAM_API_HASH")
    parser.add_argument("--file-connections",type=int,default=1,choices=range(1,17),
                        metavar="1–16",help="Parallel file transports for the existing-session upload")
    parser.add_argument("--send",action="store_true",help="Explicitly authorize posting originals")
    parser.add_argument("--limit",type=int,help="Maximum new uploads in this run")
    args = parser.parse_args()
    if args.limit is not None and args.limit < 1:
        parser.error("--limit must be positive")
    os.umask(0o077)
    try:
        jobs = list_originals(args.gallery.resolve(strict=True))
        print(f"{len(jobs)} original files, {sum(job.size for job in jobs)/1e9:.2f} GB.",flush=True)
        if args.send:
            upload(args,jobs)
        else:
            print("Dry run. No Telegram requests made.")
    except (ValueError,RuntimeError,OSError) as error:
        raise SystemExit(str(error)) from None

if __name__ == "__main__":
    main()
