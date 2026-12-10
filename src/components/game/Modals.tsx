"use client";

import { useState } from "react";
import { GAME_CONFIG, getGridPreset, spinCost, tierLabels } from "@/config/game.config";
import { SITE_CONFIG } from "@/config/site.config";
import { formatCoins } from "@/slot/core/util";
import { assetUrl } from "@/slot/engine/assets";
import { gameRef } from "@/slot/engine/GameController";
import { useGame } from "@/slot/store";

function close() {
  useGame.setState({ modal: null });
}

function Shell({ title, children, wide }: { title: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="modal-back" onClick={close}>
      <div className={`modal ${wide ? "modal--wide" : "modal--small"}`} role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal__close" aria-label="閉じる" onClick={close}>
          ×
        </button>
        <h2 className="modal__title">{title}</h2>
        {children}
      </div>
    </div>
  );
}

function Paytable() {
  const bet = useGame((s) => s.bet);
  const preset = getGridPreset(useGame((s) => s.gridPreset));
  const labels = tierLabels(preset.minCount);
  const regular = GAME_CONFIG.symbols.filter((s) => s.kind === "high" || s.kind === "low");
  return (
    <div className="paytable">
      <p className="modal__text">
        現在のベット <b>{formatCoins(bet)}</b> での配当です（盤面のどこでも同じ図柄が {preset.minCount}個以上で当たり）。
      </p>
      <div className="paytable__grid">
        {regular.map((s) => (
          <div key={s.id} className="pay">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={assetUrl(s.asset)} alt="" />
            <div className="pay__body">
              <b>{s.name}</b>
              {s.pays!.map((x, i) => (
                <span key={i}>
                  <em>{labels[i]}</em>
                  {formatCoins(bet * x)}
                </span>
              ))}
            </div>
          </div>
        ))}
        <div className="pay pay--special">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={assetUrl("sym_scatter")} alt="" />
          <div className="pay__body">
            <b>スキャッター</b>
            {[6, 5, 4].map((n) => (
              <span key={n}>
                <em>{n === 6 ? "6個以上" : `${n}個`}</em>
                {formatCoins(bet * GAME_CONFIG.scatterPays[n])}
              </span>
            ))}
          </div>
        </div>
        <div className="pay pay--special pay--orb">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={assetUrl("sym_orb_gold")} alt="" />
          <div className="pay__body">
            <b>倍率オーブ</b>
            <span>
              ×{GAME_CONFIG.multiplierValues[0]}〜×{GAME_CONFIG.multiplierValues[GAME_CONFIG.multiplierValues.length - 1]}
            </span>
            <span>連鎖が止まった時点の合計を獲得に掛け算</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Rules() {
  const fs = GAME_CONFIG.freeSpins;
  return (
    <div className="rules">
      <h3>基本</h3>
      <ul>
        <li>盤面のどこでも、同じ図柄が8個以上（6×5の場合）そろうと当たりです。ラインはありません。</li>
        <li>当たった図柄は消え、残りの図柄が下に落ちて、上から新しい図柄が補充されます。当たりが続くかぎり連鎖します。</li>
        <li>倍率オーブは、連鎖が止まった時点で盤面にあるものを合計し、そのスピンの獲得に掛けます。</li>
      </ul>
      <h3>フリースピン</h3>
      <ul>
        <li>
          スキャッターが{fs.triggerCount}個以上出ると、フリースピン{fs.awarded}回に突入します。
        </li>
        <li>
          フリースピン中にスキャッターが{fs.retriggerCount}個以上出ると、{fs.retriggerAwarded}回追加されます。倍率オーブも出やすくなります。
        </li>
        <li>「フリースピン購入」で、ベットの{GAME_CONFIG.buyCostX}倍のコインでフリースピンにすぐ突入できます。</li>
        <li>「当選確率アップ」をONにすると、ベットが{GAME_CONFIG.anteCostX}倍になり、フリースピンに当選しやすくなります（ON の間は購入できません）。</li>
      </ul>
      <h3>操作</h3>
      <ul>
        <li>スピン中にスピンボタンや盤面を押すと、演出を早送りします。</li>
        <li>PC ではスペースキーでスピン、長押しでターボスピンになります。</li>
        <li>ターボボタンで、演出の速さを常に上げられます。</li>
      </ul>
      <h3>このプロトタイプについて</h3>
      <ul>
        <li>抽選と残高は「サーバー側」が担当し、画面はサーバーから受け取った1スピン分の全工程（初期盤面・連鎖の各段・倍率・フリースピン）を順に再生しています。今はモックサーバーで動いています。</li>
        <li>ゲーム本体と、サイト固有のAPI連携部分は分けてあり、図柄・背景・映像・接続設定を差し替えて別のサイトに展開できます。</li>
        <li>{SITE_CONFIG.notice}</li>
      </ul>
    </div>
  );
}

function InfoModal({ initial }: { initial: "rules" | "paytable" }) {
  const [tab, setTab] = useState(initial);
  return (
    <Shell title="遊び方・配当表" wide>
      <div className="tabs">
        <button type="button" className={tab === "paytable" ? "is-active" : ""} onClick={() => setTab("paytable")}>
          配当表
        </button>
        <button type="button" className={tab === "rules" ? "is-active" : ""} onClick={() => setTab("rules")}>
          遊び方・ルール
        </button>
      </div>
      <div className="modal__scroll">{tab === "paytable" ? <Paytable /> : <Rules />}</div>
    </Shell>
  );
}

function BuyModal() {
  const bet = useGame((s) => s.bet);
  const balance = useGame((s) => s.balance);
  const cost = spinCost(bet, false, true);
  const enough = balance >= cost;
  return (
    <Shell title="フリースピン購入">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="buy__img" src={assetUrl("sym_scatter")} alt="" />
      <p className="modal__text center">
        <b className="font-display buy__price">{formatCoins(cost)}</b>
        <br />
        コインで、フリースピン{GAME_CONFIG.freeSpins.awarded}回にすぐ突入します。
      </p>
      {!enough && <p className="modal__warn">コインが足りません</p>}
      <div className="modal__actions">
        <button type="button" className="btn btn--ghost" onClick={close}>
          やめる
        </button>
        <button type="button" className="btn btn--primary" disabled={!enough} onClick={() => gameRef.current?.confirmBuy()}>
          購入する
        </button>
      </div>
    </Shell>
  );
}

function AutoplayModal() {
  const [count, setCount] = useState(25);
  const [stopOnFeature, setStop] = useState(true);
  return (
    <Shell title="自動スピン">
      <p className="modal__text">回数を選んでください。スピンボタンを押すといつでも止められます。</p>
      <div className="choices">
        {[10, 25, 50, 100].map((n) => (
          <button key={n} type="button" className={count === n ? "is-active" : ""} onClick={() => setCount(n)}>
            {n}回
          </button>
        ))}
      </div>
      <label className="check">
        <input type="checkbox" checked={stopOnFeature} onChange={(e) => setStop(e.target.checked)} />
        フリースピンに当選したら止める
      </label>
      <div className="modal__actions">
        <button type="button" className="btn btn--ghost" onClick={close}>
          やめる
        </button>
        <button type="button" className="btn btn--primary" onClick={() => gameRef.current?.startAutoplay(count, stopOnFeature)}>
          開始
        </button>
      </div>
    </Shell>
  );
}

export function Modals() {
  const modal = useGame((s) => s.modal);
  if (modal === "info") return <InfoModal initial="paytable" />;
  if (modal === "menu") return <InfoModal initial="rules" />;
  if (modal === "buy") return <BuyModal />;
  if (modal === "autoplay") return <AutoplayModal />;
  return null;
}
