import { WordTiming } from './penicillinData';
import { SubtitleCaseMode, SubtitleDisplayMode } from './directorStore';
import { StudioSceneBeat } from './studioTypes';

export interface SubtitleToken {
  text: string;
  emphasis: boolean;
}

export interface ActiveSubtitleCue {
  key: string;
  start: number;
  end: number;
  tokens: SubtitleToken[];
  hasEmphasis: boolean;
}

function formatTokenText(word: string, caseMode: SubtitleCaseMode): string {
  return caseMode === 'uppercase' ? word.toUpperCase() : word;
}

function buildChunks(
  timings: WordTiming[],
  maxWords: number,
  maxChars: number,
): { start: number; end: number; words: WordTiming[] }[] {
  const chunks: { start: number; end: number; words: WordTiming[] }[] = [];
  let current: WordTiming[] = [];
  let charCount = 0;

  const flush = () => {
    if (current.length === 0) return;
    chunks.push({
      start: current[0].start,
      end: current[current.length - 1].end,
      words: current,
    });
    current = [];
    charCount = 0;
  };

  for (let i = 0; i < timings.length; i++) {
    const w = timings[i];
    const prev = current[current.length - 1];
    const sceneChanged = prev && prev.sceneId !== w.sceneId;
    const tooLong =
      current.length >= maxWords ||
      (current.length > 0 && charCount + w.word.length + 1 > maxChars);

    if (sceneChanged || tooLong) {
      flush();
    }
    current.push(w);
    charCount += w.word.length + 1;
  }
  flush();
  return chunks;
}

export function getActiveSubtitleCue(
  scenes: StudioSceneBeat[],
  wordTimings: WordTiming[],
  t: number,
  mode: SubtitleDisplayMode,
  caseMode: SubtitleCaseMode,
  includePausedFallback = false,
): ActiveSubtitleCue | null {
  if (mode === 'sentence') {
    const activeScene =
      scenes.find((sc) => t >= sc.start && t < sc.end) ??
      (includePausedFallback ? scenes[0] : undefined);
    if (!activeScene || !activeScene.phrase.trim()) return null;

    const emphSet = (activeScene.emphasisWords ?? []).map((e) => e.toLowerCase());
    const words = activeScene.phrase.trim().split(/\s+/).filter(Boolean);
    const tokens = words.map((word) => ({
      text: formatTokenText(word, caseMode),
      emphasis: emphSet.some((e) => word.toLowerCase().includes(e)),
    }));
    return {
      key: `scene-${activeScene.id}-${mode}`,
      start: activeScene.start,
      end: activeScene.end,
      tokens,
      hasEmphasis: tokens.some((tk) => tk.emphasis),
    };
  }

  if (mode === 'phrase_2' || mode === 'phrase_4') {
    const chunks =
      mode === 'phrase_2'
        ? buildChunks(wordTimings, 3, 19)
        : buildChunks(wordTimings, 5, 32);
    let found = chunks.find((c) => t >= c.start && t < c.end);
    if (!found && includePausedFallback) {
      const activeScene = scenes.find((sc) => t >= sc.start && t < sc.end) ?? scenes[0];
      found =
        chunks.find((c) => c.words[0]?.sceneId === activeScene?.id) ?? chunks[0];
    }
    if (!found) return null;
    const tokens = found.words.map((w) => ({
      text: formatTokenText(w.word, caseMode),
      emphasis: Boolean(w.emphasis),
    }));
    return {
      key: `${found.start}-${tokens.map((x) => x.text).join('_')}`,
      start: found.start,
      end: found.end,
      tokens,
      hasEmphasis: tokens.some((tk) => tk.emphasis),
    };
  }

  // Default: 'word'
  let word = wordTimings.find((w) => t >= w.start && t < w.end) ?? null;
  if (!word && includePausedFallback) {
    const activeScene = scenes.find((sc) => t >= sc.start && t < sc.end) ?? scenes[0];
    word =
      wordTimings.find((w) => w.sceneId === activeScene?.id) ??
      wordTimings[0] ??
      null;
  }
  if (!word) return null;
  return {
    key: `${word.start}-${word.word}`,
    start: word.start,
    end: word.end,
    tokens: [
      {
        text: formatTokenText(word.word, caseMode),
        emphasis: Boolean(word.emphasis),
      },
    ],
    hasEmphasis: Boolean(word.emphasis),
  };
}
