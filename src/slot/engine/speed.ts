import gsap from "gsap";

/**
 * 演出全体の速さ（ターボ・早送り）を変える。
 *
 * gsap.globalTimeline.timeScale() をそのまま変えると、GSAP は全体の時計の基準点を
 * 合わせ直さないため、時計が「経過時間 × 新しい速さ」に飛ぶ（速くすると先へ、遅くすると後ろへ）。
 * 後ろへ飛ぶと、その時点で動いている演出が、時計が追いつくまで止まってしまう
 * （プレイ時間が長いほど長く止まる）。
 * ここでは速さを変えた直後に基準点（_start）を置き直し、時計を連続させる。
 */
type RootInternals = { _start: number };

export function setGlobalSpeed(speed: number) {
  const root = gsap.globalTimeline;
  const prev = root.timeScale();
  if (prev === speed) return;
  const internals = root as unknown as RootInternals;
  const tickerTime = gsap.ticker.time;
  // 全体の時計の今の値（GSAP 内部の updateRoot と同じ計算）
  const now = (tickerTime - internals._start) * prev;
  root.timeScale(speed);
  internals._start = tickerTime - now / speed;
}
