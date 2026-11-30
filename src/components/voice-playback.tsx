"use client";

import { useEffect } from "react";

type VoiceLanguage = "pcm" | "yo" | "en";
type TtsResponse = { audioUrl?: string; error?: { message?: string } };
const MAX_SPOKEN_CHARS = 95;
const TTS_CONCURRENCY = 3;

function inferLanguage(text: string): VoiceLanguage {
  const lower = ` ${text.toLowerCase()} `;
  if (/[ẹọṣàáèéìíòóùú]/i.test(text)) return "yo";
  const pidgin = [" na ", " dey ", " wetin ", " abeg ", " no go ", " fit ", " wey ", " una ", " dem ", " am ", " e go ", " e no ", " no be ", " sabi ", " don "];
  return pidgin.some((token) => lower.includes(token)) ? "pcm" : "en";
}

function selectedLanguage(card: HTMLElement, text: string): VoiceLanguage {
  const style = card.dataset.outputStyle;
  if (style === "pcm_en") return "pcm";
  if (style === "yo_en") return "yo";
  if (["simple_en", "clear_en", "academic_en", "professional_en"].includes(style || "")) return "en";
  return inferLanguage(text);
}

function cleanForSpeech(text: string) {
  return text.replace(/\*\*/g, "").replace(/^[#>-]+\s*/gm, "").replace(/^\s*\d+[.)]\s*/gm, "").replace(/\s+/g, " ").trim();
}

function splitForSpeech(text: string) {
  const clean = cleanForSpeech(text);
  if (!clean) return [];
  const chunks: string[] = [];
  let remaining = clean;
  while (remaining.length > MAX_SPOKEN_CHARS) {
    const candidate = remaining.slice(0, MAX_SPOKEN_CHARS + 1);
    const punctuationBreak = Math.max(candidate.lastIndexOf(". "), candidate.lastIndexOf("? "), candidate.lastIndexOf("! "), candidate.lastIndexOf("; "), candidate.lastIndexOf(", "));
    const wordBreak = candidate.lastIndexOf(" ");
    const breakAt = punctuationBreak >= 45 ? punctuationBreak + 1 : wordBreak >= 45 ? wordBreak : MAX_SPOKEN_CHARS;
    const chunk = remaining.slice(0, breakAt).trim();
    if (chunk) chunks.push(chunk);
    remaining = remaining.slice(breakAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function requestNativeVoice(text: string, language: VoiceLanguage) {
  const response = await fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, language }), cache: "no-store" });
  const payload = (await response.json()) as TtsResponse;
  if (!response.ok || !payload.audioUrl) throw new Error(payload.error?.message || "Voice generation failed");
  return payload.audioUrl;
}

async function requestNativeVoiceWithRetry(text: string, language: VoiceLanguage) {
  try { return await requestNativeVoice(text, language); }
  catch {
    await new Promise((resolve) => setTimeout(resolve, 350));
    return requestNativeVoice(text, language);
  }
}

async function playAudio(audio: HTMLAudioElement, url: string, setCancel: (cancel: (() => void) | null) => void) {
  let settled = false;
  let rejectPlayback: (error: Error) => void = () => undefined;
  const ended = new Promise<void>((resolve, reject) => {
    rejectPlayback = reject;
    audio.onended = () => {
      if (settled) return;
      settled = true;
      audio.onended = null;
      audio.onerror = null;
      setCancel(null);
      resolve();
    };
    audio.onerror = () => {
      if (settled) return;
      settled = true;
      audio.onended = null;
      audio.onerror = null;
      setCancel(null);
      reject(new Error("This audio segment could not be played."));
    };
  });
  setCancel(() => {
    if (settled) return;
    settled = true;
    audio.onended = null;
    audio.onerror = null;
    rejectPlayback(new Error("Playback stopped"));
  });
  audio.src = url;
  audio.load();
  try {
    await audio.play();
    await ended;
  } catch (error) {
    if (!settled) {
      settled = true;
      audio.onended = null;
      audio.onerror = null;
      setCancel(null);
    }
    throw error instanceof Error ? error : new Error("Playback could not start.");
  }
}

export function VoicePlayback() {
  useEffect(() => {
    let activeAudio: HTMLAudioElement | null = null;
    let activeButton: HTMLButtonElement | null = null;
    let attachedCard: HTMLElement | null = null;
    let disposed = false;
    let playbackRun = 0;
    let isVoiceActive = false;
    let cancelPlayback: (() => void) | null = null;

    const stop = () => {
      playbackRun += 1;
      isVoiceActive = false;
      cancelPlayback?.();
      cancelPlayback = null;
      if (activeAudio) { activeAudio.pause(); activeAudio.removeAttribute("src"); activeAudio.load(); }
      activeAudio = null;
    };

    const attach = () => {
      const card = document.querySelector<HTMLElement>(".result-card");
      if (!card || (activeButton?.isConnected && attachedCard === card)) return;
      stop();
      activeButton?.remove();

      const fullText = card.innerText.trim();
      const chunks = splitForSpeech(fullText);
      if (!chunks.length) return;
      const language = selectedLanguage(card, fullText);
      const name = language === "yo" ? "Yorùbá" : language === "pcm" ? "Pidgin" : "English";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button button-secondary";
      button.style.marginTop = "12px";
      button.textContent = `▶ Listen in ${name}`;
      card.insertAdjacentElement("afterend", button);
      activeButton = button;
      attachedCard = card;

      button.addEventListener("click", async () => {
        if (isVoiceActive) {
          stop();
          button.textContent = `▶ Listen in ${name}`;
          button.disabled = false;
          return;
        }

        const run = ++playbackRun;
        isVoiceActive = true;
        button.disabled = true;
        button.textContent = `Preparing ${name} voice…`;

        const audio = new Audio();
        activeAudio = audio;
        audio.preload = "auto";
        const pending = new Map<number, Promise<string>>();
        const launch = (index: number) => {
          const task = requestNativeVoiceWithRetry(chunks[index], language);
          // Attach a rejection handler immediately; the ordered consumer below still
          // receives the original rejection when it reaches this segment.
          void task.catch(() => undefined);
          pending.set(index, task);
        };

        try {
          // Generate a small rolling window. Start speaking as soon as segment one
          // is ready; later segments continue generating while the current one plays.
          for (let i = 0; i < Math.min(TTS_CONCURRENCY, chunks.length); i += 1) launch(i);

          for (let index = 0; index < chunks.length; index += 1) {
            const task = pending.get(index);
            if (!task) throw new Error("A voice segment was not queued.");
            const url = await task;
            if (disposed || run !== playbackRun) return;

            const nextIndex = index + TTS_CONCURRENCY;
            if (nextIndex < chunks.length) launch(nextIndex);

            button.disabled = false;
            button.textContent = `■ Playing ${name} · ${index + 1}/${chunks.length}`;
            await playAudio(audio, url, (cancel) => { cancelPlayback = cancel; });
            pending.delete(index);
            if (disposed || run !== playbackRun) return;
          }

          activeAudio = null;
          isVoiceActive = false;
          button.disabled = false;
          button.textContent = `▶ Listen in ${name}`;
        } catch (error) {
          if (disposed || run !== playbackRun || !button.isConnected) return;
          stop();
          button.disabled = false;
          button.textContent = `Voice unavailable · retry`;
          button.title = error instanceof Error ? error.message : "Voice unavailable";
        }
      });
    };

    const observer = new MutationObserver(attach);
    observer.observe(document.body, { childList: true, subtree: true });
    attach();
    return () => { disposed = true; observer.disconnect(); stop(); activeButton?.remove(); };
  }, []);

  return null;
}
