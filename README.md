# Desktop Buddy

A Windows desktop companion with a hand-drawn animated robot bear, local productivity tools and optional AI chat. Built with Electron and JavaScript.

## Run from source

Install Node.js 22 or newer, then run these commands from the project folder.

```powershell
npm ci
npm test
npm start
```

Double-click the bear to open the dashboard. Drag to reposition it, click to interact, or use its system tray menu to show, hide and quit. Settings include quiet mode, size, color, optional roaming, wellness reminders and Windows startup.

## Build Windows executables

```powershell
npm run build
```

The NSIS installer and portable executable are written to `dist/`. Building requires internet access to download Electron and packaging tools. The generated binaries are unsigned, so Windows may display a publisher warning. For a faster unpacked build, use `npm run build:dir`.

## AI setup

AI is optional. On first launch the app checks the default Ollama endpoint at `127.0.0.1:11434` and selects the first installed model if available. In Settings, choose a different model or configure OpenAI, Google Gemini, or an OpenAI-compatible endpoint. Save the settings before testing. A connection test sends a short request to the selected provider and may incur charges. Cloud providers receive chat history and explicitly saved memory notes. No models are bundled or downloaded automatically.

If Ollama is missing, Settings links to its Windows installer. Start Ollama and install a model using its own tools, then select Detect Ollama. Offline commands include `add task ...`, `remind me in 20 minutes to ...`, `start focus 25` and `open [shortcut name]` for shortcuts you have added.

## Local data and privacy

The app creates `buddy.db` in Electron's per-user application data directory. It stores settings, tasks, reminders, shortcuts, conversations and manually saved memories in SQLite. API keys are encrypted with Electron safeStorage using Windows credential protection. Personal data and keys are excluded from Git by default. History retention is configurable; history and individual memories can be deleted in the dashboard.

Reminders and focus sessions run while the app is open. Overdue reminders are delivered on the next launch. Quiet mode suppresses spontaneous comments and wellness prompts, while scheduled reminders still run.

## Development

The renderer runs with context isolation and a sandbox. The main process handles storage, provider requests and a limited set of user-initiated actions. AI responses cannot execute commands or open files. Shortcuts must be explicitly added by the user.

Source is MIT licensed. Electron and other dependencies retain their respective licenses.
