# 🧸 Mochi — Your Little Desktop Companion

> A tiny companion with a big personality. 💙

Mochi is an AI-powered desktop companion designed to make your everyday computer experience more interactive, productive, and fun.

Imagine a cute little character living on your desktop — helping you with tasks, keeping you company, reminding you of important things, celebrating your achievements, and occasionally getting annoyed when you procrastinate.

Mochi isn't just another AI assistant. It's your little buddy with emotions, expressions, and an attitude of its own.

---

## ✨ Features

### 🤖 AI-Powered Assistant
- Helps with everyday tasks and questions.
- Assists with coding, studying, and problem-solving.
- Provides contextual suggestions and support.

### 🧸 Interactive Desktop Companion
- Lives on your desktop as a floating character.
- Stays accessible while you use other applications.
- Features an expressive face and animated reactions.

### 💙 Emotions & Personality
- Gets happy when you accomplish something.
- Gets annoyed when you ignore your tasks.
- Sleeps when you're inactive.
- Celebrates your achievements.
- Reacts differently depending on interactions.

### ⏰ Productivity & Reminders
- Reminds you about pending tasks.
- Encourages you to stay focused.
- Helps organize your daily activities.
- Occasionally interrupts your procrastination sessions!

### 🎭 A Living Personality
Mochi isn't designed to behave like a conventional assistant. It should feel like a character with its own moods, reactions, and playful personality.

---

## 🎯 Our Vision

To build a desktop companion that makes technology feel more personal.

We envision a future where your computer isn't just a workspace but a place where a little AI friend accompanies you throughout the day.

Someone who helps you work, keeps you company, celebrates your wins, and scolds you when you spend three hours doing absolutely nothing productive.

---

## 🛠️ Tech Stack

- **Desktop framework:** Electron (context isolation & sandboxed renderer)
- **Language & UI:** JavaScript, HTML, CSS
- **Local storage:** SQLite (`buddy.db` in Electron's per-user app data directory)
- **Credential storage:** Electron `safeStorage` (Windows credential protection)
- **AI providers (optional):** Ollama (`127.0.0.1:11434`), OpenAI, Google Gemini, or any OpenAI-compatible endpoint
- **Packaging:** `electron-builder` (Windows NSIS installer & portable `.exe`)
- **Testing:** Node.js built-in test runner (`node --test`)

---

## 🚀 Run From Source

Install Node.js 22 or newer, then run these commands from the project folder:

```powershell
npm ci
npm test
npm start
```

Double-click the bear to open the dashboard. Drag to reposition it, click to interact, or use its system tray menu to show, hide, and quit. Settings include quiet mode, size, color, optional roaming, wellness reminders, and Windows startup.

## 📦 Build Windows Executables

```powershell
npm run build
```

The NSIS installer and portable executable are written to `dist/`. Building requires internet access to download Electron and packaging tools. The generated binaries are unsigned, so Windows may display a publisher warning. For a faster unpacked build, use `npm run build:dir`.

---

## 🤖 AI Setup

AI is optional. On first launch the app checks the default Ollama endpoint at `127.0.0.1:11434` and selects the first installed model if available. In Settings, choose a different model or configure OpenAI, Google Gemini, or an OpenAI-compatible endpoint. Save the settings before testing. A connection test sends a short request to the selected provider and may incur charges. Cloud providers receive chat history and explicitly saved memory notes. No models are bundled or downloaded automatically.

Offline commands include:
- `add task ...`
- `remind me in 20 minutes to ...`
- `start focus 25`
- `open [shortcut name]` (for shortcuts you have added)

## 🔒 Local Data & Privacy

The app creates `buddy.db` in Electron's per-user application data directory to store settings, tasks, reminders, shortcuts, conversations, and manually saved memories. API keys are encrypted with Electron `safeStorage` using Windows credential protection. Personal data and keys are excluded from Git by default. History retention is configurable, and history and individual memories can be deleted in the dashboard.

To use a different data directory, set `DESKTOP_BUDDY_DATA_DIR` before launching the app. That directory contains private data and should stay outside the repository.

Reminders and focus sessions run while the app is open. Overdue reminders are delivered on the next launch. Quiet mode suppresses spontaneous comments and wellness prompts, while scheduled reminders still run.

The renderer runs with context isolation and a sandbox. The main process handles storage, provider requests, and a limited set of user-initiated actions. AI responses cannot execute commands or open files.

---

## 🚧 Development Status

Mochi is currently under development.

Planned improvements include:
- More character expressions and animations.
- Smarter AI interactions.
- Context-aware assistance.
- Personalized moods and personality.
- Desktop activity awareness.
- Customizable characters and appearances.

---

## 💡 The Idea

What if your AI assistant wasn't just a chatbot you opened whenever you needed something?

What if it was always there, sitting quietly in the corner of your screen, waiting to help — or occasionally bothering you because you've been watching YouTube for too long?

That's Mochi. 🧸

---

## ❤️ Made With Love

Built with the idea of making everyday computing a little less lonely and a lot more fun.

**Mochi — Your Little Desktop Companion.** 💙

Licensed under the [MIT License](LICENSE).
