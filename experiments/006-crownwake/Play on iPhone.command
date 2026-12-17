#!/usr/bin/python3
"""Double-click on a Mac to open the adjacent Crownwake game on a nearby phone."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from ipaddress import ip_address, ip_network
from pathlib import Path
import secrets
import subprocess
import time

GAME = Path(__file__).resolve().with_name("index.html")
LAN = tuple(map(ip_network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")))


def on_lan(address):
    return any(ip_address(address) in network for network in LAN)


def local_address():
    route = subprocess.run(["/sbin/route", "-n", "get", "default"], capture_output=True, text=True)
    devices = [line.split()[-1] for line in route.stdout.splitlines() if "interface:" in line]
    for device in dict.fromkeys(devices + ["en0", "en1", "en2", "en3"]):
        if not device.startswith("en"):
            continue
        address = subprocess.run(["/usr/sbin/ipconfig", "getifaddr", device],
                                 capture_output=True, text=True).stdout.strip()
        if address and on_lan(address):
            return address
    return None


# Use the Mac's built-in QR generator. The text URL works without Swift.
GENERATE = r"""
import CoreImage
import Foundation
let code = CIFilter(name: "CIQRCodeGenerator")!
code.setValue(Data(CommandLine.arguments.last!.utf8), forKey: "inputMessage")
code.setValue("L", forKey: "inputCorrectionLevel")
let image = code.outputImage!
let n = Int(image.extent.width)
let renderer = CIContext(options: [.useSoftwareRenderer:true])
guard let cg = renderer.createCGImage(image, from:image.extent) else { exit(1) }
var bytes = [UInt8](repeating:255, count:n*n)
bytes.withUnsafeMutableBytes { mem in
    let ctx = CGContext(data:mem.baseAddress, width:n, height:n, bitsPerComponent:8,
        bytesPerRow:n, space:CGColorSpaceCreateDeviceGray(), bitmapInfo:0)!
    ctx.draw(cg, in:image.extent)
}
for row in 0..<n {
    print(bytes[row*n..<(row+1)*n].map { $0 < 128 ? "1" : "0" }.joined())
}
"""


def qr_rows(url):
    result = subprocess.run(["/usr/bin/swift", "-e", GENERATE, url],
                            capture_output=True, timeout=30, text=True)
    rows = result.stdout.strip().splitlines()
    if result.returncode or not rows or not all(len(r)==len(rows) and set(r)<=set("01") for r in rows):
        return []
    # Finders belong in both upper corners and the lower left.
    n = len(rows)
    for _ in range(4):
        if all(rows[y][x:x+7]=="1111111" for y,x in ((1,1),(1,n-8),(n-8,1))):
            break
        rows = ["".join(col) for col in zip(*rows[::-1])]
    return rows


def terminal_qr(rows):
    blank = "0" * (len(rows)+6)
    padded = [blank]*3 + ["000"+row+"000" for row in rows] + [blank]*4
    return "\n".join("\033[30;107m" + "".join(" ▄▀█"[int(a+b,2)] for a,b in zip(one,two))+"\033[0m"
                    for one,two in zip(padded[::2],padded[1::2]))


class GameRequest(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_HEAD(self):
        self.do_GET(headers_only=True)

    def do_GET(self, headers_only=False):
        if self.path != self.server.game_path:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(self.server.game_data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        if not headers_only:
            self.wfile.write(self.server.game_data)
            self.server.last_use = time.monotonic()


class GameServer(ThreadingHTTPServer):
    def verify_request(self, request, client_address):
        request.settimeout(10)
        return on_lan(client_address[0])


def main():
    host = local_address()
    if not host or not GAME.is_file():
        print("Connect your Mac to Wi-Fi and keep this launcher beside index.html.")
        input("Press Return to close.")
        return
    try:
        server = GameServer((host, 8764), GameRequest)
    except OSError:
        server = GameServer((host, 0), GameRequest)
    with server:
        server.game_data = GAME.read_bytes()
        server.game_path = "/" + secrets.token_urlsafe(12)
        url = "http://{}:{}{}".format(host, server.server_port, server.game_path)
        print("Crownwake   •   Generating a code for your phone…", flush=True)
        try:
            rows = qr_rows(url)
        except (OSError, subprocess.TimeoutExpired):
            rows = []
        print("\033[H\033[2J", end="")
        if rows:
            print(terminal_qr(rows))
        print("Crownwake   •   Same Wi-Fi   •   Scan or open in Safari")
        print(url)
        print("Only the game is shared. Control-C stops sharing. Idle limit is 1 hour.", flush=True)
        server.timeout = 1
        server.last_use = time.monotonic()
        while time.monotonic()-server.last_use < 3600:
            server.handle_request()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nCrownwake stopped sharing.")
