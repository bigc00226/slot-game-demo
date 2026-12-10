"use client";

import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { GAME_CONFIG, spinCost } from "@/config/game.config";
import { SITE_CONFIG } from "@/config/site.config";
import { formatCoins } from "@/slot/core/util";
import { assetUrl } from "@/slot/engine/assets";
import { gameRef } from "@/slot/engine/GameController";
import { useGame } from "@/slot/store";

const isTouch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

/** 数字を前の値から数え上げて表示する（React の再描画を使わずに書き換える） */
export function CountUp({ value, duration = 0.45, className }: { value: number; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const cur = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const from = cur.current ?? value;
    const obj = { v: from };
    el.textContent = formatCoins(from);
    const tw = gsap.to(obj, {
      v: value,
      duration: value > from ? duration : 0,
      ease: "power1.out",
      onUpdate: () => {
        cur.current = obj.v;
        el.textContent = formatCoins(obj.v);
      },
      onComplete: () => {
        cur.current = value;
        el.textContent = formatCoins(value);
      },
    });
    return () => {
      tw.kill();
    };
  }, [value, duration]);
  return <span ref={ref} className={className} />;
}

export function Background() {
  return (
    <div className="bg" aria-hidden>
      <picture className="bg__layer bg__layer--base">
        <source media="(max-aspect-ratio: 1/1)" srcSet={assetUrl("bg_portrait")} />
        { }
        <img src={assetUrl("bg_landscape")} alt="" />
      </picture>
      <picture className="bg__layer bg__layer--fs">
        <source media="(max-aspect-ratio: 1/1)" srcSet={assetUrl("bg_fs_portrait")} />
        { }
        <img src={assetUrl("bg_fs_landscape")} alt="" />
      </picture>
      <div className="bg__stars" />
    </div>
  );
}

export function Header() {
  return (
    <header className="header">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="header__logo" src={assetUrl("ui_logo")} alt={GAME_CONFIG.title} draggable={false} />
    </header>
  );
}

function FsHud() {
  const fs = useGame((s) => s.fs)!;
  return (
    <div className="panel panel--fs">
      <div className="panel__eyebrow">FREE SPINS</div>
      <div className="fs-count font-display">
        <span className="fs-count__now">{fs.remaining}</span>
        <span className="fs-count__label">残り</span>
      </div>
      <div className="panel__sub">
        {fs.played} / {fs.awarded} 回目
      </div>
      <div className="panel__divider" />
      <div className="panel__eyebrow">TOTAL WIN</div>
      <CountUp className="fs-total font-display" value={fs.total} duration={0.8} />
    </div>
  );
}

export function SidePanel() {
  const bet = useGame((s) => s.bet);
  const ante = useGame((s) => s.ante);
  const phase = useGame((s) => s.phase);
  const inFs = useGame((s) => !!s.fs);
  const idle = phase === "idle";
  const buyCost = spinCost(bet, false, true);

  if (inFs) {
    return (
      <aside className="side side--left">
        <FsHud />
      </aside>
    );
  }

  return (
    <aside className="side side--left">
      <button
        type="button"
        className={`panel panel--buy ${ante ? "is-disabled" : ""}`}
        disabled={!idle}
        onClick={() => gameRef.current?.openBuy()}
      >
        <span className="panel__eyebrow">BUY FEATURE</span>
        <span className="panel__title">フリースピン購入</span>
        <span className="panel__price font-display">{formatCoins(buyCost)}</span>
      </button>
      <div className={`panel panel--ante ${ante ? "is-on" : ""}`}>
        <span className="panel__eyebrow">BET {formatCoins(spinCost(bet, true, false))}</span>
        <span className="panel__title">当選確率アップ</span>
        <span className="panel__sub">フリースピン当選率 約2倍</span>
        <button
          type="button"
          className="toggle"
          role="switch"
          aria-checked={ante}
          disabled={!idle}
          onClick={() => gameRef.current?.toggleAnte()}
        >
          <span className="toggle__knob" />
          <span className="toggle__text">{ante ? "ON" : "OFF"}</span>
        </button>
      </div>
    </aside>
  );
}

export function InfoPanel() {
  const inFs = useGame((s) => !!s.fs);
  const fsCfg = GAME_CONFIG.freeSpins;
  return (
    <aside className="side side--right">
      <div className="panel panel--hint">
        <div className="hint">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={assetUrl("sym_scatter")} alt="" />
          <p>
            <b>スキャッター</b>
            {inFs ? `${fsCfg.retriggerCount}個で +${fsCfg.retriggerAwarded}回` : `${fsCfg.triggerCount}個以上で フリースピン${fsCfg.awarded}回`}
          </p>
        </div>
        <div className="hint">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={assetUrl("sym_orb_purple")} alt="" />
          <p>
            <b>倍率オーブ</b>
            {inFs ? "フリースピン中は出やすい！" : "連鎖が止まったら獲得に掛け算"}
          </p>
        </div>
        <div className="hint hint--text">
          <p>
            <b>8個以上</b>そろうと消えて、上から補充（連鎖）
          </p>
        </div>
      </div>
    </aside>
  );
}

function WinDisplay() {
  const win = useGame((s) => s.win);
  const waiting = useGame((s) => s.waiting);
  const phase = useGame((s) => s.phase);
  const fs = useGame((s) => s.fs);
  const autoplay = useGame((s) => s.autoplay);

  let body: React.ReactNode;
  if (waiting) {
    body = (
      <span className="win__msg">
        <span className="mini-spinner" /> 通信中…
      </span>
    );
  } else if (win && win.mult && win.label !== "x") {
    body = (
      <span className="win__value font-display">
        {formatCoins(win.base ?? 0)} <span className="win__mult">× {win.mult}</span>
      </span>
    );
  } else if (win && win.amount > 0) {
    body = (
      <>
        <span className="win__label">
          {win.label === "x" && win.mult ? `${formatCoins(win.base ?? 0)} × ${win.mult}` : (win.label ?? "WIN")}
        </span>
        <CountUp className="win__value font-display" value={win.amount} />
      </>
    );
  } else if (fs) {
    body = <span className="win__msg font-display">FREE SPIN {fs.played} / {fs.awarded}</span>;
  } else if (autoplay) {
    body = <span className="win__msg">自動スピン 残り {autoplay.remaining} 回</span>;
  } else if (phase === "idle") {
    body = <span className="win__msg">{isTouch ? "スピンボタンを押してスタート" : "スペースキー長押しでターボスピン"}</span>;
  } else {
    body = <span className="win__msg">GOOD LUCK!</span>;
  }
  return (
    <div id="win-display" className={`win ${win && win.amount > 0 ? "has-win" : ""}`}>
      {body}
    </div>
  );
}

function IconButton({ img, label, onClick, active, className }: { img: string; label: string; onClick: () => void; active?: boolean; className?: string }) {
  return (
    <button type="button" className={`icon-btn ${active ? "is-active" : ""} ${className ?? ""}`} aria-label={label} title={label} onClick={onClick}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={assetUrl(img)} alt="" draggable={false} />
    </button>
  );
}

export function ControlBar() {
  const balance = useGame((s) => s.balance);
  const bet = useGame((s) => s.bet);
  const ante = useGame((s) => s.ante);
  const phase = useGame((s) => s.phase);
  const spinning = useGame((s) => s.spinning);
  const turbo = useGame((s) => s.turbo);
  const sound = useGame((s) => s.sound);
  const autoplay = useGame((s) => s.autoplay);
  const inFs = useGame((s) => !!s.fs);
  const idle = phase === "idle";
  const c = () => gameRef.current;

  return (
    <footer className="bar">
      <div className="sys">
        <IconButton img="ui_menu" label="遊び方・ルール" onClick={() => useGame.setState({ modal: "menu" })} />
        <IconButton img="ui_info" label="配当表" onClick={() => useGame.setState({ modal: "info" })} />
        <IconButton img={sound ? "ui_sound_on" : "ui_sound_off"} label={sound ? "効果音をオフ" : "効果音をオン"} onClick={() => c()?.toggleSound()} />
      </div>
      <div className="money">
        <div className="money__row">
          <span className="money__label">COIN</span>
          <CountUp className="money__value font-display" value={balance} duration={0.6} />
        </div>
        <div className="money__row">
          <span className="money__label">BET</span>
          <span className="money__value font-display">
            {formatCoins(spinCost(bet, ante, false))}
            {ante && <small className="money__ante">確率UP</small>}
          </span>
        </div>
        <span className="money__unit">単位：{SITE_CONFIG.currency.label}（架空）</span>
      </div>
      <WinDisplay />
      <div className="controls">
        <IconButton
          img="ui_auto"
          label={autoplay ? "自動スピンを止める" : "自動スピン"}
          active={!!autoplay}
          className="ctrl-auto"
          onClick={() => (autoplay ? c()?.stopAutoplay() : idle && !inFs && useGame.setState({ modal: "autoplay" }))}
        />
        <button type="button" className="round-btn" aria-label="ベットを下げる" disabled={!idle || inFs} onClick={() => c()?.changeBet(-1)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={assetUrl("ui_minus")} alt="" draggable={false} />
        </button>
        <button
          type="button"
          className={`spin-btn ${spinning ? "is-spinning" : ""} ${autoplay ? "is-auto" : ""}`}
          aria-label="スピン"
          onClick={() => c()?.pressSpin()}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={assetUrl("ui_spin")} alt="" draggable={false} />
          {autoplay && <span className="spin-btn__count font-display">{autoplay.remaining}</span>}
        </button>
        <button type="button" className="round-btn" aria-label="ベットを上げる" disabled={!idle || inFs} onClick={() => c()?.changeBet(1)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={assetUrl("ui_plus")} alt="" draggable={false} />
        </button>
        <IconButton img="ui_turbo" label={turbo ? "ターボをオフ" : "ターボ"} active={turbo} className="ctrl-turbo" onClick={() => c()?.setTurbo(!turbo)} />
      </div>
    </footer>
  );
}
