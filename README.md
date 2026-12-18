<p align="center"><img src="assets/icon-dark.svg" width="128" alt="OpenBot"></p>
<h1 align="center">OpenBot</h1>
<p align="center"><b>Open-source AI teammates that run on your own hardware.</b><br>
Little bots with names, jobs and memory. They use your computer with their own cursor, work in Chrome, join Google Meet calls, talk to each other and to you by voice. No cloud and no subscription: they run on <a href="https://ollama.com">Ollama</a> on your PC, and on the phone itself when you're offline.</p>

| | |
|---|---|
| 🖥️ **Desktop hub** | Windows + Linux (Electron). Bots, DMs, channels, memory, routines, voice calls |
| 🖱️ **Own cursor** | Each bot drives the computer with its own coloured cursor and avatar, then gives your mouse back |
| 💻 **Its own computer** | This PC, a VM (VirtualBox / Hyper-V / VMware), Windows Sandbox or a spare PC |
| 🌐 **Chrome extension** | Bots read pages, click and type with an on-page cursor; side panel chat |
| 📞 **Google Meet** | A bot joins as its own guest with its animated avatar as the camera, takes caption notes, answers in chat when mentioned, and sends you a summary |
| 📱 **iOS app** | Talk to your bots anywhere. **Works on a plane**: an on-device model (llama.cpp + Metal) and on-device speech. Jobs that need the PC queue up until you're back |
| 🤝 **Teamwork** | `@mention` bots in channels to hand off work. Bots create channels, ping each other and react with emoji |
| 🔐 **Auto Review** | Before sending or sharing anything, bots check for financials, credentials and confidential info and ask you first |
| ⏹️ **Kill switch** | `Ctrl+Alt+X` stops every bot instantly |

## Quick start (Windows)
1. Install [Ollama](https://ollama.com), then in a terminal: `ollama pull qwen3:14b` and `ollama pull qwen2.5vl:7b` (vision).
   With a 24 GB GPU you can also try `qwen3:30b-a3b` or `gpt-oss:20b`.
2. Unzip **OpenBot-win.zip** and run `OpenBot.exe`. If Windows asks about the firewall, click **Allow** so the phone and VMs can reach it.
3. Chrome: go to `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the `extension` folder.
4. Say hi to Research Bot, Launch Bot, Copy Bot and Desk Bot.

## Linux
`OpenBot.AppImage` (chmod +x and run) or `sudo apt install ./openbot_1.0.0_amd64.deb`.
Computer control uses `xdotool`, `wmctrl` and AT-SPI: `sudo apt install xdotool wmctrl python3-gi gir1.2-atspi-2.0`.
Use an **X11 session** for full control (on Wayland, bots can only click XWayland apps). For voice on Linux, install `speech-dispatcher` or `espeak-ng`.

## Give a bot its own computer (VM)
- **Windows Sandbox** (Windows Pro): Computers → *Start Windows Sandbox for bots*. It opens a disposable Windows that connects itself.
- **Any VM / spare PC**: copy `computer-agent/` into it, run `start-agent.bat`, and enter your PC's address and pairing code (or `auto` under VirtualBox NAT). Then pick that computer in the bot's **Profile**.

## iPhone app
The IPA is built by GitHub Actions on a Mac, so you don't need one:
1. Push this repo to GitHub. The **iOS IPA** workflow runs automatically (Actions tab → latest run → **Artifacts → OpenBot-ipa**).
2. Install `OpenBot.ipa` with Sideloadly or AltStore.
3. In the app: **Settings → On-device model → Download** (do it on Wi-Fi before you travel), or **Copy a model from my PC** to pull one out of your Ollama library.
4. To use your PC from the phone: enter the PC address and pairing code shown in the desktop app's Settings. Away from home? Put both devices on [Tailscale](https://tailscale.com).

## How it's built
```
shared/        engine (bots, channels, memory, routines, Auto Review), agent loop, avatars, UI (one responsive app)
desktop/       Electron hub: computers (Windows PowerShell+UIAutomation, Linux xdotool+AT-SPI, remote VMs), ghost-cursor overlay, hub server
extension/     Chrome MV3: page tools + on-page cursor, Google Meet (avatar camera, captions, chat), side panel
ios/           SwiftUI + WKWebView shell, llama.cpp XCFramework, on-device STT/TTS, notifications
computer-agent/  run inside a VM / Windows Sandbox / spare PC
```
Run `bash assets/make-icons.sh` once (renders the PNG/ICO icons from the SVGs), then `bash sync.sh` after editing `shared/`. Dev: `cd desktop && npm install && npm start`.

## Safety
Bots act with *your* accounts and computer. In **Smart** mode (the default) they ask before sending or sharing anything and before any terminal command. Auto Review flags sensitive content. Ghost cursors are always visible, and `Ctrl+Alt+X` stops everything. In meetings, bots announce themselves as AI note-takers by default.

MIT licensed. Inspired by the "AI teammates" idea. Not affiliated with xAI, Cursor or Google.
