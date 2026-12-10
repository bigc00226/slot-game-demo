"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { GAME_CONFIG } from "@/config/game.config";
import { SITE_CONFIG } from "@/config/site.config";
import { formatCoins } from "@/slot/core/util";
import { assetUrl, resolveVideo } from "@/slot/engine/assets";
import { gameRef } from "@/slot/engine/GameController";
import { useGame, type OverlayState } from "@/slot/store";

/* ------------------------------------------------------------------ */
/* スタート画面                                                         */
/* ------------------------------------------------------------------ */

export function StartScreen() {
  const phase = useGame((s) => s.phase);
  const progress = useGame((s) => s.loadProgress);
  const loadError = useGame((s) => s.loadError);
  if (phase !== "loading" && phase !== "start") return null;
  const ready = phase === "start";

  const start = () => {
    if (!ready) return;
    unlockVideo();
    gameRef.current?.start();
  };

  return (
    <div className={`start ${ready ? "is-ready" : ""}`} onClick={start}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="start__logo" src={assetUrl("ui_logo")} alt={GAME_CONFIG.title} />
      <p className="start__sub">{GAME_CONFIG.subtitle}・プロトタイプ</p>
      <ul className="start__features">
        <li>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={assetUrl("sym_ruby")} alt="" />
          <span>
            <b>8個以上で当たり</b>
            そろった図柄が消えて、上から補充されて連鎖
          </span>
        </li>
        <li>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={assetUrl("sym_orb_gold")} alt="" />
          <span>
            <b>倍率オーブ</b>
            連鎖が止まったら、盤面の倍率を合計して掛け算
          </span>
        </li>
        <li>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={assetUrl("sym_scatter")} alt="" />
          <span>
            <b>フリースピン</b>
            スキャッター4個以上で10回。オーブが出やすくなる
          </span>
        </li>
      </ul>
      {loadError ? (
        <p className="start__error">読み込みに失敗しました：{loadError}</p>
      ) : ready ? (
        <button type="button" className="start__btn font-display">
          TAP TO START
        </button>
      ) : (
        <div className="start__progress">
          <div className="start__bar" style={{ width: `${Math.round(progress * 100)}%` }} />
          <span>素材を読み込み中… {Math.round(progress * 100)}%</span>
        </div>
      )}
      <p className="start__notice">
        {SITE_CONFIG.notice}
        <br />
        図柄・背景・映像・効果音は仮の素材です。{SITE_CONFIG.showDevTools && "画面右上の「演出確認」から当たり演出をすぐに確かめられます。"}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 映像（支給映像の再生）                                                */
/* ------------------------------------------------------------------ */

const videoEl: { current: HTMLVideoElement | null } = { current: null };

/** スタートのタップ中に一度再生しておくと、iPhone でも後から音つきで再生できる */
function unlockVideo() {
  const el = videoEl.current;
  const src = resolveVideo("fs_intro") ?? resolveVideo("big_win");
  if (!el || !src) return;
  el.src = src;
  el.muted = false;
  el.volume = 0;
  el.play()
    .then(() => {
      el.pause();
      el.currentTime = 0;
      el.volume = 1;
    })
    .catch(() => {
      el.volume = 1;
    });
}

export function VideoLayer() {
  const video = useGame((s) => s.video);
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    videoEl.current = ref.current;
    return () => {
      videoEl.current = null;
    };
  }, []);

  useEffect(() => {
    const el = ref.current;
    const ctrl = gameRef.current;
    if (!video || !ctrl) {
      el?.pause();
      return;
    }
    const done = () => ctrl.videoDone(video.id);
    const off = ctrl.onSkip(done);
    if (!video.src || !el) {
      const t = setTimeout(done, 1900);
      return () => {
        clearTimeout(t);
        off();
      };
    }
    el.src = video.src;
    el.currentTime = 0;
    el.volume = 1;
    el.muted = !useGame.getState().sound;
    el.onended = done;
    el.onerror = done;
    el.play().catch(() => {
      el.muted = true;
      el.play().catch(done);
    });
    const safety = setTimeout(done, 20000);
    return () => {
      clearTimeout(safety);
      off();
      el.onended = null;
      el.onerror = null;
      el.pause();
    };
  }, [video]);

  return (
    <div className={`video-layer ${video ? "is-on" : ""}`} onClick={() => video && gameRef.current?.videoDone(video.id)}>
      <video ref={ref} playsInline preload="auto" className={video?.src ? "" : "is-hidden"} />
      {video && !video.src && (
        <div className="video-slot">
          <div className="video-slot__play">▶</div>
          <p className="video-slot__title">支給映像の差し込み位置</p>
          <p className="video-slot__name">
            {video.label}（{video.key}.mp4）
          </p>
          <p className="video-slot__note">映像が届いたら game.config.ts の videos に指定するだけで再生されます</p>
        </div>
      )}
      {video && <span className="video-layer__skip">タップでスキップ</span>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 当たり演出のオーバーレイ                                              */
/* ------------------------------------------------------------------ */

function Sparkles({ n = 26 }: { n?: number }) {
  return (
    <div className="sparkles" aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <span
          key={i}
          style={{
            left: `${(i * 37) % 100}%`,
            animationDelay: `${((i * 53) % 100) / 40}s`,
            animationDuration: `${2.2 + ((i * 29) % 10) / 6}s`,
            ["--s" as string]: `${0.5 + ((i * 17) % 10) / 9}`,
          }}
        />
      ))}
    </div>
  );
}

function BigWinOverlay({ o }: { o: Extract<OverlayState, { kind: "bigwin" }> }) {
  const numRef = useRef<HTMLDivElement>(null);
  const bannerRef = useRef<HTMLImageElement>(null);
  const tiers = GAME_CONFIG.winTiers.filter((t) => o.amount / o.bet >= t.minX);
  const [tierIdx, setTierIdx] = useState(0);
  const tier = tiers[Math.min(tierIdx, tiers.length - 1)] ?? GAME_CONFIG.winTiers[0];

  useEffect(() => {
    const ctrl = gameRef.current;
    const final = tiers[tiers.length - 1] ?? GAME_CONFIG.winTiers[0];
    const dur = final.seconds;
    const obj = { v: 0 };
    let idx = 0;
    let counting = true;
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      ctrl?.overlayDone(o.id);
    };
    const tl = gsap.timeline();
    tl.to(obj, {
      v: o.amount,
      duration: dur,
      ease: "power1.inOut",
      onUpdate: () => {
        if (numRef.current) numRef.current.textContent = formatCoins(obj.v);
        const x = obj.v / o.bet;
        let n = 0;
        tiers.forEach((t, i) => {
          if (x >= t.minX) n = i;
        });
        if (n !== idx) {
          idx = n;
          setTierIdx(n);
          if (bannerRef.current) gsap.fromTo(bannerRef.current, { scale: 1.35 }, { scale: 1, duration: 0.4, ease: "back.out(2)" });
        }
        ctrl?.sound.play("tick");
      },
    });
    tl.call(() => {
      counting = false;
      if (numRef.current) gsap.fromTo(numRef.current, { scale: 1.2 }, { scale: 1, duration: 0.4, ease: "back.out(3)" });
    });
    tl.to({}, { duration: 1.8 });
    tl.call(close);
    const skip = () => {
      if (counting) tl.seek(dur + 0.001);
      else close();
    };
    const off = ctrl?.onSkip(skip);
    const el = numRef.current?.closest(".ov") as HTMLElement | null;
    const onClick = () => skip();
    el?.addEventListener("click", onClick);
    return () => {
      tl.kill();
      off?.();
      el?.removeEventListener("click", onClick);
    };
    // o は id ごとに新しいコンポーネントとして描画するので、依存は o だけでよい
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o]);

  return (
    <div className={`ov ov--bigwin ov--${tier.id}`}>
      <div className="ov__rays" />
      <Sparkles />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={bannerRef} className="ov__banner" src={assetUrl(tier.asset)} alt={tier.label} />
      <div ref={numRef} className="ov__amount font-display">
        0
      </div>
      <p className="ov__hint">タップでスキップ</p>
    </div>
  );
}

function FeatureOverlay({ o }: { o: Exclude<OverlayState, { kind: "bigwin" }> }) {
  const numRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const ctrl = gameRef.current;
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      ctrl?.overlayDone(o.id);
    };
    const auto = useGame.getState().autoplay ? 0.6 : 1;
    const tl = gsap.timeline();
    let countEnd = 0;
    if (o.kind === "fsSummary") {
      const obj = { v: 0 };
      countEnd = 2.2;
      tl.to(obj, {
        v: o.amount,
        duration: countEnd,
        ease: "power1.out",
        onUpdate: () => {
          if (numRef.current) numRef.current.textContent = formatCoins(obj.v);
          ctrl?.sound.play("tick");
        },
      });
      tl.to({}, { duration: 2.2 * auto });
    } else {
      tl.to({}, { duration: (o.kind === "fsIntro" ? 2.8 : 1.7) * auto });
    }
    tl.call(close);
    const skip = () => {
      if (countEnd && tl.time() < countEnd) tl.seek(countEnd);
      else close();
    };
    const off = ctrl?.onSkip(skip);
    const el = document.querySelector(`[data-ov="${o.id}"]`);
    el?.addEventListener("click", skip);
    return () => {
      tl.kill();
      off?.();
      el?.removeEventListener("click", skip);
    };
  }, [o]);

  if (o.kind === "fsIntro") {
    return (
      <div className="ov ov--feature" data-ov={o.id}>
        <div className="ov__rays" />
        <Sparkles n={30} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="ov__banner" src={assetUrl("fx_banner_freespins")} alt="FREE SPINS" />
        <div className="ov__count font-display">
          {o.count}
          <small>回</small>
        </div>
        <p className="ov__text">倍率オーブが出やすくなります</p>
        <p className="ov__hint">タップでスタート</p>
      </div>
    );
  }
  if (o.kind === "fsRetrigger") {
    return (
      <div className="ov ov--retrigger" data-ov={o.id}>
        <div className="ov__card">
          <p className="ov__eyebrow font-display">RETRIGGER!</p>
          <div className="ov__count font-display">+{o.count}回</div>
          <p className="ov__text">フリースピン追加</p>
        </div>
      </div>
    );
  }
  return (
    <div className="ov ov--feature" data-ov={o.id}>
      <div className="ov__rays" />
      <Sparkles n={30} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="ov__banner" src={assetUrl("fx_banner_totalwin")} alt="TOTAL WIN" />
      <div ref={numRef} className="ov__amount font-display">
        0
      </div>
      <p className="ov__text">フリースピン {o.spins}回 の合計</p>
      <p className="ov__hint">タップで閉じる</p>
    </div>
  );
}

export function Overlays() {
  const o = useGame((s) => s.overlay);
  if (!o) return null;
  if (o.kind === "bigwin") return <BigWinOverlay key={o.id} o={o} />;
  return <FeatureOverlay key={o.id} o={o} />;
}

/* ------------------------------------------------------------------ */
/* 通信エラー・トースト                                                  */
/* ------------------------------------------------------------------ */

export function ErrorDialog() {
  const err = useGame((s) => s.error);
  const showNote = SITE_CONFIG.showDevTools;
  if (!err) return null;
  return (
    <div className="modal-back is-top">
      <div className="modal modal--small" role="alertdialog" aria-labelledby="err-title">
        <h2 id="err-title" className="modal__title">
          {err.title}
        </h2>
        <p className="modal__text">{err.message}</p>
        {showNote && err.note && <p className="modal__note">開発メモ：{err.note}</p>}
        <div className="modal__actions">
          {err.retryable ? (
            <>
              <button type="button" className="btn btn--ghost" onClick={() => gameRef.current?.resolveError(err.id, false)}>
                やめる
              </button>
              <button type="button" className="btn btn--primary" onClick={() => gameRef.current?.resolveError(err.id, true)}>
                再接続する
              </button>
            </>
          ) : (
            <button type="button" className="btn btn--primary" onClick={() => gameRef.current?.resolveError(err.id, false)}>
              閉じる
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function Toast() {
  const toast = useGame((s) => s.toast);
  if (!toast) return null;
  return (
    <div key={toast.id} className="toast" role="status">
      {toast.text}
    </div>
  );
}
