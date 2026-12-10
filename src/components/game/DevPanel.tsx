"use client";

import { useState } from "react";
import { GAME_CONFIG } from "@/config/game.config";
import { SCENARIOS } from "@/slot/core/scenarios";
import type { SpinResponse } from "@/slot/core/types";
import { formatCoins } from "@/slot/core/util";
import { gameRef } from "@/slot/engine/GameController";
import { setDev, useGame } from "@/slot/store";

type Tab = "effects" | "network" | "board" | "data" | "log";

function summarize(r: SpinResponse) {
  const rows: [string, string][] = [
    ["roundId", r.roundId],
    ["引き落とし", `${formatCoins(r.cost)}（ベット ${formatCoins(r.bet)}）`],
    ["残高", `${formatCoins(r.balanceBefore)} → ${formatCoins(r.balanceAfter)}`],
    ["連鎖", `${r.base.steps.length}段（配当 ${formatCoins(r.base.tumbleWin)}）`],
    ["倍率オーブ", r.base.multipliers.length ? `${r.base.multipliers.map((m) => `×${m.value}`).join(" + ")} = ×${r.base.multiplierTotal}` : "なし"],
    ["スキャッター", `${r.base.scatterCount}個`],
    ["フリースピン", r.freeSpins ? `${r.freeSpins.spins.length}回（獲得 ${formatCoins(r.freeSpins.totalWin)}）` : "なし"],
    ["獲得合計", formatCoins(r.totalWin)],
    ["再送への応答", r.replayed ? "はい（同じ結果）" : "いいえ"],
  ];
  return rows;
}

export function DevPanel() {
  const open = useGame((s) => s.devOpen);
  const dev = useGame((s) => s.dev);
  const phase = useGame((s) => s.phase);
  const gridPreset = useGame((s) => s.gridPreset);
  const [tab, setTab] = useState<Tab>("effects");
  const [copied, setCopied] = useState(false);
  const idle = phase === "idle";
  const c = () => gameRef.current;

  const json = dev.lastResponse ? JSON.stringify(dev.lastResponse, null, 2) : "";

  return (
    <>
      <button type="button" className="dev-fab" onClick={() => useGame.setState({ devOpen: !open })} aria-expanded={open}>
        <span className="dev-fab__dot" />
        演出確認
      </button>
      {open && (
        <aside className="dev" aria-label="演出確認・開発ツール">
          <div className="dev__head">
            <b>演出確認・開発ツール</b>
            <button type="button" className="dev__close" aria-label="閉じる" onClick={() => useGame.setState({ devOpen: false })}>
              ×
            </button>
          </div>
          <div className="dev__tabs">
            {(
              [
                ["effects", "演出確認"],
                ["network", "通信"],
                ["board", "盤面"],
                ["data", "結果データ"],
                ["log", "ログ"],
              ] as [Tab, string][]
            ).map(([id, label]) => (
              <button key={id} type="button" className={tab === id ? "is-active" : ""} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>

          <div className="dev__body">
            {tab === "effects" && (
              <>
                <p className="dev__note">
                  押すと、その結果になるスピンをモックサーバーに依頼して再生します。演出のテンポや見え方の確認用です（本番では表示しません）。
                </p>
                <div className="dev__grid">
                  {SCENARIOS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`dev-scn ${dev.pendingScenario === s.id ? "is-pending" : ""}`}
                      onClick={() => {
                        c()?.runScenario(s.id);
                        // 縦長の画面では下から出るパネルが盤面を隠すので閉じる
                        if (window.matchMedia("(max-aspect-ratio: 1/1)").matches) useGame.setState({ devOpen: false });
                      }}
                    >
                      <b>{s.label}</b>
                      <small>{s.note}</small>
                    </button>
                  ))}
                </div>
                <label className="dev__check">
                  <input type="checkbox" checked={dev.showVideoSlots} onChange={(e) => setDev({ showVideoSlots: e.target.checked })} />
                  映像が未設定の演出でも「支給映像の差し込み位置」を表示する
                </label>
                <p className="dev__note small">
                  サンプル映像あり：フリースピン突入・BIG WIN（MEGA / SUPER は BIG WIN の映像で代用）。未設定：フリースピン終了。
                </p>
              </>
            )}

            {tab === "network" && (
              <>
                <h4>接続先</h4>
                <div className="dev__seg">
                  <button type="button" disabled={!idle} className={dev.adapter === "http" ? "is-active" : ""} onClick={() => c()?.setAdapter("http")}>
                    API通信（/api/mock）
                  </button>
                  <button type="button" disabled={!idle} className={dev.adapter === "local" ? "is-active" : ""} onClick={() => c()?.setAdapter("local")}>
                    ブラウザ内モック
                  </button>
                </div>
                <p className="dev__note small">
                  どちらも同じ形のデータ（SpinResponse）を返します。本番は導入先のAPIにつなぐ接続部分だけを差し替えます。
                </p>
                <h4>通信の遅れ（遅い回線の再現）</h4>
                <div className="dev__seg">
                  {[0, 800, 2500].map((ms) => (
                    <button key={ms} type="button" className={dev.latencyMs === ms ? "is-active" : ""} onClick={() => c()?.setLatency(ms)}>
                      {ms === 0 ? "なし" : `+${ms / 1000}秒`}
                    </button>
                  ))}
                </div>
                <h4>通信エラーの再現</h4>
                <button type="button" className="dev__btn" onClick={() => c()?.loseNextResponse()}>
                  次のスピンで応答を失わせる
                </button>
                <p className="dev__note small">
                  サーバーは処理済みで、応答だけが届かない状態を再現します。「再接続する」を押すと同じ requestId で再送し、残高が二重に引かれないことを確認できます。
                </p>
                <h4>残高</h4>
                <button type="button" className="dev__btn" disabled={!idle} onClick={() => c()?.resetBalance()}>
                  残高を初期状態（100,000）に戻す
                </button>
              </>
            )}

            {tab === "board" && (
              <>
                <h4>盤面サイズ</h4>
                <div className="dev__seg">
                  {Object.values(GAME_CONFIG.gridPresets).map((p) => (
                    <button key={p.id} type="button" disabled={!idle} className={gridPreset === p.id ? "is-active" : ""} onClick={() => c()?.setGridPreset(p.id)}>
                      {p.label}
                    </button>
                  ))}
                </div>
                <p className="dev__note small">
                  列数・行数・当たりの個数は設定ファイル（game.config.ts）で切り替えられます。別のゲームで盤面の大きさが変わっても、ゲーム本体のコードは変えずに対応できます。
                </p>
              </>
            )}

            {tab === "data" && (
              <>
                {dev.lastCheck && <p className={`dev__check-result ${dev.lastCheck.ok ? "ok" : "ng"}`}>{dev.lastCheck.ok ? "✓ " : "! "}{dev.lastCheck.text}</p>}
                {dev.lastResponse ? (
                  <>
                    <table className="dev__table">
                      <tbody>
                        {summarize(dev.lastResponse).map(([k, v]) => (
                          <tr key={k}>
                            <th>{k}</th>
                            <td>{v}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="dev__json-head">
                      <span>最後に受け取った SpinResponse（JSON）</span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(json).then(() => {
                            setCopied(true);
                            setTimeout(() => setCopied(false), 1500);
                          });
                        }}
                      >
                        {copied ? "コピーしました" : "コピー"}
                      </button>
                    </div>
                    <pre className="dev__json">{json}</pre>
                  </>
                ) : (
                  <p className="dev__note">まだスピンしていません。</p>
                )}
              </>
            )}

            {tab === "log" && (
              <ul className="dev__log">
                {dev.log.length === 0 && <li className="dev__note">ログはまだありません。</li>}
                {dev.log.map((l, i) => (
                  <li key={i} className={`is-${l.kind}`}>
                    <time>{l.t}</time>
                    {l.msg}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      )}
    </>
  );
}
