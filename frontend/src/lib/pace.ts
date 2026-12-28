/**
 * Narration pace that follows the tone of a page: calm, sad or reflective passages are
 * read a little slower, action and excitement a little faster. Applied as the audio's
 * playback rate (pitch is preserved), so the ink timings stay in step.
 */

const CALM = /\b(slow(ly)?|quiet(ly)?|soft(ly)?|gentle|gently|still|sleep(ing|s)?|slept|dream\w*|whisper\w*|night|moon|calm|peace\w*|breath\w*|silen\w*|hush\w*|linger\w*)\b/g;
const SAD = /\b(tears?|wept|weep\w*|cr(y|ied)|alone|lonely|lost|grief|griev\w*|died|death|dead|sorrow\w*|mourn\w*|ill|goodbye|farewell)\b/g;
const FAST = /\b(run|ran|running|rush\w*|sudden(ly)?|shout\w*|scream\w*|chase\w*|crash\w*|fight\w*|quick(ly)?|hurr(y|ied)|burst|storm\w*|dash\w*|leap\w*|race[sd]?|grab\w*|exploded?|thunder\w*)\b/g;

export type Pace = { rate: number; label: "Unhurried" | "Natural" | "Lively" };

export function paceFor(text: string): Pace {
  const lower = text.toLowerCase();
  const words = lower.split(/\s+/).filter(Boolean).length || 1;
  const sentences = text.split(/[.!?]+/).filter((s) => s.trim()).length || 1;
  const avg = words / sentences;
  const per100 = (re: RegExp) => ((lower.match(re) ?? []).length / words) * 100;
  const exclaim = (text.match(/!/g) ?? []).length;

  let rate = 1;
  rate += 0.025 * per100(FAST) - 0.02 * per100(CALM) - 0.025 * per100(SAD);
  rate += exclaim * 0.01;
  if (avg < 10) rate += 0.03; // short, punchy sentences
  if (avg > 22) rate -= 0.03; // long, flowing ones
  rate = Math.min(1.12, Math.max(0.88, Math.round(rate * 100) / 100));
  return { rate, label: rate < 0.97 ? "Unhurried" : rate > 1.03 ? "Lively" : "Natural" };
}
