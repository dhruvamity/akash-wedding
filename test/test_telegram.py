import argparse
import csv
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import runpy
import tempfile
import sys
from types import SimpleNamespace
from threading import Thread
import unittest
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "telegram-originals.py"
TOOLS = runpy.run_path(str(SCRIPT))

class TelegramPublisherTest(unittest.TestCase):
    def test_write_only_pilot_resume_and_download_links(self):
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            collection = {"items": [
                dict(id=f"w000{n}", date="2026-12-27T10:00:00",
                     original=f"Media/Photos/{n}.JPG", raw="")
                for n in (1, 2, 3)
            ]}
            (folder/"Media/Photos").mkdir(parents=True)
            (folder/"collection.js").write_text("window.WEDDING = " + json.dumps(collection) + ";")
            sample = b"fixture photo"
            for n in (1,2,3):
                (folder/f"Media/Photos/{n}.JPG").write_bytes(sample)

            jobs = TOOLS["list_originals"](folder)
            posts = []
            token = "123456:" + "a"*35
            class Fixture(BaseHTTPRequestHandler):
                def do_POST(self):
                    body = self.rfile.read(int(self.headers["Content-Length"]))
                    posts.append((self.command,self.path,body))
                    reply = json.dumps({
                        "ok":True, "result":{
                            "chat":{"type":"channel","id":-100123},
                            "message_id":19+len(posts),
                            "document":{"file_size":len(sample)}
                        }
                    }).encode()
                    self.send_response(200)
                    self.send_header("Content-Length",str(len(reply)))
                    self.end_headers()
                    self.wfile.write(reply)

                def log_message(self, *_args):
                    pass

            args = argparse.Namespace(channel_message="https://t.me/c/123/7", session_env=None, limit=1)
            upload = TOOLS["upload"]
            with ThreadingHTTPServer(("127.0.0.1",0),Fixture) as server:
                worker = Thread(target=server.serve_forever,daemon=True)
                worker.start()
                try:
                    with patch.dict(upload.__globals__,{"LOCAL":folder}), patch.dict(os.environ,{
                        "TELEGRAM_BOT_TOKEN":token,
                        "TELEGRAM_BOT_API_BASE":f"http://127.0.0.1:{server.server_port}",
                    }):
                        upload(args,jobs)
                        upload(args,jobs)
                finally:
                    server.shutdown()
                    worker.join()
            with (folder/"telegram-originals.csv").open() as stream:
                links = [row["telegram_url"] for row in csv.DictReader(stream)]
            self.assertEqual([p[:2] for p in posts],[("POST",f"/bot{token}/sendDocument")]*2)
            for n, post in enumerate(posts,1):
                self.assertIn(f'filename="{n}.JPG"'.encode(),post[2])
                self.assertIn(sample,post[2])
            self.assertEqual(links,["https://t.me/c/123/20","https://t.me/c/123/21",""])
            self.assertFalse((folder/"telegram-123.lock").exists())

    def test_existing_session_addresses_only_the_explicit_invite(self):
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            env = folder/"session.env"
            env.write_text("TELEGRAM_API_ID=1234\nTELEGRAM_API_HASH="+"a"*32+"\nTELEGRAM_SESSION=fixture\n")
            photo=folder/"one.JPG"
            photo.write_bytes(b"fixture")
            args=argparse.Namespace(channel_message=None,channel_invite="https://t.me/+abcdefghijk",session_env=env)
            calls=[]

            class FakeClient:
                def __init__(self, session, api_id, api_hash, **options):
                    assert session.auth_key and api_id == 1234 and len(api_hash) == 32
                    assert options["receive_updates"] is False and options["catch_up"] is False
                def connect(self):
                    calls.append("connect")
                def __call__(self, invite, **kwargs):
                    if isinstance(invite,list):
                        assert kwargs["ordered"] is False
                        assert len(invite) == 1 and invite[0][-1] == b"fixture"
                        calls.append("upload part")
                        return [True]
                    self_checked = invite == "abcdefghijk"
                    assert self_checked
                    calls.append("explicit invite")
                    return SimpleNamespace(chat=SimpleNamespace(
                        id=123, access_hash=456, broadcast=True, username=None,
                        noforwards=False, usernames=None, creator=True, admin_rights=None))
                def send_file(self, peer, file, **options):
                    assert peer == (123,456) and file[2] == photo.name
                    assert options["force_document"] and options["silent"]
                    calls.append("send only")
                    return SimpleNamespace(id=42, document=SimpleNamespace(size=photo.stat().st_size))
                def disconnect(self):
                    calls.append("disconnect")

            functions = SimpleNamespace(messages=SimpleNamespace(CheckChatInviteRequest=lambda invite: invite),
                                        upload=SimpleNamespace(SaveFilePartRequest=lambda *args: args))
            types = SimpleNamespace(ChatInviteAlready=SimpleNamespace, Channel=SimpleNamespace,
                                    InputFile=lambda *args: args,
                                    InputPeerChannel=lambda channel, access: (channel,access))
            modules = {
                "telethon":SimpleNamespace(errors=SimpleNamespace(),functions=functions,types=types),
                "telethon.sessions":SimpleNamespace(StringSession=lambda _text: SimpleNamespace(auth_key=True)),
                "telethon.sync":SimpleNamespace(TelegramClient=FakeClient),
            }
            with patch.dict(sys.modules,modules), TOOLS["destination"](args) as (channel, size_limit, send):
                self.assertEqual(channel,"123")
                self.assertGreater(size_limit,149_592_646)
                job=TOOLS["Job"]("w0001","original",photo,photo.stat().st_size)
                self.assertEqual(send(job,"fixture marker").message_id,42)
            self.assertEqual(calls,["connect","explicit invite","upload part","send only","disconnect"])

if __name__ == "__main__":
    unittest.main()
