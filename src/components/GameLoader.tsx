"use client";

import dynamic from "next/dynamic";

/** PixiJS はブラウザでしか動かないので、ゲーム本体はサーバーで描画しない */
const Game = dynamic(() => import("./game/Game"), {
  ssr: false,
  loading: () => (
    <div className="boot">
      <div className="boot__spinner" />
    </div>
  ),
});

export function GameLoader() {
  return <Game />;
}
